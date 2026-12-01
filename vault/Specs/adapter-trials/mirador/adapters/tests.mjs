// Tests: the numbered tests (T001 …). They are Vitest tests kept beside the code, in
// server/src/*.test.ts and shared/src/*.test.ts. Their titles were given numbers when the project
// was adapted; nothing else about them was changed.
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.extractor.tests({ testPackages: ['shared', 'server'], testFiles: ['src/**/*.test.ts'] }));
