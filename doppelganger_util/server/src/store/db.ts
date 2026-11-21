import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './schema';

// Doppelganger's own database: what it knows that the code doesn't, for every project.
// It is local to each machine and never committed (vault/Specs/Agent Tools and
// Storage Spec.md). Only the modules in this folder touch it.

export type Database = DatabaseSync;

/**
 * Opens the database, creating it if needed, and brings its tables up to date. `:memory:`
 * works for tests. Before an existing file is migrated, a copy is kept beside it as
 * `<file>.v<version>.bak`, so a migration can never lose what was there.
 */
export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  const version = schemaVersion(db);
  if (file !== ':memory:' && version > 0 && version < MIGRATIONS.length) {
    const backup = `${file}.v${version}.bak`;
    if (!existsSync(backup)) db.exec(`VACUUM INTO '${backup.replaceAll("'", "''")}'`);
  }
  migrate(db);
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

export function schemaVersion(db: Database): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
}

/**
 * Runs the migrations this database hasn't had, each in its own transaction. Foreign keys
 * are off meanwhile, as a table rebuild needs, and every one is checked before the commit.
 */
function migrate(db: Database) {
  const version = schemaVersion(db);
  if (version > MIGRATIONS.length) {
    throw new Error(`The database is at schema version ${version}, newer than this code knows (${MIGRATIONS.length})`);
  }
  if (version === MIGRATIONS.length) return;
  db.exec('PRAGMA foreign_keys = OFF');
  for (let next = version; next < MIGRATIONS.length; next++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[next]);
      const broken = db.prepare('PRAGMA foreign_key_check').all();
      if (broken.length) throw new Error(`Migration ${next + 1} left ${broken.length} rows pointing at nothing: ${JSON.stringify(broken.slice(0, 3))}`);
      db.exec(`PRAGMA user_version = ${next + 1}`);
    });
  }
}

/** Runs `work` so that either all of its writes land or none do. */
export function transaction<T>(db: Database, work: () => T): T {
  db.exec('BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

/** The next ID with this prefix in a project, such as `t3`. IDs are never reused, even after a delete. */
export function nextId(db: Database, project: string, prefix: string): string {
  const row = db.prepare('SELECT next FROM sequence WHERE project_id = ? AND name = ?').get(project, prefix) as { next: number } | undefined;
  const n = row?.next ?? 1;
  db.prepare('INSERT INTO sequence (project_id, name, next) VALUES (?, ?, ?) ON CONFLICT(project_id, name) DO UPDATE SET next = excluded.next').run(project, prefix, n + 1);
  return `${prefix}${n}`;
}

/** Makes sure a project has a row, so that anything can be saved against it. */
export function ensureProject(db: Database, project: string, name = project) {
  db.prepare('INSERT OR IGNORE INTO project (id, name, created) VALUES (?, ?, ?)').run(project, name, new Date().toISOString());
}
