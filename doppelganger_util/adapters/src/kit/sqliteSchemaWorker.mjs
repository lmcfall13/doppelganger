// Applies a project's SQL migrations, in order, to an empty in-memory SQLite database and prints the
// schema that results, as JSON. It runs in a process of its own, with a time limit set by whoever
// starts it, because the SQL is the project's and a query can run forever. In memory, so nothing
// is written; statements that reach for files are refused before anything runs.
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const files = JSON.parse(process.argv[2]);
const out = (value) => process.stdout.write(JSON.stringify(value));
const FILE_ACCESS = /\b(ATTACH|VACUUM|load_extension|readfile|writefile)\b/i;

function schema() {
  const db = new DatabaseSync(':memory:');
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
        const together = [];
        const partly = [];
        for (const index of db.prepare(`PRAGMA index_list(${quote(name)})`).all()) {
          // A primary key's own index says nothing new.
          if (!index.unique || index.origin === 'pk') continue;
          const columns = db.prepare(`PRAGMA index_info(${quote(String(index.name))})`).all().map((column) => String(column.name));
          // An index over only some rows (CREATE UNIQUE INDEX … WHERE …) does not make the column unique.
          if (index.partial) {
            const sql = db.prepare("SELECT sql FROM sqlite_schema WHERE type = 'index' AND name = ?").get(String(index.name))?.sql;
            const where = /\bWHERE\b([\s\S]*)$/i.exec(String(sql ?? ''))?.[1]?.replace(/\s+/g, ' ').trim();
            partly.push({ columns, ...(where ? { where } : {}) });
          } else if (columns.length === 1) unique.add(columns[0]);
          else together.push(columns);
        }
        const references = new Map(db.prepare(`PRAGMA foreign_key_list(${quote(name)})`).all().map((fk) => [String(fk.from), fk.to ? `${fk.table}.${fk.to}` : String(fk.table)]));
        const info = db.prepare(`PRAGMA table_info(${quote(name)})`).all();
        const keyColumns = info.filter((column) => column.pk).length;
        const columns = info.map((column) => ({
          name: String(column.name),
          type: String(column.type),
          // SQLite lets a primary key be empty unless it says NOT NULL, except a lone INTEGER PRIMARY KEY, which is the row's own number.
          nullable: !column.notnull && !(column.pk && keyColumns === 1 && /^INTEGER$/i.test(String(column.type))),
          ...(column.pk ? { key: 'primary' } : unique.has(String(column.name)) ? { key: 'unique' } : {}),
          ...(references.has(String(column.name)) ? { references: references.get(String(column.name)) } : {}),
        }));
        return { name, columns, ...(together.length ? { unique: together } : {}), ...(partly.length ? { uniqueWhere: partly } : {}) };
      });
    return { tables };
  } finally {
    db.close();
  }
}

// Printed once, at the end, and the process left to finish by itself, so a long answer is not cut off.
out(schema());
