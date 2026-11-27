# Test results: running tests, and which of the app's functions each ran

**Output** (`test-results@1`): for `--all` or `--tests T001,T002`, per test: `status`, `message`, `ran` (the app's
functions it ran, or `"unavailable"`), `testsApp` (false when it ran none of the app's functions) and `replaced`
(the app files it swaps for stand-ins, read from its `vi.mock` / `jest.mock` calls).

**May:** run the project's own runner (Jest or Vitest) with no shell, a time limit and an adapter-owned config that
extends the project's. **May not:** edit the tests or the project's config.

1. Find the runner and its config. Jest runs `--runInBand`; Vitest through the project's config loaded with
   Vite's `loadConfigFromFile` (importing it directly loses `__dirname`).
2. Hook the recorder in with a setup file (`setupFilesAfterEnv` for Jest, `setupFiles` for Vitest): reset V8 coverage
   in `beforeEach`, read it in `afterEach`, and file it under the test's name. Keep the adapter's files inside the
   project (so the runner resolves its packages) and **exclude `.doppelganger/` from "the app's functions"**,
   or every test looks like it tests the app.
3. Babel's async wrappers map to a neighbouring line: accept a mapped line only where the original source starts a
   function. If lines can't be mapped exactly, `ran` is `"unavailable"`.
4. Check by hand: for three tests, read the code and compare the functions you expect with `ran`.
