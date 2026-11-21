---
type: spec
status: active
updated: 2026-11-03
---

# Toy App Spec

**The toy app is a test fixture for the graph, not a product.** The question is not "what app is
useful?" but "what code lets us test every graph feature, while staying small enough to draw by
hand?" Stack: React Native and Node ([[0002 Toy app stack is React Native and Node]]). Setup:
[[0003 Toy app setup]].

**Built on 2026-10-11** in `projects/todo-app/`, as the multi-user todo app below. The "Where each
feature lives" section maps every graph feature to the file that contains it. The "Open choices"
table is kept as the record of what was weighed.

**Doppelgänger calls it the mini-app:** the app it runs, inspects and tests. `npm run dg` starts it
(server on port 3000, Expo web client on port 8081), and the Workstation shows it live
([[0016 Workstation is a self-contained tab over the live graph]]).

**The graph-feature tables below predate [[0008 Graph schema v0]].** They name node and edge kinds
(`contains`, `renders`, constraint nodes) that the schema no longer has. They still say where each
part of the app lives. The graph the server must produce is in [[Graph and Feature Spec]].

## Design rules for a fixture

1. **Every graph feature appears at least once, and only a few times.** If a node or edge kind
   never appears, we can't test it. If it appears fifty times, we can't draw the graph by hand.
2. **Hand-drawable size:** about 20 files, under about 1,000 lines, and roughly 50–80 nodes.
3. **Edges are explicit in v0.** Prefer code where the relation is written down, such as
   `app.get('/todos', listTodos)` or `navigation.navigate('Detail')`. Avoid framework magic
   where it is implied, such as file-based routing. One deliberate implicit edge can come later
   as a harder case.
4. **Hold features back.** Whatever we don't build becomes a *scoped extension* eval task (add
   one screen or data source and change nothing else). The app should leave obvious room for them.

## What the graph needs the app to contain

| Graph feature | What the app needs | Example |
|---|---|---|
| Hierarchy (`contains`) at three levels | Two subsystems plus a shared package | `mobile/`, `server/`, `shared/` |
| Imports and calls | A call chain more than one hop deep | route → service → store |
| Component tree (`renders`) | Screens made from small components | `TodoListScreen` → `TodoItem` |
| **Client → server (across the network)** | API client functions matched to server routes | `api.getTodos()` → `GET /todos` |
| Shared data types | One type used on both sides | `Todo` in `shared/types.ts` |
| Client state | One store or hook that several components read | `useTodos()` |
| Navigation | Two or three screens with explicit navigation | List → Detail |
| Tests (`tests`, `verified-by`) | Server route tests and one pure-logic unit test | `todos.test.ts` |
| **Constraint nodes** (engineering state) | An access rule enforced in one place | "users see only their own todos" → auth middleware |

The two rows in bold are the interesting ones. **Client → server edges** are invisible to plain
import analysis. **The access rule** gives us a real engineering node that can link to the code
enforcing it and the test checking it. The proposal also asks for access-rule tests.

## Candidate app: multi-user todo list

The structure is familiar to everyone, so a hand-drawn graph is easy to check. The **must-have**
features:

1. **Stub login.** Enter a username and get a token, which is the user's id. No real auth. This
   provides the middleware and the access rule.
2. **Todo list screen.** Fetch the current user's todos. This exercises client → server, state,
   and `renders`.
3. **Add, toggle and delete.** This gives three write routes, each going route → service → store.
4. **Stats or detail screen.** This adds navigation, plus one pure function (for example
   `computeStats`) to give the call graph some depth.
5. **Tests.** Numbered tests, each written as a header of data
   ([[0020 The mini-app owns its tests, written as headers of data]]). There are two for now, and
   more are added one at a time.

**Held back as extension tasks:** due dates, tags or filters, and todos shared between users.
Swapping the storage backend was held back too, but SQLite has been added
([[0011 The toy app stores data in SQLite]]).

## Where each feature lives

Paths are relative to `projects/todo-app/`. This is the checklist the first extracted graph gets
compared against.

| Graph feature | Where it lives |
|---|---|
| Three subsystems | `mobile/`, `server/`, `shared/` |
| Call chain | `server/src/routes/todoRoutes.ts` → `services/todoService.ts` → `store/sqliteStore.ts` |
| Storage | SQLite: `server/src/store/schema.sql` (`users`, `todos`) and `server/src/store/sqliteStore.ts` |
| Component tree | `TodoListScreen` → `AddTodoForm`, `TodoItem`. `StatsScreen` → `StatRow` |
| Client → server | `mobile/src/api/client.ts`, one function per route, matched to `server/src/routes/*`. Every request goes through `request(method, path, …)`, the pattern the route finder reads ([[0018 Routes and tables are read from the code, never stored]]) |
| Shared types | `shared/src/types.ts`, imported by both sides |
| Cross-package call | `StatsScreen` → `computeStats` in `shared/src/stats.ts` |
| Client state | `mobile/src/state/TodosContext.tsx`, read by both screens |
| Navigation | `mobile/src/navigation/RootNavigator.tsx`, plus `navigate('Stats')` in `TodoListScreen` |
| Middleware | `server/src/middleware/requireAuth.ts`, mounted in `todoRoutes.ts` |
| **Access rule (constraint)** | Enforced in two places: `findOwnedTodo` in `server/src/services/todoService.ts` for toggle and delete, and `listTodosByOwner` in `server/src/store/sqliteStore.ts` (`WHERE owner_id = ?`) for listing. Not tested now: its test was removed when the tests were cut to two |
| Tests | `server/test/auth.test.ts` (**T001** Login is safe from SQL injection) and `server/test/todos.test.ts` (**T002** Rejects a todo with an empty title), written with the helpers in `server/test/spec.ts`. `shared` has no tests |

## Known security holes

Checked against the OWASP Top 10 (2021) on 2026-11-03. Stub auth is deliberate
([[0011 The toy app stores data in SQLite]]), so the first two are known, not accidents.

| Hole | Category | Where |
|---|---|---|
| **No password.** Anyone can log in as any existing user by typing the username | A07 Identification and Authentication Failures | `login` in `server/src/services/authService.ts` |
| **The token is the user's id and never expires.** Log out only forgets it in the app; the server cannot revoke it | A07 Identification and Authentication Failures | `userIdForToken` and `requireAuth` |
| Every origin may call the API (`cors()` with no options) | Low | `server/src/app.ts` |
| A title or username can be any length, up to `express.json()`'s default 100 kB body | Low | `createTodo`, `login` |

**Not holes:** SQL injection (every statement binds its values, and T001 checks it, A03 Injection),
and reaching another user's todos (`findOwnedTodo` and `listTodosByOwner`, A01 Broken Access
Control). Tests for the first two holes: [[Test the two authentication holes]].

## Open choices (settled in [[0003 Toy app setup]])

| Choice | Options | Leaning | Why |
|---|---|---|---|
| React Native setup | Expo vs. bare | **Expo, with a web target** | The web build keeps Playwright usable for the eval harness |
| Navigation | React Navigation vs. Expo Router | **React Navigation** | Explicit `navigate()` calls are visible edges. Expo Router's file-based routes are implied |
| Server framework | Express vs. Fastify vs. plain `http` | **Express** | Explicit route registration. It is also the framework models write most reliably, which matters for decode |
| Storage | In-memory vs. SQLite vs. JSON file | **In-memory behind a `store` module** | Smallest graph. Replaced by SQLite ([[0011 The toy app stores data in SQLite]]) |
| Language | TypeScript vs. JavaScript | **TypeScript** | Shared types give the cross-boundary data edges |
| Scope of the stack | Toy app only, or all ten eval tasks too | **Ask the group** | It decides whether the eval harness is web-based |

## Graph first or code first?

**Settled 2026-10-11: code first.** Luke chose to build the app and then build the graph from the
code. The original proposal is kept below.

**Original proposal: draw the graph first.** Spend about 30 minutes drawing the toy app's graph, then build
the app to match it. This gives us three things:

- **A spec** to build from.
- **A dry run of condition D**, which starts from a reference graph.
- **Ground truth** for encode: extract the built app, then diff the result against the drawing.

---

**Parent:** [[Specs]]
