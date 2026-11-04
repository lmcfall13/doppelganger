---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0012 The tool is TypeScript-only, built on ts-morph

## Context

The extractor has to name the target of `store.findTodo(id)`, which only a type checker can do,
and it has to stay deterministic. The toy app is TypeScript, and the ten eval tasks' stack is still
open. Supporting more languages splits into a language layer (find functions, resolve calls) and a
framework layer (roles, routes, middleware order, UI events), and the framework layer has to be
written per framework whatever the language.

## Decision

- **The tool reads TypeScript only for now.** It is written in TypeScript and lives in
  `doppelganger_util/` as npm workspaces in this repo.
- **It is built on ts-morph** (`doppelganger_util/extractor`), which wraps the TypeScript compiler.
  ts-morph 28 ships TypeScript 6.0, the repo's version.
- **It reads three parts of the app:**
  - **the server,** for the process graph, written to `doppelganger_util/graph.json` and committed.
    A test fails if the committed file differs from a fresh run.
  - **the client,** for what a person can do, the function each action runs, and the routes it
    calls ([[0017 Features are keyed by the function an interaction runs]],
    [[0018 Routes and tables are read from the code, never stored]]).
  - **the tests,** for each test's header of data
    ([[0020 The mini-app owns its tests, written as headers of data]]).
- **The frameworks it knows:**
  - **Express** on the server: the role table, full paths and the middleware order.
  - **React and React Native elements** on the client: any `on…` prop on an element declared
    outside the repo.
  - **Requests written as `request('METHOD', path)`.**
  - **Vitest tests written with the mini-app's `integrationTest` and `unitTest`.**
- **Anything else comes back unresolved or flagged, never guessed.**

## Alternatives considered

- **tree-sitter.** Not taken. It parses every language, but has no types, so calls through an
  interface could not be resolved and most edges would be `unresolved`.
- **Language servers (LSP) or SCIP indexes for many languages.** Not taken yet. They are the route
  to a second language: one client, with resolution from each language's own tools. They add
  version pinning and setup that one language does not need.
- **The raw TypeScript compiler API without ts-morph.** Not taken. Same results, more code. The
  extractor still drops to the raw API for signature resolution.

## Consequences

- A second language means a new language layer (likely tree-sitter plus SCIP or LSP) that emits
  the same graph. The schema ([[0008 Graph schema v0]]) does not change.
- A second server framework means new rows in the role table and new setup rules.
- An app that sends requests another way (calling `fetch` or `axios` directly) needs a new pattern
  in the route finder. Until then those requests are unresolved.
- Revisit when the eval tasks' stack is decided (open decision 2 in [[Project State]]).

---

**Parent:** [[Decisions]]
