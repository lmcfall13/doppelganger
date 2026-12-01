// Test results: runs the project's own Vitest tests (in shared/ and server/), for --all or for
// --tests T001,T002, and says what happened to each and which of the app's functions it ran.
// The server's tests each use a database in memory, so a run touches nothing.
// Recording which functions ran makes these tests about ten times slower (they hash PINs), so it
// is done only when six tests or fewer are asked for at once; a larger run just says pass or fail.
const kit = await import(process.env.DG_KIT);
await kit.main(() => kit.runTests({ runner: 'vitest', cwds: ['shared', 'server'], record: 6 }));
