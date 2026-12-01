// Database schema: the tables and columns that server/src/store/schema.sql makes.
// The server runs that file on a new database, so it is the whole schema.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.sqliteSchema({ files: ["server/src/store/schema.sql"] }));
