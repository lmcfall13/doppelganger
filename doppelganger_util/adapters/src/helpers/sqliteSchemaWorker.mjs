// Prints the schema of a SQLite database, as JSON: the one a project's SQL migrations make when applied, in order, to an
// empty in-memory database, or (given `{ databaseFile }`) the one an existing file has, opened read-only. It runs in a process of its own, with a time limit set by whoever
// starts it, because the SQL is the project's and a query can run forever. In memory, so nothing
// is written; statements that reach for files are refused before anything runs.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const input = JSON.parse(process.argv[2]);
const files = Array.isArray(input) ? input : [];
const out = (value) => process.stdout.write(JSON.stringify(value));
const FILE_ACCESS = /\b(ATTACH|VACUUM|load_extension|readfile|writefile)\b/i;

function schema() {
  const db = Array.isArray(input) ? new DatabaseSync(':memory:') : new DatabaseSync(input.databaseFile, { readOnly: true });
  try {
    for (const file of files) {
      const text = readFileSync(file.path, 'utf8');
      const reach = FILE_ACCESS.exec(text);
      if (reach) return { unavailable: `${file.name} uses ${reach[1].toUpperCase()}, which reaches outside the database, so it is not applied` };
      try {
        db.exec(text);
      } catch (error) {
        return { unavailable: `${file.name} can't be applied to an empty SQLite database: ${error.message}` };
      }
    }
    const quote = (name) => `"${name.replace(/"/g, '""')}"`;
    const tables = db
      .prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all()
      .map((row) => {
        const name = String(row.name);
        const unique = new Set();
        for (const index of db.prepare(`PRAGMA index_list(${quote(name)})`).all()) {
          if (!index.unique) continue;
          const columns = db.prepare(`PRAGMA index_info(${quote(String(index.name))})`).all();
          if (columns.length === 1) unique.add(String(columns[0].name));
        }
        const references = new Map(db.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all().map((fk) => [String(fk.from), fk.to ? `${fk.table}.${fk.to}` : String(fk.table)]));
        const columns = db.prepare(`PRAGMA table_info(${quote(name)})`).all().map((column) => ({
          name: String(column.name),
          type: String(column.type),
          nullable: !column.notnull && !column.pk,
          ...(column.pk ? { key: 'primary' } : unique.has(String(column.name)) ? { key: 'unique' } : {}),
          ...(references.has(String(column.name)) ? { references: references.get(String(column.name)) } : {}),
        }));
        return { name, columns };
      });
    return { tables };
  } finally {
    db.close();
  }
}

// Printed once, at the end, and the process left to finish by itself, so a long answer is not cut off.
out(schema());
