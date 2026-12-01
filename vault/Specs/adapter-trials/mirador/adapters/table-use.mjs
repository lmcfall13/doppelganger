// Table use: for each of the server's functions, the tables its SQL touches.
// SQL is written inline as db.prepare(`…`) in the route modules and in server/src/services and lib.
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.extractor.tableUse({ packages: ['server', 'shared'], wrappers: ['route'] }));
