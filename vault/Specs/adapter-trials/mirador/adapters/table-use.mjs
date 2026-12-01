// Table use: for each of the server's functions, the tables its SQL touches, and what it does to each.
// SQL is written inline as db.prepare(`…`) in the route modules and in server/src/services and lib.
// The app has no functions of its own for the database (no store, no repository), so `operations` is on:
// Doppelgänger then draws one node per table and operation, shared by every function that does it.
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.extractor.tableUse({ packages: ['server', 'shared'], wrappers: ['route'], operations: true }));
