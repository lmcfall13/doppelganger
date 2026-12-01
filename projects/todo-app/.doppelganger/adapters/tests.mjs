// Tests: the numbered tests (T001 …) in server/ and shared/, with their headers.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.extractor.tests({ testPackages: ['server', 'shared'] }));
