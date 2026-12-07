# Tests: the project's tests

**Output** (`tests@1`): `tests` in the shape of `TestList` (`doppelganger_util/extractor/src/schema.ts`): each test
with its number (`T001`), name, kind and file, and its `spec` (header of data) only where the test is exactly data.

**May:** find tests wherever the project keeps them (server and phone app, in `__tests__` or `test`).
**Way B only for this type:** number test titles in place (`T001 …`) and add a header where a test is exactly data.
**May not:** change what a test does or checks, move tests or edit imports, or touch the app's code. A test that
mocks the app's own functions gets no header: don't write one that isn't true.

1. Find every test file and count the `it`/`test` calls straight from the code. If there are none, the adapter is still
   `exact`: it prints an empty list with `searched`, saying what you looked at (patterns, folders, and that no test
   runner is in any `package.json`). It reads the project each time it runs, so a test added later is listed. A project
   with no tests has nothing to number, and its Test results adapter is `unavailable`, with the reason "the project has
   no tests".
2. Number the tests T001, T002, … in file order, once. Numbers are permanent: never renumber.
3. Run the project's tests before and after (`run_adapter test-results`, `--all`). The names and results must match.
   (Skip this when there are no tests.)
4. Log the numbering as one `log_change`: "number the 43 server tests T001 to T043", with the files.
