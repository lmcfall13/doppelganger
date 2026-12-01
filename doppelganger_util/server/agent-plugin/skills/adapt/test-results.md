# Test results: running tests, and which of the app's functions each ran

**Output** (`test-results@1`): for `--all` or `--tests T001,T002`, per test: `status`, `message`, `ran` (the app's
functions it ran, or `"unavailable"`), `testsApp` (false when it ran none of the app's functions) and `replaced`
(the app files it swaps for stand-ins, read from its `vi.mock` / `jest.mock` calls).

**May:** run the project's own runner (Jest or Vitest) with no shell, a time limit and an adapter-owned config that
extends the project's. **May not:** edit the tests or the project's config.

**Use the kit:** `kit.runTests({ runner: 'jest' | 'vitest', cwd: '<the folder the tests run in>' })`, or
`cwds: ['packages/a', 'packages/b']` for tests in several packages (one run in each; if any can't run, it is
`unavailable`, naming it). It uses the project's own runner and config, changes nothing of the project, and reports
`replaced` and `testsApp`. It is `unavailable`, with why, when the runner isn't installed (install first), or the
Jest config is `.ts`/`.mjs`. A test that has no number yet comes back with `id: null`.

**Recording costs time.** To say which functions a test ran, every call is counted, which keeps the code from
running at full speed. A suite that does real work (hashing passwords, say) can run ten times slower. Time one test
file with and without, and if a full run would take minutes, set `record` to a small number: `record: 6` records
only when six tests or fewer are asked for at once, and a larger run just says pass or fail, with `ranNote`
saying why. Give the entry in `adapters.json` a `timeoutMs` if a full run needs more than two minutes.

Check the result by hand: for three tests, read the code and compare the functions you expect with `ran`. Look at
`ranNote`: a function the recorder couldn't place is counted there, and the list may be incomplete.

Write an adapter of your own only for a runner the kit doesn't know:

1. Find the runner and its config. Jest runs `--runInBand`; Vitest through the project's config loaded with
   Vite's `loadConfigFromFile` (importing it directly loses `__dirname`).
2. Hook the recorder in with a setup file (`setupFilesAfterEnv` for Jest, `setupFiles` for Vitest): reset V8 coverage
   in `beforeEach`, read it in `afterEach`, and file it under the test's name. Keep the adapter's files inside the
   project (so the runner resolves its packages) and **exclude `.doppelganger/` from "the app's functions"**,
   or every test looks like it tests the app.
3. Babel's async wrappers map to a neighbouring line: accept a mapped line only where the original source starts a
   function. If lines can't be mapped exactly, `ran` is `"unavailable"`.
