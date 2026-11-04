---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0020 The mini-app owns its tests, written as headers of data

## Context

In [[0009 Features are what a person does, plus the code it reaches]], data is characterized by
tests. The mini-app's tests were ordinary Vitest tests. Doppelgänger needed to show what each test
puts in and expects to get back, and to run the tests itself. The first Workstation instead defined
its own tests in the page.

## Decision

- **Tests live in the mini-app.** Doppelgänger reads them, maps them to features by number and runs
  them on demand. It never defines tests and never stores results.
- **Every test is written through a helper in `examples/todo-app/server/test/spec.ts`,** with a header
  of data. The header is what runs.
  - `integrationTest({ id, name, given, steps, check? })` sends requests to the API in order.
    `given` lists users, and each user's todos, created first. Each step has `as` (whose token to
    send), a `request` (method, path, body) and what to `expect` (status and body).
  - `unitTest({ id, name, call, input, expect, check? })` calls one function with fixed input.
  - `check` is optional code for anything the header cannot say as data.
- **Only the body fields listed must match.** The status must match exactly.
- **Steps can use earlier values:** `{tokens.alice}` is a given user's token, and `{steps.0.body.id}`
  is a value from an earlier step's response.
- **Tests have kinds:** integration (requests to the API) and unit (one function). End-to-end tests,
  which press buttons in the app, come later. A numbered `it()` without a header is listed as
  *unstructured* and flagged. A test without a proper number is flagged too.
- **Each test has a permanent number,** `T` and three digits, in its `id`. Its name is the `name`
  field, and the test runs as "T002 Rejects a todo with an empty title".
- **Running:** by number, one run at a time. Doppelgänger calls Vitest directly with no shell, so
  nothing a caller sends can become part of a command. The report goes to a temporary folder. Each
  run times out after 120 seconds. Results go to the page and last until it reloads.
- **Every test builds its own in-memory database,** so running tests never touches `todo.sqlite`.
- **Doppelgänger reads the headers from the code** (`extractor/src/tests.ts`), so their values must
  be plain data. A computed value is kept as its code and reported.
- **The mini-app has two tests for now,** and more are added one at a time:
  - **T001 Login is safe from SQL injection** (three steps)
  - **T002 Rejects a todo with an empty title**

## Alternatives considered

- **The header as a comment above each test.** Not taken. A comment can claim one thing while the
  code does another.
- **Tests defined in Doppelgänger** (the first Workstation's `features.data.ts`). Not taken. Tests
  belong to the app.
- **Matching the whole body.** Not taken. Generated ids and timestamps would break every test.
- **Storing results.** Not taken for now.

## Consequences

- The `shared` package has no tests, and its test command allows that.
- The access rule (users only see and change their own todos) and data surviving a restart are not
  tested now. Their tests were removed so that tests can be added one at a time.
- Header values must be written as literals to be shown.

---

**Parent:** [[Decisions]]
