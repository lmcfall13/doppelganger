import { existsSync, readFileSync } from 'node:fs';
import type { Feature, FeatureFile, FeatureKey } from '@doppelganger/extractor/schema';
import { emptyFeature, type FeatureStore } from '../featureStore';
import { transaction, type Database } from './db';

interface FeatureRow {
  key: string;
  description: string;
  tests: string;
  layout: string;
}

/** Features in the database: description, tests and layout. Titles belong to the explanation. */
export function createSqliteFeatureStore(db: Database): FeatureStore {
  const select = db.prepare('SELECT key, description, tests, layout FROM feature ORDER BY key');
  const upsert = db.prepare(`
    INSERT INTO feature (key, description, tests, layout) VALUES (?, ?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET description = excluded.description, tests = excluded.tests, layout = excluded.layout
  `);

  function read(): FeatureFile {
    const features: FeatureFile['features'] = {};
    for (const row of select.all() as unknown as FeatureRow[]) {
      features[row.key] = { description: row.description, tests: JSON.parse(row.tests), layout: JSON.parse(row.layout) };
    }
    return { features };
  }

  return {
    read,
    update(key, patch) {
      const feature: Feature = { ...emptyFeature(), ...read().features[key], ...pick(patch) };
      upsert.run(key, feature.description, JSON.stringify(feature.tests), JSON.stringify(feature.layout));
      return feature;
    },
  };
}

/** Makes sure a feature has a row, so that something can be saved against it. */
export function ensureFeature(db: Database, key: FeatureKey) {
  db.prepare('INSERT OR IGNORE INTO feature (key) VALUES (?)').run(key);
}

/**
 * Fills an empty database from the committed seed file (`features.json`). The seed is
 * only ever read: once the database has features, the file is ignored.
 * Returns how many records were imported.
 */
export function seedFeatures(db: Database, seedFile: string): number {
  const count = (db.prepare('SELECT COUNT(*) AS n FROM feature').get() as { n: number }).n;
  if (count > 0 || !existsSync(seedFile)) return 0;
  const seed = JSON.parse(readFileSync(seedFile, 'utf8')) as FeatureFile;
  const store = createSqliteFeatureStore(db);
  const keys = Object.keys(seed.features ?? {});
  transaction(db, () => {
    for (const key of keys) store.update(key, seed.features[key]);
  });
  return keys.length;
}

/** Only the stored fields: anything else in a record, such as routes in an old file, is dropped. */
function pick(patch: Partial<Feature>): Partial<Feature> {
  const out: Partial<Feature> = {};
  if (patch.description !== undefined) out.description = patch.description;
  if (patch.tests !== undefined) out.tests = patch.tests;
  if (patch.layout !== undefined) out.layout = patch.layout;
  return out;
}
