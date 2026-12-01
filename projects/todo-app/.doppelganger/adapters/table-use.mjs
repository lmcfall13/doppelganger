// Table use: for each of the server's functions, the database tables its SQL touches.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.extractor.tableUse({ packages: ['server'] }));
