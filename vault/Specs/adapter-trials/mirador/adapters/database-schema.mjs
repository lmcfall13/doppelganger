// Database schema: the tables server/src/db/schema.sql makes. The server runs that file every
// time it opens the database (server/src/db/index.ts), so it is the whole schema, except two
// columns it adds to old databases in code; schema.sql already has both.
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.sqliteSchema({ files: ['server/src/db/schema.sql'] }));
