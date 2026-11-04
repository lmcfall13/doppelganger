import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseDump, DatabaseTable } from '@doppelganger/extractor/schema';

const ROW_LIMIT = 200;

// Shows the mini-app's database as it is right now. The connection is read-only,
// and nothing read here is kept: the data stays in the mini-app.
export function readDatabase(file: string): DatabaseDump {
  if (!existsSync(file)) return { file, missing: true, tables: [] };

  const db = new DatabaseSync(file, { readOnly: true, timeout: 1000 });
  try {
    const names = db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => String(row.name));
    return { file, missing: false, tables: names.map((name) => readTable(db, name)) };
  } finally {
    db.close();
  }
}

function readTable(db: DatabaseSync, name: string): DatabaseTable {
  // The name comes from sqlite_schema, and is quoted because SQL can't bind one.
  const quoted = `"${name.replace(/"/g, '""')}"`;
  const columns = db.prepare(`PRAGMA table_info(${quoted})`).all().map((row) => String(row.name));
  const rows = db.prepare(`SELECT * FROM ${quoted} LIMIT ${ROW_LIMIT + 1}`).all();
  return {
    name,
    columns,
    rows: rows.slice(0, ROW_LIMIT).map((row) => columns.map((column) => displayable(row[column]))),
    truncated: rows.length > ROW_LIMIT,
  };
}

function displayable(value: unknown): string | number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string') return value;
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Uint8Array) return `<${value.length} bytes>`;
  return String(value);
}
