// Graph: the server's functions and who calls whom.
// The server is Express in TypeScript, in server/, which the kit's extractor reads.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.extractor.graph({ packages: ['server'] }));
