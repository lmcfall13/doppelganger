// Database schema adapter: the server makes its SQLite tables in code, so the schema is read from the database
// file it keeps in server/ (read-only). Until the app has run once, there is no file and the schema is unavailable.
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers }) => helpers.databaseSchemaSqlite({ ...context, settings: { dir: 'server' } }));
