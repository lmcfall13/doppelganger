---
type: spec
status: active
updated: 2026-12-10
---

# Graph and Feature Spec

**What the shared engineering state is made of, and how it is built from code.** The target is the
toy app in `projects/todo-app/`. The process graph holds its server only. Its client is read for
features but not graphed ([[0010 Backend first, frontend and decode deferred]]). The schema is
fixed in [[0008 Graph schema v0]], the feature model in
[[0009 Features are what a person does, plus the code it reaches]], and explanations in
[[0023 Features are explained by stage and part, with a project glossary]].

## Four layers, kept apart

| Layer | Holds | Built by |
|---|---|---|
| **Process graph** | Processes and the hand-offs between them. Nothing else | Extracted from the server's code, deterministically |
| **Features** | What a person can do in the app: description, triggers, tests, graph mapping. Constraints later | Triggers and graph mapping read from code. Description and tests stored in Doppelgänger's database |
| **Explanations** | Per feature, each function's stage, part, key and note, plus named selections such as outcomes | Written by the agent, using the terms in the project glossary, and stored in Doppelgänger's database |
| **Data** | What tests put in and expect back, what a run returned, the tables a feature touches | Test headers in the mini-app, test runs, and the SQL in the code. Never a node |

The graph never holds features, explanations or data. They point *into* the graph by node ID.

## The process graph

It is extracted by `doppelganger_util/extractor` and written to `projects/todo-app/.doppelganger/graph.json` (each project has its own, [[0031 Projects are folders in projects, one open at a time, with the same layout]])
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
| `role` | `handler` and `middleware` from the Routes adapter (a route's handler, or what runs `before` it); `implements <Interface>` or `plain` from the Graph adapter. Shown as the node's **color** | `handler` |
| `phase` | Worked out by Doppelgänger from the routes (`adapters/src/assemble.ts`): `request` if it is a handler or middleware, or reachable from one. Otherwise `setup` if reachable from module-level code. Otherwise `unreached` | `request` |

A node has no route attribute: routes (method, full path and the handler's node) come from the project's Routes adapter, the one place they are read from ([[Adapters]]).

`unreached` means nothing reaches the process: dead code, code only tests call, or code behind an
`unresolved` call. A view shows it faded, so missing edges stay visible.

### Role table

Roles are matched on **resolved types, not names**, using the TypeScript compiler. The table is
per framework. A process that matches no row is `plain`.

| Role | Rule (Express) |
|---|---|
| `handler` | The last function argument of `.get/.post/.put/.patch/.delete(path, …)`, where the method is declared by Express's types |
| `middleware` | A function passed to `.use(…)`, or a non-final function argument of a route call. A factory call (`requireAuth(store)`) resolves to the closure it returns |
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

The model is in [[0009 Features are what a person does, plus the code it reaches]]. A feature is
something a person does to an object in the app. It has five parts:

| # | Part | Where it comes from |
|---|---|---|
| 1 | **Description.** One per feature, in plain words | Doppelgänger's database, written from the feature card or by the agent ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]) |
| 2 | **Triggers.** The interactions that run it | Read from the client's JSX ([[0017 Features are keyed by the function an interaction runs]]) |
| 3 | **Tests,** by number | Numbers in Doppelgänger's database, pointing at the mini-app's tests ([[0020 The mini-app owns its tests, written as headers of data]]) |
| 4 | **Graph mapping** | Computed: its routes from the client, then the reachable set below ([[0018 Routes and tables are read from the code, never stored]]) |
| 5 | **Constraints** | Not built ([[Add constraints]]) |

### Keys

An interaction's key is `<file>#<Component>/<Element>[<name>]/<event>`. Interactions that run the
same named function are one feature, keyed by that function (`<file>#<Owner>.<name>`). An inline
handler keeps the interaction's key. Where names come from, what counts as an action, and the
current, new and stale statuses are in
[[0017 Features are keyed by the function an interaction runs]].

### Graph mapping: routes plus reachable set

The route finder reads which routes a feature's triggers can call. For each route, the node set is
its handler, the middleware that hands off into it, and **every process reachable from there along
`calls` and `next`**. A feature's subgraph is the union over its routes: the paths for every
possible input, success and failure together. It can include a branch no real input takes, which is
the safe direction. It is computed on every change and never stored. A feature that never reaches
the server has an empty subgraph.

### Paths: recorded from test runs

A **path** is what one test step actually ran: the processes V8 counted while the step's request
was handled, put in order by the graph's edges
([[0021 Test steps record which functions ran, and Replay shows only those]]). Paths are recorded,
not annotated. Recorded on the toy app:

| Step | Request and answer | Ran |
|---|---|---|
| T002, step 1 | `POST /todos` with `{ title: '  ' }` → 400 | `requireAuth›fn` → `userIdForToken` → `findUserById`, then ⇒ `todoRoutes.post('/')`. `createTodo` and `insertTodo` did not run |
| T001, step 1 | `POST /auth/login` with a new username → 200 | `authRoutes.post('/login')` → `login` → `findUserByUsername`, then `login` → `createUser` → `insertUser` |
| T001, step 3 | `POST /auth/login` as alice, who exists → 200 | `authRoutes.post('/login')` → `login` → `findUserByUsername` |

Whether the caller owns a todo is decided inside `findOwnedTodo` by comparing data
(`ownerId ≠ userId`), not by a process of its own. Toggling someone else's todo runs the same
processes as toggling a missing one, plus `toTodo`, and both answer 404. That is why the access rule
shows up through a test's data, not through the graph.

### The toy app's features

Six features, read from `projects/todo-app/mobile/` (8 interactions):

| Feature | Triggers | Routes | Nodes | Tables | Tests |
|---|---|---|---|---|---|
| Log in | Log in button, Enter in Username | `POST /auth/login`, `GET /todos` | 12 | `users`, `todos` | T001 |
| Add a to-do | Add button, Enter in New todo | `POST /todos` | 6 | `users`, `todos` | T002 |
| Delete a to-do | A row's Delete button | `DELETE /todos/:id` | 9 | `users`, `todos` | |
| Mark a to-do done | Pressing a row (`onToggle`) | `PATCH /todos/:id` | 9 | `users`, `todos` | |
| Log out | Log out button | none | 0 | none | |
| Open stats | Stats button | none | 0 | none | |

Their keys, all under `mobile/src/`:

```
screens/LoginScreen.tsx#LoginScreen.submit
components/AddTodoForm.tsx#AddTodoForm.submit
components/TodoItem.tsx#TodoItem/Pressable[Delete]/onPress
components/TodoItem.tsx#TodoItem/Pressable[onToggle]/onPress
state/AuthContext.tsx#AuthProvider.signOut
screens/TodoListScreen.tsx#TodoListScreen/Button[Stats]/onPress
```

- **Log in reaches `GET /todos`** because logging in sets the token, and an effect that depends on
  the token loads the list.
- **Log out reaches nothing.** It sets the token to `null`, and the effect's `if (!token)` guard
  stops the request.
- **Together they cover all 23 request-phase processes.** `requireAuth›fn`, `userIdForToken` and
  `findUserById` (the access check) are shared by the four features that reach the server, which is
  why each touches `users`.
- **The descriptions and test numbers are placeholders,** written by hand until the agent writes
  them.

## Explanations

The model is in [[0023 Features are explained by stage and part, with a project glossary]]. The
agent explains a feature in two ways: by setting fields on the functions in its subgraph, and by
naming selections of nodes and edges. Explanations only explain. They never propose changes or
change the graph.

| Field, per feature | Value |
|---|---|
| `stage` | one stage from the project glossary |
| `part` | one part listed under that stage |
| `key` | whether the function is crucial in this feature |
| `note` | free text about this one function |

- **Every function in the subgraph** gets exactly one stage and one part, or shows as "Not explained
  yet". The same function can have different values in different features.
- **The project glossary** is a tree of stages and the parts allowed under each, built by the agent
  for each project. There is no default list.
- **Three zooms** draw a feature's graph: Story (one box per stage), Parts (one box per part) and
  Code (each function, with key functions marked).
- **When the graph changes,** a new function shows as not explained yet, a removed one's annotations
  are kept and marked stale, a renamed one's move across if its body is unchanged, and an edited
  one's are marked "check".

**Expected for Delete a to-do,** once the agent explains it (★ marks `key`):

```
Delete a to-do
├─ Identify: "Make sure you're logged in"
│   ├─ Read the credential   requireAuth›fn ★
│   ├─ Find the user         userIdForToken ★
│   └─ Data access           findUserById
├─ Authorize: "Check the to-do is yours"
│   ├─ Ownership rule        findOwnedTodo ★
│   ├─ Data access           findTodo
│   └─ Conversion            toTodo
└─ Do: "Delete it"
    ├─ Entry                 DELETE /todos/:id handler
    ├─ Business rule         deleteTodo ★
    └─ Data access           removeTodo ★
```

Its selections are the outcomes "Not logged in" (401), "Not found" (404) and "Deleted" (204).

## Data

Attached to features through their tests and their subgraph. Never a node.

- **Test headers.** What each test puts in and expects back
  ([[0020 The mini-app owns its tests, written as headers of data]]). An integration test lists who
  exists first (`given`), then steps, each with whose token it sends (`as`), a request (method, path,
  body) and the expected status and body. A unit test names a function, its input and the expected
  result. For example, T002 gives user `luke`, then as luke sends `POST /todos` with
  `{ title: '  ' }` and expects 400 with `{ error: 'title is required' }`.
- **What a run returned.** Each step's actual status and body, and which processes ran. Shown in
  the page until it reloads, never stored.
- **Tables.** Which tables a feature touches, from the literal SQL of the processes in its subgraph
  ([[0018 Routes and tables are read from the code, never stored]]). Whether it reads or writes them
  is not told apart, by choice
  ([[0023 Features are explained by stage and part, with a project glossary]]).
- **Payloads and exits** are stated per test by the headers. Reading them from the code (types,
  `res.status(…)` calls) is not built.

## How we know it is right

All in `npm run dg:test`.

1. **The expectations test.** The extractor's output equals the expected graph above
   (`doppelganger_util/extractor/test/extract.test.ts`).
2. **The determinism test.** Two runs give byte-identical output.
3. **The freshness test.** The committed `projects/todo-app/.doppelganger/graph.json` equals a fresh run.
4. **The interactions test.** The toy client gives exactly its 8 interactions, with their keys and
   where each name came from (`doppelganger_util/extractor/test/interactions.test.ts`).
5. **The routes test.** Each interaction's routes and handler on the toy app, which match what the
   app really sent in the 2026-11-02 experiment, plus a fixture for each rule
   (`doppelganger_util/extractor/test/routes.test.ts`).
6. **The tables test** (`doppelganger_util/extractor/test/tables.test.ts`).
7. **The test-headers test.** T001's and T002's headers as read from the code, plus a fixture with
   every header form (`doppelganger_util/extractor/test/tests.test.ts`).
8. **The runner and recorder tests.** Fixture tests run by number, return what they got back, and
   record the functions each step ran (`doppelganger_util/server/test/miniApp.test.ts`).

## Open questions

| # | Question |
|---|---|
| 1 | The format of a constraint, and how it links to tests ([[Add constraints]]) |
| 2 | How a new test gets mapped to its features automatically |
| 3 | How a feature's record follows it when its key changes (a renamed handler or label) |
| 4 | ~~Whether client-side code (state, navigation) should appear in a feature's subgraph, for features like Open stats that never reach the server~~ Settled: no. The graph stays the server's functions, and screens and links are designed on Build ([[0033 Build designs proposed screens, and only the agent writes code]]) |

Settled since the first version: who owns the description (one per feature, edited by a person or
written by the agent), where features, the glossary and explanations are stored ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]), the path format (replaced by
recorded runs, [[0021 Test steps record which functions ran, and Replay shows only those]]), and
how features are grouped (by the function they run,
[[0017 Features are keyed by the function an interaction runs]]), and whether tables say read or
write (they don't, [[0023 Features are explained by stage and part, with a project glossary]]).

---

**Parent:** [[Specs]]
