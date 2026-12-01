---
name: adapt
description: Use only when you are adapting an imported project to Doppelgänger, that is, writing its adapters. How to write, run and check an adapter for each of the 10 types, and the rules that keep it exact. Do not use for ordinary work on the app.
---

# Writing a project's adapters

An **adapter** is code you write for one project that gives Doppelgänger one thing it needs from it.
Doppelgänger never reads the project's code itself: it reads only what the adapters output. Each project
gets its own adapters. One file per type, in this folder, says
what to do for it: `run.md`, `graph.md`, `routes.md`, `interactions.md`, `screens.md`, `table-use.md`,
`database-schema.md`, `database-rows.md`, `tests.md`, `test-results.md`. Read the one you are on.

## The rules

1. **No guessing.** An adapter reads the project exactly. Anything it can't read exactly goes in the
   output's `unresolved` list, with the line and why. If a whole adapter can't be exact, say so: set it
   to `unavailable` with a reason (in `adapters.json`, or in its output). Never output an approximation.
2. **Never refactor the app.** No unwrapping `asyncHandler`, no rewriting `fetch`, no renaming folders or
   moving files. Adapters read the app where it is and as it is written. The one exception is **Tests**,
   whose contract is a format: you may number test titles and add headers there (see `tests.md`), and
   a test must do the same before and after.
3. **You write only in `.doppelganger/`** (adapters and `adapters.json`), plus test files for Tests. Log
   every change you make with `log_change`.
4. **No shell.** You can't run the adapter yourself: call `run_adapter`, which runs it, checks its
   output against the contract and tells you what it found. (If you happen to have a shell, use `run_adapter` anyway:
   its check is the one that counts.) `list_adapters` lists only what the project's `adapters.json` lists, and whether
   each works; it is empty until you write the first. Count the same thing straight from the code
   with Grep and Glob, and compare. If the numbers differ, find out why before you go on.

## What an adapter is, concretely

A plain `.mjs` file in `.doppelganger/adapters/`. Doppelgänger runs it with `node`, with the project as
its working folder, no shell and a time limit. It reads `process.env.DG_PROJECT_DIR`, its settings from
`process.env.DG_ADAPTER_SETTINGS` (JSON), its arguments from `process.argv.slice(2)`, and prints **one JSON
document** to stdout (logs go to stderr):

```js
import { readFileSync } from 'node:fs';
const settings = JSON.parse(process.env.DG_ADAPTER_SETTINGS ?? '{}');
// ... read the project ...
process.stdout.write(JSON.stringify({ contract: 'routes@1', routes: [], unresolved: [] }));
// or, when it can't be exact:  { contract: 'routes@1', unavailable: 'why, in words' }
```

It can load TypeScript with `tsx` and read code with `ts-morph`: list them in
`.doppelganger/adapters/package.json`. That is installed only if the Run adapter lists the step:
`{ "cwd": ".doppelganger/adapters", "argv": ["npm", "install"] }`. The first line of the output is
always the type's `contract` (for example `routes@1`). The fields of each contract are in
`contracts.md`, next to this file; if your output breaks one, `run_adapter` tells you where.

**Write the project's own adapter, and reuse the shared helpers where they fit.** There is no adapter that reads a project
for you: every project, the to-do app included, is read through its own scripts in `.doppelganger/adapters/`. Some code is
shared, and your script can call it through the kit:

```js
import { adapt } from '@doppelganger/adapters/kit';
await adapt(async ({ projectDir, settings, args }, { helpers, extractor }) => ({ /* the output's fields */ }));
```

`adapt` runs your function, prints its fields with the `contract` line added, and turns a thrown error into a failed run.
The helpers (their settings are in `contracts.md`): `helpers.testResultsRunner` runs any project's Jest or Vitest;
`helpers.databaseSchemaSqlite` and `helpers.databaseRowsSqlite` read SQLite. `extractor` is the code reader behind the
to-do app (Express with `app.get(...)`, React Native screens, a `request()` helper), which reads only code written that way.
If the project is written that way you may call it, as the to-do app's own adapters do. **A helper returning something is
not evidence that it is right**, and neither is `status: ok`, which only means the output has the right shape. On a project
that isn't written like the to-do app the extractor returns plausible, wrong answers (on TripN it named `trip` for `trips`,
and missed every button the app's own component wraps). Whatever you call, check every count against your own count of the
code with Grep, and write your own reader where it misses.

## `adapters.json`

`.doppelganger/adapters.json`, one entry per type, for the types that apply:

```json
{ "adapters": [
  { "type": "routes", "entry": "adapters/routes.mjs", "contract": "routes@1", "status": "exact",
    "reads": ["server/src/**/*.ts", "server/package.json"] },
  { "type": "database-schema", "contract": "database-schema@1", "status": "unavailable",
    "reason": "the project defines no tables: they are made in the Supabase dashboard" }
] }
```

`reads` lists, as globs, every file the adapter depends on, so it is run again when they change; an
adapter with no `reads` runs every time. `entry` is a file under `.doppelganger/`.

## The whole job, in order

You start on your own: the page sends you a first message when a project is imported, so the person has typed nothing. After
that the person does **one thing**, approve your plan. Everything else is yours, and you do not ask again.

1. **Read, then plan.** Read the project (Read, Glob, Grep: you can't change anything yet). Then call `propose_adaptation`
   with **a few plain lines** (at most 12), each a summary with its details under it. One line can be a whole group: "Write a
   database adapter for Supabase", or "Number the 43 server tests T001 to T043" with the files as details. Don't list every
   change. Put what installing will run first in the Run line's details ("Installs: `npm ci` in `server/` and `mobile/`"),
   because that is what the person is approving. Say what each adapter will be (or that it will be `unavailable`, and why), what
   you'll number in the tests, and what installing runs. Then stop and wait: until the person approves, every write is refused
   and nothing is installed. The page will send you a message when they have.
2. **After Approve, carry the plan out**, in this order:
   1. Write the Run adapter and list it in `adapters.json`.
   2. `install_project`: it installs what the Run adapter lists, in the project's own folders. If a step fails, read the end of its
      output, fix the Run adapter, and call it again.
   3. If the project has tests: write its Tests and Test results adapters, then `check_tests` with `"before"`. Do this before you
      change any test (it is refused afterwards).
   4. Write the other adapters (the loop below). Log every change.
   5. If you number tests, do it now, and log it. Then `check_tests` with `"after"`. A test that passes and fails on its own is
      noticed and left out; a difference that stays is a problem: find out why before you go on.
   6. `adaptation_status`, and fix anything it reports (a file changed but not logged; anything outside adapters and tests).
   7. `finish_adaptation` with **a few plain sentences for the person**: what each adapter reads, and what could not be read
      exactly and why. It is refused until the rest holds up, and the reason tells you what is left.

## The loop, for each adapter type

Run first, then the rest (Graph and Routes need the project installed to resolve types).

1. Read the code that matters to this type. Find how this project does it.
2. Write the adapter, then its `adapters.json` entry.
3. `run_adapter` it. Read the counts and the problems.
4. Count the same thing straight from the code and compare. A difference is a bug in the adapter or in your count.
5. Repeat until it matches exactly or you can say, in one sentence, why it can't. Then mark it `unavailable`.
6. `log_change` what you wrote.
