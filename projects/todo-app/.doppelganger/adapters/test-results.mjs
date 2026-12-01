// Test results: runs the numbered Vitest tests asked for (--all, or --tests T001,T002), with each
// request's answer and the functions that ran during it.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.extractor.testResults({ testPackages: ['server', 'shared'] }));
