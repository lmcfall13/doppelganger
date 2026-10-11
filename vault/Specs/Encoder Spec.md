---
type: spec
status: draft
updated: 2026-10-11
---

# Encoder Spec

**How we build the graph from code: encode v0** ([[Glossary]]). The first target is the toy app
([[Toy App Spec]]). This is a brainstorm from 2026-10-11 and nothing is agreed.

## What encode has to be

- **Deterministic.** Same code in, byte-identical graph out. Experiment 2 measures graph–code
  fidelity by rebuilding after each edit, and a noisy extractor would hide real drift.
- **Stable IDs.** A node keeps its ID across rebuilds unless its code moves or is renamed.
  Diffs, precision and recall, and anything humans attach to a node all depend on this.
- **Honest about provenance.** Everything encode emits is `extracted`. Anything a human or agent
  adds is marked as theirs, so the two can always be told apart.

## Recommended approach: three layers

| Layer | What it finds | How | Provenance |
|---|---|---|---|
| **1. Structure** | Repository → package → directory → file → symbol, with `contains` | Walk the workspace packages | extracted |
| **2. Code relations** | `imports`, `calls`, `renders`, `uses-type` | **TypeScript type checker** (ts-morph) resolves every reference to its declaration, across files and packages | extracted |
| **3. Framework links** | Routes, client → server, navigation, middleware, tests | Small rule-based **linkers**, one per pattern | extracted |
| *Later: 4. Engineering* | Objectives, constraints, decisions | An **overlay file** that humans and agents edit, joined to code by node ID | human / agent |

**Why the type checker and not tree-sitter.** The proposal names tree-sitter. Tree-sitter only
sees syntax, though, so it cannot tell which `login` a call refers to, or follow `* as api`
through to the right file. We would have to write our own name resolver. The TypeScript compiler
already has one, and the toy app is TypeScript throughout. **The cost:** TypeScript only. If the
eval tasks stay React Native + Node, that cost is zero. Keep the extractor behind a small
interface so a tree-sitter version can be added for comparison.

**Why not an LLM pass.** It would find things rules miss, but it is not deterministic, which
breaks Experiment 2. An LLM pass can come later as its own layer, with `provenance: agent`.

## v0 node kinds

| Kind | In the toy app | ID |
|---|---|---|
| `repository` · `package` · `directory` · `file` | `mobile`, `server`, `shared` | `file:server/src/app.ts` |
| `function` | `findOwnedTodo`, `computeStats` | `fn:server/src/services/todoService.ts#findOwnedTodo` |
| `component` | `TodoItem`, `StatsScreen` (a function returning JSX) | `fn:mobile/src/components/TodoItem.tsx#TodoItem` |
| `type` | `Todo`, `Store` | `type:shared/src/types.ts#Todo` |
| `route` | `GET /todos/:id`, with its inline handler as the body | `route:PATCH /todos/:id` |
| `screen` | `Login`, `Todos`, `Stats` | `screen:Stats` |
| `test` | Each `it(...)` case | `test:server/test/accessRules.test.ts#cannot delete another user's todo` |

Left out of v0: statements, local variables, style objects, and anonymous callbacks. Route
handlers are the one exception, because a route *is* its handler.

## v0 edge kinds

| Edge | Family (proposal §5.1) | Found by |
|---|---|---|
| `contains` | structural | layer 1 |
| `imports`, `calls`, `renders`, `uses-type` | dependency | type checker |
| `requests`: client function → route | dependency | linker: `request('GET', '/todos')` matched against registered routes |
| `navigates`: component → screen | dependency | linker: `navigation.navigate('Stats')` and `Stack.Screen` |
| `guarded-by`: route → middleware | dependency | linker: `router.use(requireAuth(...))` |
| `tests`: test → route or function | verification | linker: supertest calls and direct calls inside `it(...)` |

## The hard cases in the toy app

These are worth knowing in advance, because each one breaks a naive extractor:

1. **Route prefixes are spread across files.** `app.use('/todos', todoRoutes(store))` in `app.ts`
   plus `router.patch('/:id', ...)` in `todoRoutes.ts` together make `PATCH /todos/:id`. The
   linker has to follow the factory call to its router.
2. **Client paths are template strings.** `` `/todos/${id}` `` has to normalize to `/todos/:id`
   before it can match a route.
3. **Namespace and default imports.** `api.getTodos` (via `* as api`) and `<TodoItem />` (a
   default export) both need the type checker to resolve them.
4. **Tests hit routes, not functions.** `request(app).get('/todos')` should link to the route, so
   it reuses the client → server matcher.
5. **The access rule is not in the code as a fact.** It lives in a comment and in tests. That is
   why engineering nodes go in the overlay (layer 4), not the extractor.

## Output

- **`examples/todo-app/graph.json`, committed.** `{ schemaVersion, nodes, edges }`, sorted by ID
  so that git diffs are clean and two runs match. Its history *is* research data.
- **Each node:** `id`, `kind`, `label`, `source` (file and line range), `provenance`. Each edge:
  `id` (`kind:from->to`), `kind`, `from`, `to`, `provenance`. The hierarchy lives only in
  `contains` edges, never also in a `parent` field, so it exists in one place.
- **A Mermaid view** (`graph.md`), file level only, for humans. GitHub renders it, so the team can
  read the graph without any tool.

## How we know it is right

1. **An expectations test.** Turn the "Where each feature lives" table in [[Toy App Spec]] into a
   list of nodes and edges that must exist. For example: a `requests` edge from
   `mobile/src/api/client.ts#getTodos` to `route:GET /todos`. This is a partial reference graph
   without drawing the whole thing.
2. **A determinism test.** Run twice and require byte-identical output.
3. **Eyeball the Mermaid view** once per change.

## Proposed steps

| # | Step | Estimate |
|---|---|---|
| 1 | Schema v0: node and edge kinds, the ID scheme, and graph types in `packages/schema` | 1–2 h |
| 2 | Layer 1: the structure pass | about 2 h |
| 3 | Layer 2: type-checker edges | 2–3 h |
| 4 | Layer 3: the four linkers (routes, requests, navigation, tests) | 3–4 h |
| 5 | The expectations and determinism tests, plus the Mermaid view | 1–2 h |

**Later:** the overlay file with the first constraint node (the access rule), a tree-sitter
backend for comparison, and an LLM pass.

## Decisions this needs

| # | Decision | Recommendation |
|---|---|---|
| 1 | Type checker (ts-morph) or tree-sitter | **ts-morph** for v0. Tree-sitter later, for comparison |
| 2 | The tool's stack and location | TypeScript, `packages/schema` and `packages/encode`, in the same npm workspace |
| 3 | Where engineering nodes live | **An overlay file** keyed by node ID, not comment markers in the code |
| 4 | Commit `graph.json`? | **Yes.** Its diffs over time are data |
| 5 | Include directories and types in v0? | **Yes.** Directories test collapse, and types carry the cross-boundary edges |

---

**Parent:** [[Specs]]
