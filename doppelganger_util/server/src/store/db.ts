import { DatabaseSync } from 'node:sqlite';
import { MIGRATIONS } from './schema';

// Doppelganger's own database: what it knows that the code doesn't. It is local to
// each machine and never committed (vault/Specs/Agent Tools and Storage Spec.md).
// Only the modules in this folder touch it.

export type Database = DatabaseSync;

/** Opens the database, creating it if needed, and brings its tables up to date. `:memory:` works for tests. */
export function openDatabase(file: string): Database {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  return db;
}

export function schemaVersion(db: Database): number {
  return (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
}

function migrate(db: Database) {
  const version = schemaVersion(db);
  if (version > MIGRATIONS.length) {
    throw new Error(`The database is at schema version ${version}, newer than this code knows (${MIGRATIONS.length})`);
  }
  for (let next = version; next < MIGRATIONS.length; next++) {
    transaction(db, () => {
      db.exec(MIGRATIONS[next]);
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

/** The next ID with this prefix, such as `t3`. IDs are never reused, even after a delete. */
export function nextId(db: Database, prefix: string): string {
  const row = db.prepare('SELECT next FROM sequence WHERE name = ?').get(prefix) as { next: number } | undefined;
  const n = row?.next ?? 1;
  db.prepare('INSERT INTO sequence (name, next) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET next = excluded.next').run(prefix, n + 1);
  return `${prefix}${n}`;
}
