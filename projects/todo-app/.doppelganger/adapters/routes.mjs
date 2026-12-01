// Routes: what the server answers. Each Express route with its full path, the function that
// answers it, and the middleware that runs before it.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.extractor.routes({ packages: ['server'] }));
