// Routes: what the server answers. Each module in server/src/modules makes a Router in a
// function (accountRoutes(db, emit) …) that server/src/app.ts mounts with app.use('/accounts', …).
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.extractor.routes({ packages: ['server', 'shared'], wrappers: ['route'] }));
