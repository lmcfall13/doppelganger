import { spawn } from 'node:child_process';
import { existsSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import type { DatabaseRowsOutput, DatabaseSchemaOutput } from '../contracts';
import type { Helper } from './context';

// SQLite, for any project that keeps its data in it (vault/Specs/Adapters.md, "Database schema" and
// "Database rows"). The schema is what the project's own SQL migrations make; rows are read from the
// project's database file, read-only.

const WORKER = fileURLToPath(new URL('./sqliteSchemaWorker.mjs', import.meta.url));
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const CODE_MIGRATION = /\.(js|cjs|mjs|ts|mts|cts)$/;

function insideProject(projectDir: string, folder: string): string | null {
  const abs = path.resolve(projectDir, folder);
  if (!existsSync(abs)) return null;
  const real = realpathSync.native(abs);
  const root = realpathSync.native(projectDir);
  return real === root || real.startsWith(root + path.sep) ? real : null;
}

function strings(value: unknown): string[] | null {
  const list = typeof value === 'string' ? [value] : value;
  return Array.isArray(list) && list.length > 0 && list.every((item) => typeof item === 'string' && item !== '') ? (list as string[]) : null;
}

/** The schema the project's SQL migrations make, applied in file-name order to an empty database in a process of its own. */
export const databaseSchemaSqlite: Helper = async ({ projectDir, settings }): Promise<DatabaseSchemaOutput | { unavailable: string }> => {
  const folders = strings(settings.migrations) ?? [];
  const named = strings(settings.files) ?? [];
  if (folders.length === 0 && named.length === 0) throw new Error('Say where the schema is: `migrations`, the folder (or folders) holding the SQL migrations, or `files`, the .sql files themselves');
  const timeoutMs = typeof settings.timeoutMs === 'number' ? settings.timeoutMs : 30_000;

  const files: { name: string; path: string }[] = [];
  // Files named one by one, in the order given: for a project that keeps its schema in one .sql file beside its code.
  for (const name of named) {
    const dir = insideProject(projectDir, path.dirname(name));
    const file = dir ? path.join(dir, path.basename(name)) : null;
    if (!file || !name.endsWith('.sql') || !existsSync(file) || !statSync(file).isFile()) return { unavailable: `${name} is not a .sql file inside the project` };
    if (statSync(file).size > MAX_FILE_BYTES) return { unavailable: `${name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB` };
    files.push({ name, path: file });
  }
  for (const folder of folders) {
    const dir = insideProject(projectDir, folder);
    if (!dir || !statSync(dir).isDirectory()) return { unavailable: `${folder} is not a folder inside the project` };
    const names = readdirSync(dir).sort();
    // A migration written as code can only be applied by running the project's code, which this does not do.
    const code = names.filter((name) => CODE_MIGRATION.test(name));
    if (code.length) return { unavailable: `${folder} also has migrations written as code (${code.slice(0, 3).join(', ')}), which can't be applied without running the project's code` };
    for (const name of names.filter((each) => each.endsWith('.sql'))) {
      const file = path.join(dir, name);
      if (statSync(file).size > MAX_FILE_BYTES) return { unavailable: `${folder}/${name} is larger than ${MAX_FILE_BYTES / 1024 / 1024} MB` };
      files.push({ name: `${folder}/${name}`, path: file });
    }
  }
  if (files.length === 0) return { unavailable: `there are no .sql files in ${folders.join(', ')}` };


  const result = await new Promise<{ ok: string } | { error: string }>((resolve) => {
    const child = spawn(process.execPath, ['--no-warnings', WORKER, JSON.stringify(files)], { env: { PATH: process.env.PATH ?? '' }, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      resolve({ error: `applying the migrations took longer than ${Math.round(timeoutMs / 1000)} seconds` });
    }, timeoutMs);
    child.stdout.on('data', (chunk: Buffer) => void (stdout = (stdout + chunk.toString()).slice(0, 8 * 1024 * 1024)));
    child.stderr.on('data', (chunk: Buffer) => void (stderr = (stderr + chunk.toString()).slice(-2000)));
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({ error: error.message });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code === 0 ? { ok: stdout } : { error: `the migration worker exited with code ${code}: ${stderr.trim().split('\n').slice(-2).join(' ')}` });
    });
  });
  if ('error' in result) return { unavailable: result.error };
  const parsed = JSON.parse(result.ok) as DatabaseSchemaOutput | { unavailable: string };
  return 'unavailable' in parsed ? parsed : { tables: parsed.tables, enforcedBy: 'database' };
};

const ROW_LIMIT = 500;

export interface RowsRequest {
  table: string;
  limit: number;
  offset: number;
}

/** `--table <name> --limit <n> --offset <n>`, in that order, with a limit up to 500. Anything else is refused. */
export function parseRowsArgs(args: string[]): RowsRequest {
  if (args.length !== 6 || args[0] !== '--table' || args[2] !== '--limit' || args[4] !== '--offset') throw new Error('Give --table <name> --limit <n> --offset <n>');
  const [limit, offset] = [args[3], args[5]].map((text) => (/^\d{1,9}$/.test(text) ? Number(text) : NaN));
  if (!(limit >= 1 && limit <= ROW_LIMIT)) throw new Error(`--limit must be a whole number from 1 to ${ROW_LIMIT}`);
  if (!(offset >= 0)) throw new Error('--offset must be a whole number, 0 or more');
  return { table: args[1], limit, offset };
}

/** The database file: `settings.file`, or the most recently changed `.sqlite` or `.db` in `settings.dir`. */
function databaseFile(projectDir: string, settings: Record<string, unknown>): string | null {
  if (typeof settings.file === 'string') {
    const real = insideProject(projectDir, path.dirname(settings.file));
    return real ? path.join(real, path.basename(settings.file)) : null;
  }
  if (typeof settings.dir === 'string') {
    const dir = insideProject(projectDir, settings.dir);
    if (!dir || !statSync(dir).isDirectory()) return null;
    const found = readdirSync(dir)
      .filter((name) => /\.(sqlite3?|db)$/.test(name))
      .map((name) => path.join(dir, name))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    return found[0] ?? null;
  }
  throw new Error('settings.file, or settings.dir, must say where the database is');
}

const displayable = (value: unknown): string | number | boolean | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' || typeof value === 'string' || typeof value === 'boolean') return value;
  // Read as BigInt so nothing is rounded: a number if it is exact as one, else its digits.
  if (typeof value === 'bigint') return BigInt(Number(value)) === value && Number.isSafeInteger(Number(value)) ? Number(value) : value.toString();
  return `<${(value as { byteLength?: number }).byteLength ?? '?'} bytes>`;
};

/** `--tables <a,b,c> --limit <n>`: the first page of each of several tables, in one run. */
export function parseTablesArgs(args: string[]): { tables: string[]; limit: number } | null {
  if (args[0] !== '--tables') return null;
  if (args.length !== 4 || args[2] !== '--limit' || !/^\d{1,9}$/.test(args[3])) throw new Error('Give --tables <a,b,c> --limit <n>');
  const limit = Number(args[3]);
  if (!(limit >= 1 && limit <= ROW_LIMIT)) throw new Error(`--limit must be a whole number from 1 to ${ROW_LIMIT}`);
  const tables = args[1].split(',').filter(Boolean);
  if (tables.length === 0 || tables.length > 200) throw new Error('--tables takes 1 to 200 table names, separated by commas');
  return { tables, limit };
}

/**
 * Rows of a SQLite file, read-only: one page of one table, or the first page of several tables at once.
 * A table name is checked against the database's own list before it is used.
 */
export const databaseRowsSqlite: Helper = ({ projectDir, settings, args }): DatabaseRowsOutput | { unavailable: string } => {
  const several = parseTablesArgs(args);
  const request = several ? null : parseRowsArgs(args);
  const file = databaseFile(projectDir, settings);
  if (!file || !existsSync(file)) return { unavailable: 'there is no database file yet (it is made when the app first runs)' };
  const db = new DatabaseSync(file, { readOnly: true, timeout: 1000 });
  try {
    const names = db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all().map((row) => String(row.name));
    const page = (table: string, limit: number, offset: number) => {
      if (!names.includes(table)) throw new Error(`There is no table called ${table}. The tables are ${names.sort().join(', ') || '(none)'}`);
      const quoted = `"${table.replace(/"/g, '""')}"`;
      const columns = db.prepare(`PRAGMA table_info(${quoted})`).all().map((row) => String(row.name));
      const select = db.prepare(`SELECT * FROM ${quoted} LIMIT ? OFFSET ?`);
      select.setReadBigInts(true);
      const rows = select.all(limit, offset);
      const total = Number((db.prepare(`SELECT COUNT(*) AS n FROM ${quoted}`).get() as { n: number | bigint }).n);
      return { columns, rows: rows.map((row) => columns.map((column) => displayable(row[column]))), total };
    };
    if (several) {
      return {
        tables: several.tables.map((name) => {
          try {
            return { name, ...page(name, several.limit, 0) };
          } catch (error) {
            return { name, why: error instanceof Error ? error.message : String(error) };
          }
        }),
      };
    }
    return page(request!.table, request!.limit, request!.offset);
  } finally {
    db.close();
  }
};
