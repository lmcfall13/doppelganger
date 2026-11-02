import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { Feature, FeatureFile, FeatureKey } from '@doppelganger/extractor/schema';

// The only code that touches features.json, so moving to a real database later
// means changing this one file.
export interface FeatureStore {
  read(): FeatureFile;
  /** Merges `patch` into a record, creating the record if it is missing. */
  update(key: FeatureKey, patch: Partial<Feature>): Feature;
}

export function emptyFeature(): Feature {
  return { description: '', routes: [], tests: [], layout: {} };
}

export function createFeatureStore(file: string): FeatureStore {
  function read(): FeatureFile {
    if (!existsSync(file)) return { features: {} };
    return JSON.parse(readFileSync(file, 'utf8')) as FeatureFile;
  }

  return {
    read,
    update(key, patch) {
      const data = read();
      const feature: Feature = { ...emptyFeature(), ...data.features[key], ...patch };
      data.features[key] = feature;
      // Written whole and then renamed, so a reader never sees half a file.
      const temporary = `${file}.tmp`;
      writeFileSync(temporary, serializeFeatures(data));
      renameSync(temporary, file);
      return feature;
    },
  };
}

/** Sorted keys and a fixed field order, so the file only changes when its content does. */
export function serializeFeatures(data: FeatureFile): string {
  const features: FeatureFile['features'] = {};
  for (const key of sorted(Object.keys(data.features))) {
    const { description, routes, tests, layout } = data.features[key];
    const positions: Feature['layout'] = {};
    for (const node of sorted(Object.keys(layout))) positions[node] = { x: layout[node].x, y: layout[node].y };
    features[key] = { description, routes, tests, layout: positions };
  }
  return `${JSON.stringify({ features }, null, 2)}\n`;
}

function sorted(keys: string[]): string[] {
  return keys.sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}
