---
type: spec
status: active
updated: 2026-10-26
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

It is extracted by `doppelganger_util/extractor` and written to `doppelganger_util/graph.json`
([[0012 The tool is TypeScript-only, built on ts-morph]]).

### One node kind: `process`

A **process** is an executable unit that request data passes through: a named function, a route
handler, a middleware closure, or a store method. Containers (packages, directories, files,
owners), types, tests and storage are **not** nodes.

**What becomes a process:**
- Named function declarations, class methods and constructors, and `const` arrow functions, at
  any depth.
- Function-valued properties of an object literal (the 8 store methods).
- Inline functions passed to an Express route or `use()` call, named by the registration
  (`todoRoutes.patch('/:id')`).
- A closure returned by a function process, named after it with `›fn` (`requireAuth›fn`).
- Module-level code that calls one of our processes, as one process per file
  (`index.ts#‹module›`).

Anonymous callbacks that are none of the above are not processes. Their calls count as calls from
the nearest enclosing process.

### Two edge kinds: `calls` and `next`

| Kind | Meaning | Found from | Example |
|---|---|---|---|
| `calls` | A's code calls B, and B returns to A | A call expression, resolved with the type checker | `setTodoDone → updateTodo` |
| `next` | Express hands the request from A to B because of registration order. No line of code calls B | The registration calls, read in order | `requireAuth›fn → todoRoutes.patch('/:id')` |

A call through an interface (`store.findTodo(id)` where `store: Store`) becomes a `calls` edge to
the one process that implements that member. With zero, or two or more, implementations it is
`unresolved`. Calls to code outside the package are not edges: outside the repo (Express,
`node:crypto`) they are dropped, and inside the repo (another workspace package) they are
`unresolved`. A process handed to other code as a value (`setTimeout(fn)`) is `unresolved`,
because whether it runs is not knowable. Nothing is ever guessed.

### Node attributes

| Attribute | Rule | Example |
|---|---|---|
| `id` | File path (relative to the app root), `#`, and the qualified name | `server/src/routes/todoRoutes.ts#todoRoutes.patch('/:id')` |
| `package`, `file`, `lines` | Where the process is written. A location, **not** a collapse level | `server`, `server/src/routes/todoRoutes.ts`, 24–36 |
| `owner` | The nearest enclosing class or function process. Empty for module-level functions | `todoRoutes` |
| `role` | From the role table below. Shown as the node's **color** | `handler` |
| `phase` | `request` if it is a handler, middleware or API entry, or reachable from one. Otherwise `setup` if reachable from module-level code. Otherwise `unreached` | `request` |
| `entry` | Handlers: method plus the full path. API entries: how a caller reaches the export ([[0015 Library entries are what its API files export]]) | `PATCH /todos/:id`, `Chart.update` |

`unreached` means nothing reaches the process: dead code, code only tests call, or code behind an
`unresolved` call. A view shows it faded, so missing edges stay visible.

### Role table

Roles are matched on **resolved types, not names**, using the TypeScript compiler. The table is
per framework. A process that matches no row is `plain`.

| Role | Rule (Express) |
|---|---|
| `handler` | The last function argument of `.get/.post/.put/.patch/.delete(path, …)`, where the method is declared by Express's types |
| `middleware` | A function passed to `.use(…)`, or a non-final function argument of a route call. A factory call (`requireAuth(store)`) resolves to the closure it returns |
| `api` | Libraries only: an exported function, a public method of an exported class, or a function property of an exported object, exported from one of the target's API files. Replaces `plain` only. The rules are in [[0015 Library entries are what its API files export]] |
| `implements <I>` | A function-valued property of an object literal whose contextual type is a repo interface `I`, or a method of a class that `implements I` |
| `plain` | Everything else. "Service" cannot be detected, so it is what is left over |

### Collapse levels

Outermost first: **repository → package → directory → owner → process.**

| Level | Defined by |
|---|---|
| repository | The app root |
| package | The `package` attribute: one folder with its own `package.json` |
| directory | The folder path inside the package (`src/routes`). Flat: folders are not nested inside each other |
| owner | The `owner` attribute. Processes without one sit directly under their directory |
| process | The node |

Collapsing a level groups processes by that attribute and merges the edges between groups into one
edge with a count. A group can be expanded while its neighbors stay collapsed. Groups are views
over the node-level graph, so no edge is lost. `file`, `role` and `phase` are not levels, but a
view can color or filter by them.

Architecture names like "API" or "database" are not written in the code. In the toy app the
directories (`routes/`, `middleware/`, `services/`, `store/`) already play that part.

### How extraction stays deterministic

Same code in, byte-identical `graph.json` out: keys sorted, one node or edge source per line.

The extractor reads the **setup phase** to produce facts about the **request phase**:

1. **Full paths.** `app.use('/todos', todoRoutes(store))` in `app.ts` plus `router.patch('/:id', …)`
   in `todoRoutes.ts` gives `PATCH /todos/:id`.
2. **The middleware chain.** The app's middleware before the mount, then the router's middleware
   before the route, then inline middleware. Consecutive items get `next` edges.
3. **Interface dispatch.** A call that resolves to a `Store` member is followed to the one process
   that implements it.

**Library targets** name their API files in `doppelganger_util/extractor/src/config.ts`, and
what those files export becomes the entries ([[0015 Library entries are what its API files export]]).
The test case is `doppelganger_util/extractor/test/fixtures/library/`.

**Supported patterns:** Express routers held in variables with literal paths, factories that
return a router, a closure or an object literal, and interface dispatch with one implementation.
Anything else (computed paths, `app[method](…)`, routers mounted twice, two implementations)
produces `unresolved`. The test case is `doppelganger_util/extractor/test/fixtures/unsupported/`.

### Expected output for the toy server

This is the expectations test (`doppelganger_util/extractor/test/extract.test.ts`). **29 nodes,
24 `calls`, 4 `next`, 0 unresolved.**

**Request phase: 23 processes, 23 edges**

| Directory | Owner | Processes | Role |
|---|---|---|---|
| middleware | requireAuth | `requireAuth›fn` | middleware |
| routes | authRoutes | `POST /auth/login` | handler |
| routes | todoRoutes | `GET /todos`, `POST /todos`, `PATCH /todos/:id`, `DELETE /todos/:id` | handler |
| services | (none) | `login`, `userIdForToken`, `createUser`, `listTodos`, `createTodo`, `setTodoDone`, `deleteTodo`, `findOwnedTodo` | plain |
| store | createSqliteStore | `findUserByUsername`, `findUserById`, `insertUser`, `listTodosByOwner`, `findTodo`, `insertTodo`, `updateTodo`, `removeTodo` | implements Store |
| store | (none) | `toTodo` | plain |

```
next (4)    requireAuth›fn → GET /todos, POST /todos, PATCH /todos/:id, DELETE /todos/:id
calls (19)  requireAuth›fn → userIdForToken
            userIdForToken → findUserById
            POST /auth/login → login
            login → findUserByUsername, createUser
            createUser → insertUser
            GET /todos → listTodos;           listTodos → listTodosByOwner
            POST /todos → createTodo;         createTodo → insertTodo
            PATCH /todos/:id → setTodoDone;   setTodoDone → findOwnedTodo, updateTodo
            DELETE /todos/:id → deleteTodo;   deleteTodo → findOwnedTodo, removeTodo
            findOwnedTodo → findTodo
            listTodosByOwner → toTodo;        findTodo → toTodo
```

**Setup phase: 6 processes, 5 `calls`.** Hidden by default.

```
index.ts#‹module› → createSqliteStore, createApp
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
off into it, and **every process reachable from there along `calls` and `next`**. That is the union of the
paths for every possible input: success and failure together. It is deterministic. It can include
a route no real input takes, which is the safe direction.

### Paths: agent-annotated

A **path** is one outcome's route through the feature's nodes, for example "404, missing or not
yours". The agent finds the paths and annotates each one with a label, so a view can highlight
each path separately. The format is not designed yet. Two checks are deterministic:

1. Every path starts at the entry and follows real `calls` and `next` edges inside the feature's node set.
2. Together, the paths cover every node in the set. An uncovered node is flagged.

Example, Toggle todo (`PATCH /todos/:id`):

| Path | Nodes |
|---|---|
| 401 not logged in | `requireAuth›fn` → `userIdForToken` → `findUserById` |
| 400 bad input | `requireAuth›fn` ⇒ handler |
| 404 missing or not yours | `requireAuth›fn` ⇒ handler → `setTodoDone` → `findOwnedTodo` → `findTodo` (→ `toTodo` if the row exists) |
| 200 toggled | `requireAuth›fn` ⇒ handler → `setTodoDone` → `findOwnedTodo` → `findTodo` → `toTodo`, then `setTodoDone` → `updateTodo` |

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

Together they cover all 23 request-phase processes. `requireAuth›fn`, `userIdForToken` and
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
3. **The freshness test.** The committed `doppelganger_util/graph.json` equals a fresh run.
4. **Path checks.** Every agent-annotated path passes the two checks above.

## Open questions

| # | Question |
|---|---|
| 1 | Who owns a feature's description: agent-written, human-approved, or both |
| 2 | The tag that links a test to a constraint |
| 3 | The path annotation format |
| 4 | How features are grouped: by shared nodes, by entry, by collection |

---

**Parent:** [[Specs]]
