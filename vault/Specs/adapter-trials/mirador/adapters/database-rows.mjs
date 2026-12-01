// Database rows: one page of one table of server/data/mirador.db, the SQLite file the server
// keeps (server/src/db/index.ts). Asked with --table <name> --limit <n> --offset <n>. Read-only.
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.sqliteRows({ file: 'server/data/mirador.db' }));
