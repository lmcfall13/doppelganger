---
type: spec
status: active
updated: 2026-10-24
---

# Graph and Feature Spec

**What the shared engineering state is made of, and how it is built from code.** Backend only for
now ([[0010 Backend first, frontend and decode deferred]]). The first target is the toy app's
server (`examples/todo-app/server/`). The schema is fixed in [[0008 Graph schema v0]] and the
feature model in [[0009 Features are an entry plus its reachable set]].

## Three layers, kept apart

| Layer | Holds | Built by |
|---|---|---|
| **Process graph** | Processes and the hand-offs between them. Nothing else | Extracted from code, deterministically |
| **Features** | What the software is for: description, constraints and tests, entries, agent-annotated paths | Agents and humans, checked against the graph |
| **Data** | Payloads in and out, status codes, test payloads, storage collections | Joined to features and tests by node ID. Never a node |

The graph never holds features or data. Features and data point *into* the graph by node ID.

## The process graph

### One node kind: `process`

A **process** is an executable unit that request data passes through: a named function, a route
handler, a middleware closure, or a store method. Containers (packages, directories, files,
owners), types, tests and storage are **not** nodes.

**What becomes a process:**
- Named function declarations and `const` arrow functions, at any depth.
- Function-valued properties of an object literal (the 8 store methods).
- Route handlers, named by their registration (`todoRoutes.patch('/:id')`).
- Closures returned by a factory, named after the factory (`requireAuth›mw`).
- Module-level code in an entry file, as one process (`server/src/index.ts‹module›`).

Anonymous callbacks that are none of the above are not processes. Their calls count as calls from
the nearest enclosing process.

### One edge kind: `invokes`

`A invokes B` means A hands control and data to B. Two attributes:

| Attribute | Values | Example |
|---|---|---|
| `mode` | `call`: B returns to A. `next`: a pipeline hand-off, and B answers the request itself | `setTodoDone → updateTodo` is `call`. `requireAuth›mw → PATCH /todos/:id` is `next` |
| `via` | `direct`, or the interface the call went through | `findOwnedTodo → findTodo` is `via: Store` |

Calls to code outside the repo (Express, `node:crypto`) are not edges. A call the extractor cannot
resolve to a process becomes an `unresolved` marker. It is never guessed.

### Node attributes

| Attribute | Rule | Example |
|---|---|---|
| `id` | File path plus qualified name, or plus the route registration | `server/src/routes/todoRoutes.ts#todoRoutes.patch('/:id')` |
| `file`, `lines` | Where the process is written. A location, **not** a collapse level | `server/src/routes/todoRoutes.ts`, 24–36 |
| `exported` | Whether code in other files can call it | `findOwnedTodo` is not |
| `owner` | The nearest enclosing class, or the factory function whose return value holds the process. Empty for plain module functions | `todoRoutes` |
| `role` | From the role table below. Shown as the node's **color** | `handler` |
| `phase` | `request` if reachable from an HTTP entry, `setup` if reachable only from process start | `request` |
| `entry` | Handlers only: method plus the full path | `PATCH /todos/:id` |

### Role table

Roles are matched on **resolved types, not names**, using the TypeScript compiler. The table is
per framework. A process that matches no row is `plain`.

| Role | Rule (Express) |
|---|---|
| `handler` | The last function argument of `.get/.post/.put/.patch/.delete(path, …)` on a value typed as Express `Router` or `Express` |
| `middleware` | A function passed to `.use(…)`, or a non-final function argument of a verb call. A factory call (`requireAuth(store)`) resolves to the closure it returns |
| `implements <I>` | A function-valued property of an object literal whose contextual type is a repo interface `I` |
| `plain` | Everything else. "Service" cannot be detected, so it is what is left over |

### Collapse levels

Outermost first: **repository → package → directory → owner → process.**

| Level | Defined by |
|---|---|
| repository | The repo root |
| package | The root `package.json` `workspaces`. One folder with its own `package.json` |
| directory | The folder path. A folder with one subfolder and no processes of its own is skipped (`src/`) |
| owner | The `owner` attribute. Processes without one sit directly under their directory |
| process | The node |

Collapsing a level groups processes by that attribute and merges the edges between groups into one
edge with a count. A group can be expanded while its neighbors stay collapsed. Groups are views
over the node-level graph, so no edge is lost. `file`, `role` and `phase` are not levels, but a
view can color or group by them.

Architecture names like "API" or "database" are not written in the code. In the toy app the
directories (`routes/`, `middleware/`, `services/`, `store/`) already play that part.

### How extraction stays deterministic

Built on the TypeScript compiler API (proposed: ts-morph, open decision 1 in [[Project State]]).
Same code in, byte-identical graph out, sorted by ID.

The extractor reads the **setup phase** to produce facts about the **request phase**:

1. **Full paths.** `app.use('/todos', todoRoutes(store))` in `app.ts` plus `router.patch('/:id', …)`
   in `todoRoutes.ts` gives `PATCH /todos/:id`.
2. **The middleware chain.** A `router.use(m)` before the verb registrations on the same router
   gives a `next` edge from `m` to each of those handlers.
3. **Interface dispatch.** A call that resolves to a `Store` member is followed to every object
   literal typed as `Store`, and recorded with `via: Store`.

**Supported patterns:** Express routers with literal paths, factories that return a closure or an
object literal, interface dispatch through object literals. Anything else (computed paths, spread
handlers, dynamic SQL) produces `unresolved`.

### Expected output for the toy server

This is the expectations test. The extractor must produce exactly this. **29 nodes, 28 edges,
0 unresolved.** It reflects the SQLite store ([[0011 The toy app stores data in SQLite]]).

**Request phase: 23 processes, 23 edges**

| Directory | Owner | Processes | Role |
|---|---|---|---|
| middleware | requireAuth | `requireAuth›mw` | middleware |
| routes | authRoutes | `POST /auth/login` | handler |
| routes | todoRoutes | `GET /todos`, `POST /todos`, `PATCH /todos/:id`, `DELETE /todos/:id` | handler |
| services | (none) | `login`, `userIdForToken`, `createUser`, `listTodos`, `createTodo`, `setTodoDone`, `deleteTodo`, `findOwnedTodo` | plain |
| store | createSqliteStore | `findUserByUsername`, `findUserById`, `insertUser`, `listTodosByOwner`, `findTodo`, `insertTodo`, `updateTodo`, `removeTodo` | implements Store |
| store | (none) | `toTodo` | plain |

```
next (4)   requireAuth›mw → GET /todos, POST /todos, PATCH /todos/:id, DELETE /todos/:id
call (19)  requireAuth›mw → userIdForToken
           userIdForToken → findUserById*
           POST /auth/login → login
           login → findUserByUsername*, createUser
           createUser → insertUser*
           GET /todos → listTodos;           listTodos → listTodosByOwner*
           POST /todos → createTodo;         createTodo → insertTodo*
           PATCH /todos/:id → setTodoDone;   setTodoDone → findOwnedTodo, updateTodo*
           DELETE /todos/:id → deleteTodo;   deleteTodo → findOwnedTodo, removeTodo*
           findOwnedTodo → findTodo*
           listTodosByOwner → toTodo;        findTodo → toTodo
           (* = via: Store)
```

**Setup phase: 6 processes, 5 edges.** Hidden by default.

```
server/src/index.ts‹module› → createSqliteStore, createApp
createApp → authRoutes, todoRoutes
todoRoutes → requireAuth
```

Collapsed to directories:

```
middleware ─next×4→ routes ─×5→ services ─×8→ store
middleware ─×1→ services       (internal: services → services ×3, store → store ×2)
```

## Features

A feature has four parts.

| # | Part | Status |
|---|---|---|
| 1 | **Description.** Free text, written by agents | Format open |
| 2 | **Constraints, each mapped to the tests that verify it** | Needed, not built. The access rule and `server/test/accessRules.test.ts` are the model case. A test cannot be linked to a constraint from code alone, so the link is an explicit tag |
| 3 | **Frontend mapping** | Deferred ([[0010 Backend first, frontend and decode deferred]]) |
| 4 | **Graph mapping** | See below |

### Graph mapping: entry plus reachable set

A feature names its **entry** route or routes. Its node set is the entry, the middleware that hands
off into it, and **every process reachable from there along `invokes`**. That is the union of the
paths for every possible input: success and failure together. It is deterministic. It can include
a route no real input takes, which is the safe direction.

### Paths: agent-annotated

A **path** is one outcome's route through the feature's nodes, for example "404, missing or not
yours". The agent finds the paths and annotates each one with a label, so a view can highlight
each path separately. The format is not designed yet. Two checks are deterministic:

1. Every path starts at the entry and follows real `invokes` edges inside the feature's node set.
2. Together, the paths cover every node in the set. An uncovered node is flagged.

Example, Toggle todo (`PATCH /todos/:id`):

| Path | Nodes |
|---|---|
| 401 not logged in | `requireAuth›mw` → `userIdForToken` → `findUserById` |
| 400 bad input | `requireAuth›mw` ⇒ handler |
| 404 missing or not yours | `requireAuth›mw` ⇒ handler → `setTodoDone` → `findOwnedTodo` → `findTodo` (→ `toTodo` if the row exists) |
| 200 toggled | `requireAuth›mw` ⇒ handler → `setTodoDone` → `findOwnedTodo` → `findTodo` → `toTodo`, then `setTodoDone` → `updateTodo` |

"Missing" and "not yours" differ only in whether `toTodo` runs. Whether the caller owns the todo is
decided by data (`ownerId ≠ userId`), not by which nodes run. That is why the access rule shows up
through its test's data, not through the graph.

### The toy server's features

| Feature | Entry | Nodes | Collections |
|---|---|---|---|
| Log in | `POST /auth/login` | 5 | `users` read and write |
| List todos | `GET /todos` | 7 | `users` read, `todos` read |
| Add todo | `POST /todos` | 6 | `users` read, `todos` write |
| Toggle todo | `PATCH /todos/:id` | 9 | `users` read, `todos` read and write |
| Delete todo | `DELETE /todos/:id` | 9 | `users` read, `todos` read and write |

Together they cover all 23 request-phase processes. `requireAuth›mw`, `userIdForToken` and
`findUserById` (the access check) are shared by the four todo features, which is why they all read
`users`.

## Data

Attached to features and tests, joined by node ID. Never a node.

- **Payloads.** What a feature takes in and gives back. Toggle takes a token, `:id` and
  `{ done }`, and gives back a `Todo` or `{ error }`.
- **Exits.** The status codes each handler can answer with, read from `res.status(…)` calls.
- **Test payloads.** The concrete inputs a test uses, for example Bob's token on Alice's todo.
- **Storage collections.** Which collections a feature reads and writes. Derived: the feature's
  node set contains store processes, and each one runs one literal SQL statement on one table. The
  collections are the tables in `server/src/store/schema.sql` (`users`, `todos`), read by running
  that file in an in-memory SQLite database. Each statement's verb and table are read from its
  literal ([[0011 The toy app stores data in SQLite]]).

## How we know it is right

1. **The expectations test.** The extractor's output equals the expected output above.
2. **The determinism test.** Two runs give byte-identical output.
3. **Path checks.** Every agent-annotated path passes the two checks above.

## Open questions

| # | Question |
|---|---|
| 1 | Tool stack: TypeScript and ts-morph is proposed, and lives where (`packages/graph`?) |
| 2 | The graph's file format on disk, and how it is shown to the agent |
| 3 | Who owns a feature's description: agent-written, human-approved, or both |
| 4 | The tag that links a test to a constraint |
| 5 | The path annotation format |
| 6 | How features are grouped: by shared nodes, by entry, by collection |

---

**Parent:** [[Specs]]
