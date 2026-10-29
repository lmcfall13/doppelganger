---
type: decision
status: proposed
updated: 2026-10-26
decided-by: tim
---

# 0015 Library entries are what its API files export

## Context

We pointed the extractor at chart.js, a charting library with no Express routes. With no
handlers or middleware, nothing was in the `request` phase: 1,103 of 1,151 processes came out
`unreached`, and the Stack Overview faded almost the whole graph. A library's callers come in
through what it exports, not through HTTP routes.

## Decision

- **A target can name API files** (`api`, relative to the app root). For chart.js that is
  `src/index.ts`. The toy server names none, so its graph is unchanged.
- **chart.js is a local target, not the committed one.** `chart.js/` is not in git, so it goes in
  the gitignored `doppelganger_util/target.local.json`, and its graph in the gitignored
  `graph.local.json` (`doppelganger_util/extractor/src/config.ts`). The committed target and
  `graph.json` stay the toy server's.
- **What an API file exports becomes an entry**, following `export *`, renamed re-exports and
  namespace exports:
  - an exported function: `createChart`
  - a public method or constructor of an exported class: `Chart.update`, `new Chart`
  - a function-valued property of an exported object, such as a plugin hook: `Legend.afterUpdate`
- **Public means not `private`, `protected` or `#private`.** In JavaScript, JSDoc `@private` and
  `@protected` count, because the compiler reads them as modifiers. A leading `_` does not count:
  that is a naming convention, and roles are never read from names.
- **The new role is `api`.** It replaces `plain` only. A process that already has a role, such as
  `implements DateAdapter`, keeps it and still gets its entry. A process exported under several
  names takes the shortest, then the first by code point.
- **`request` is kept as the phase name.** It now means "reachable from an entry": an HTTP request,
  or a call into the library's API. Renaming it would have changed the toy server's graph, the
  spec and the page for no gain.
- This **extends** [[0012 The tool is TypeScript-only, built on ts-morph]]. It does not replace it.

## Alternatives considered

- **Treat every exported symbol of every file as an entry.** Not taken. Most files in a library
  export things for its other files to use, so nearly everything would be an entry and the phase
  would mean nothing.
- **Read the entry file from `package.json` `exports`.** Not taken. It points at built files in
  `dist/`, not at the source the extractor reads.
- **Treat `_`-prefixed methods as private.** Not taken, because it reads names. As a result,
  chart.js's `_`-prefixed methods are entries.

## Consequences

- On chart.js: 757 `request`, 28 `setup`, 366 `unreached`, with 279 `api` processes (2026-10-26,
  without chart.js's `node_modules` installed).
- Edges are unchanged: 1,576 `calls`, 607 unresolved. Most of what is still unreached is behind
  calls the type checker cannot resolve (untyped JavaScript parameters), behind subclass overrides,
  or behind dispatch by string name (plugin hooks, the controller registry). An override rule is
  the next step to consider.
- Teammates without `chart.js/` are unaffected. The toy server's expectations test and the page
  tests extract the toy server themselves, and the freshness test checks whichever graph file the
  current target writes, so all of them pass with or without a local target.
- Revisit if a library's API is so wide that almost everything is an entry.

---

**Parent:** [[Decisions]]
