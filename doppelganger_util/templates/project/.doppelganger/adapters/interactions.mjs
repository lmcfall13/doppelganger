// Interactions: what a person can press in the phone app (mobile/), and the server calls each
// press leads to. The app calls the server through request(method, path) in mobile/src/api/client.ts.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.extractor.interactions({ packages: ['server'], client: 'mobile' }));
