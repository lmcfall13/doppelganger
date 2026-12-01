// Database rows adapter: one page of one table (`--table <name> --limit <n> --offset <n>`), read-only,
// from the SQLite file the server keeps in server/.
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers }) => helpers.databaseRowsSqlite({ ...context, settings: { dir: 'server' } }));
