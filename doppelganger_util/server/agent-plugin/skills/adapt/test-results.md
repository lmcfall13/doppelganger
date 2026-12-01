# Test results: running tests, and which of the app's functions each ran

**Output** (`test-results@1`): for `--all` or `--tests T001,T002`, per test: `status`, `message`, `ran` (the app's
functions it ran, or `"unavailable"`), `testsApp` (false when it ran none of the app's functions) and `replaced`
(the app files it swaps for stand-ins, read from its `vi.mock` / `jest.mock` calls).

**May:** run the project's own runner (Jest or Vitest) with no shell, a time limit and an adapter-owned config that
extends the project's. **May not:** edit the tests or the project's config.

**Call the shared runner from your own adapter:** `await adapt((context, { helpers }) => helpers.testResultsRunner(context))`,
with `"settings": { "runner": "jest" | "vitest", "cwd": "<the folder the tests run in, where the runner is installed>" }` in its
`adapters.json` entry. It does everything below with the project's own runner and config, changes nothing of the project, and
reports `replaced` and `testsApp`. Write the whole adapter yourself only for a runner it doesn't know. It is `unavailable`, with why, when the runner isn't installed (install first),
or the Jest config is `.ts`/`.mjs`. For a project whose tests are in several packages use `"cwds": ["packages/a", "packages/b"]` (one run in each; if any can't run, it is `unavailable`, naming it). A test that has no number yet comes back with `id: null`. Check the result by hand
(below), and look at `ranNote`: a function the recorder couldn't place is counted there, and the list may be incomplete.

If you do write one yourself:

1. Find the runner and its config. Jest runs `--runInBand`; Vitest through the project's config loaded with
   Vite's `loadConfigFromFile` (importing it directly loses `__dirname`).
2. Hook the recorder in with a setup file (`setupFilesAfterEnv` for Jest, `setupFiles` for Vitest): reset V8 coverage
   in `beforeEach`, read it in `afterEach`, and file it under the test's name. Keep the adapter's files inside the
   project (so the runner resolves its packages) and **exclude `.doppelganger/` from "the app's functions"**,
   or every test looks like it tests the app.
3. Babel's async wrappers map to a neighbouring line: accept a mapped line only where the original source starts a
   function. If lines can't be mapped exactly, `ran` is `"unavailable"`.
4. Check by hand: for three tests, read the code and compare the functions you expect with `ran`.
