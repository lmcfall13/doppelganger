// Graph: the server's functions and who calls whom.
// The server (server/src) is Express in TypeScript. Route handlers are written inside the
// project's own wrapper, route(fn) in server/src/lib/http.ts, so the reader is told about it.
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.extractor.graph({ packages: ['server', 'shared'], wrappers: ['route'] }));
