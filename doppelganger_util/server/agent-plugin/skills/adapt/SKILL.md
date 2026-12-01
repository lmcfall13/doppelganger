---
name: adapt
description: Use when you write or fix a project's adapters, the scripts Doppelgänger reads a project through. How to write, run and check an adapter for each of the 10 types, and the rules that keep it exact. Do not use for ordinary work on the app.
---

# Writing a project's adapters

An **adapter** is a script, written for one project, that gives Doppelgänger one thing it needs
from that project. Doppelgänger never reads the project's code itself: it reads only what the
adapters print. Every project has its own, the to-do app included, in its own
`.doppelganger/adapters/` folder. One file per type, in this skill's folder, says what to do for it:
`run.md`, `graph.md`, `routes.md`, `interactions.md`, `screens.md`, `table-use.md`,
`database-schema.md`, `database-rows.md`, `tests.md`, `test-results.md`. Read the one you are on.
`contracts.md` has every type's output, field by field.

## The rules

1. **No guessing.** An adapter reads the project exactly. Anything it can't read exactly goes in
   the output's `unresolved` list, with the line and why. If a whole adapter can't be exact, say so:
   set it to `unavailable` with a reason (in `adapters.json`, or in its output). Never print an
   approximation.
2. **Never refactor the app.** No unwrapping `asyncHandler`, no rewriting `fetch`, no renaming
   folders or moving files. Adapters read the app where it is and as it is written. The one
   exception is **Tests**, whose contract is a format: you may number test titles and add headers
   there (see `tests.md`), and a test must do the same before and after.
3. **You write only in `.doppelganger/adapters/` and `.doppelganger/adapters.json`**, plus test
   files for Tests. The rest of `.doppelganger/` is written only by Doppelgänger. While a project is
   being imported, log every change with `log_change`.
4. **No shell.** You can't run the adapter yourself: call `run_adapter`, which runs it, checks its
   output against the contract and tells you what it found. `list_adapters` lists what the project's
   `adapters.json` lists, and whether each works. Count the same thing straight from the code with
   Grep and Glob, and compare. If the numbers differ, find out why before you go on.
5. **One place for each fact.** Routes come only from the Routes adapter. The Graph adapter says
   which functions there are and who calls whom, and nothing about routes. Doppelgänger puts the two
   together, and matches what the Interactions adapter says the client calls to the routes.

## What an adapter is, concretely

A plain `.mjs` file in `.doppelganger/adapters/`. Doppelgänger runs it with `node`, with the
project as its working folder, no shell and a time limit, and reads the **one JSON document** it
prints. It loads the **kit**, the code adapters share, from the address Doppelgänger gives it:

```js
// Routes: what the server answers. One comment at the top says how this project does it.
const kit = await import(process.env.DG_KIT);
await kit.main(() => ({ routes: [], unresolved: [] }));
// or, when it can't be exact:  await kit.main(() => kit.unavailable('why, in words'));
```

`kit.main` prints what your function returns, with the contract line added; if it throws, the
adapter fails and nothing is printed. The kit gives you:

- `kit.projectDir`, `kit.settings` (the entry's `settings` in `adapters.json`) and `kit.args`
  (what it was asked, such as `--tests T001`).
- `kit.tsMorph`: the TypeScript reader (`Project`, `Node`, `SyntaxKind`), for reading code
  yourself. It reads JavaScript too.
- `kit.extractor`: readers for code written the way the to-do app is. `graph`, `routes` and
  `tableUse` read an **Express server in TypeScript**; `interactions` reads a **React Native
  client**; `screens` reads a `<Stack.Screen>` navigator; `tests` and `testResults` read numbered
  Vitest tests. Each takes where the project keeps things and how it differs (`contracts.md`,
  "The kit's readers"). They read only that way of writing code. Where the project is written
  another way, read it with your own code, in the adapter.
- `kit.runTests`: runs any project's Jest or Vitest tests. `kit.sqliteSchema` and
  `kit.sqliteRows`: read a SQLite database.

**A kit reader's answer has the right shape, which does not make it right.** On a project
written another way it can return a plausible, wrong answer. Always check each adapter's numbers
against your own count of the code.

## `adapters.json`

`.doppelganger/adapters.json`, one entry per type:

```json
{ "adapters": [
  { "type": "routes", "entry": "adapters/routes.mjs", "contract": "routes@2", "status": "exact",
    "reads": ["server/src/**/*.ts", "server/package.json"] },
  { "type": "database-schema", "contract": "database-schema@1", "status": "unavailable",
    "reason": "the project defines no tables: they are made in the Supabase dashboard" }
] }
```

- `entry` is a file under `.doppelganger/`.
- `reads` lists, as globs, every file the adapter depends on, so it is run again when they change;
  an adapter with no `reads` runs every time.
- `needs` lists the keys the adapter must have to do its reading, by name (`["DATABASE_URL"]`). It
  is given the values the person supplied for those names and no others. Never write a value.
- `timeoutMs` gives one adapter more than the usual two minutes (a run of every test, say).

## Importing a project: the whole job, in order

You start on your own: the page sends you a first message when a project is imported. After that
the person does **one thing**, approve your plan. Everything else is yours.

1. **Read, then plan.** Read the project (you can't change anything yet). Then call
   `propose_adaptation` with **a few plain lines** (at most 12), each a summary with its details
   under it: "Write a database adapter for Supabase", "Number the 43 server tests T001 to T043".
   Put what installing will run in the Run line's details, because that is what the person is
   approving. Then stop and wait: until the person approves, every write is refused.
2. **After Approve, carry the plan out**, in this order:
   1. Write the Run adapter and list it in `adapters.json`.
   2. `install_project`: it runs the Run adapter's install steps, in the project's own folders.
   3. If the project has tests: write its Tests and Test results adapters, then `check_tests` with
      `"before"`. Do this before you change any test.
   4. Write the other adapters (the loop below). Log every change.
   5. If you number tests, do it now, and log it. Then `check_tests` with `"after"`.
   6. `adaptation_status`, and fix anything it reports.
   7. `finish_adaptation` with a few plain sentences for the person: what each adapter reads, and
      what could not be read exactly and why. Once it is finished, the project is worked on like
      any other.

## The loop, for each adapter type

Run first, then the rest (Graph and Routes need the project installed to resolve types).

1. Read the code that matters to this type. Find how this project does it.
2. Write the adapter, with a comment at the top saying, in plain words, how this project does it
   and what the adapter reads. Then write its `adapters.json` entry.
3. `run_adapter` it. Read the counts and the problems.
4. Count the same thing straight from the code and compare. A difference is a bug in the adapter
   or in your count.
5. Check across adapters: every route's `handler` is a node of the graph; every call the
   Interactions adapter lists is answered by a route; every table Table use names is in the schema.
6. Repeat until it matches exactly, or you can say in one sentence why it can't. Then mark it
   `unavailable`.

## After the import: keeping adapters true

Adapters are part of the project. When code is added in a way an adapter doesn't read (a new kind
of route, a new way of calling the server), fix the adapter, check it the same way, and say so.
