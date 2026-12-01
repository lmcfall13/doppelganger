// Database rows: one page of one table, read from the SQLite file the server keeps in server/.
// Asked with --table <name> --limit <n> --offset <n>. Read-only.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.sqliteRows({ dir: 'server' }));
