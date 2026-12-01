# The contracts: what each adapter prints

Every adapter prints one JSON document: `{ "contract": "<type>@<version>", …fields }`, with the fields below
at the top level. `kit.main` adds the contract line. Or, when it cannot be exact,
`{ "contract": "<type>@<version>", "unavailable": "why, in words" }`. `run_adapter` checks it and tells you
what is wrong. In `adapters.json`, an adapter that can't be exact at all is `"status": "unavailable"` with a
`reason`, and has no `entry`. Graph and Routes are at version 2; the others at 1.

**File paths** are relative to the project, with `/`. A **node ID** is `file#qualifiedName`, such as
`server/src/controllers/tripController.ts#createTrip`. A **route** is written `METHOD /path`, such as
`DELETE /todos/:id` (a data segment is `:name`; any name matches).

## run

`install`: steps `{ cwd, argv }` (argument list, never a shell string; `cwd` is a folder in the project).
Write `node`, `npm` and `npx` as those words: Doppelgänger starts them the same on every system.
`start`: `{ name, cwd, argv, env?, ready: { url?, port? } }`; `url` and `port` are strings, and you write
`{serverPort}` and `{clientPort}` where a port goes (so `"port": "{serverPort}"`).
`web`: `{ url, storage? }` of the page that shows the app (such as `http://localhost:{clientPort}`), or `null`.
`storage` is what the page's local storage starts with when the person has saved nothing: for an app that
takes a setting, such as its server's address, from what was saved in it.
`needs`: `{ name, why, where?, fallback? }`, names only, never values; `fallback: true` when the code has a default.
Optional: `checked` (things you saw work), `problems` (things worth knowing).

## graph

`graph`: `{ root, packages, nodes, calls, unresolved, startup? }`. `root` is the project's path from the repo,
`projects/<slug>`; `packages` the folders read. `nodes[id]` = `{ package, file, lines: [start, end], owner: string | null,
role? }`; `role` is `implements <x>` or `plain` (or left out). `calls[id]` = node IDs the function calls.
`unresolved[id]` = `[{ line, code, why }]`: code it could not follow, never guessed. `startup` = node IDs that
run when the server starts (a file's top-level code), not for a request. Optional `fingerprints` (node ID to a
hash of its code).

**Nothing about routes goes here.** No `entry`, no `handler` or `middleware` role, no `next`, no `phase`:
the check refuses them. Which functions answer requests, and what runs before them, is the Routes adapter's to say.

## routes

`routes`: `[{ method, path, handler, before?, note? }]`: `method` upper case, `path` complete with every mount
(starts with `/`), `handler` a graph node ID, or `null` when a library serves it. `before` = the project's own
functions that run before the handler on this route, in order (middleware), as graph node IDs.
`global` = functions that run for requests without being in one route's `before`, such as an error handler.
`unresolved`: `[{ file, line, code, why }]`. This is the one place Doppelgänger takes routes from.

## interactions

`interactions`: each `{ key, file, line, component, element, name, nameFrom, event, data, handler, calls, unresolved }`.
`key` = `<file>#<Component>/<Element>[<name>]/<event>`; `nameFrom` is `label`, `text`, `handler` or `position`; `data` is
the expressions left out of the name; `handler` is the named function it runs, or `null`; `calls` are the requests it
leads to, written as the client writes them (`DELETE /todos/:id`); Doppelgänger matches each to a route, whatever its
data segments are called. `unresolved` is `[{ file, line, code, why }]`.

`component` and `element` are what React sees: the component whose code wrote the element, and the element's own
name. For one of the project's own buttons used as `<AppButton onPress={pay} />` in `Checkout`, that is
`component: "Checkout"`, `element: "AppButton"`, `event: "onPress"`. Inspect matches a click to an interaction by these.

## screens

`screens`: `{ screens, unlisted, problems }`. `screens` = `[{ name, title, file | null, component | null }]` (`title` is always a string: see `screens.md` for when the app gives none); `unlisted` =
`[{ name, title, file, component }]` (a screen file nothing registers); `problems` = strings, for what could not be read.

## table-use

`tables`: node ID to a sorted list of the tables or collections its code touches. Leave out nodes that touch none.
`writes` (optional): node ID to the tables it changes (adds, updates or removes rows, or changes the table itself),
sorted. Each must be in `tables` for the same node. Leave `writes` out only if you can't tell reading from changing.
`operations` (optional): node ID to `{ table: [...] }`, what the function does to each table's rows: `select`, `insert`,
`update` or `delete`. Each table must be in `tables` for the same node. Give it only for a project whose functions run
their queries themselves, with no functions of its own for the database (no store, no repository, no model methods):
Doppelgänger then draws one node per table and operation, `database#round_items.update`, called by every function that
does it. A project that has such functions leaves it out: they are the nodes already.
`unresolved`: `[{ file, line, code, why }]`, for database code with a part only known at run time, where a table could be missing.

## database-schema

`tables`: `[{ name, columns: [{ name, type, nullable?, key?, references? }], unique?, uniqueWhere? }]` where `key` is
`primary` or `unique` and `references` is `table.column`. `unique` = groups of columns that must be unique together
(`[["account_id", "number"]]`); `uniqueWhere` = `[{ columns, where? }]`, columns that must be unique only among some rows.
`enforcedBy`: `database`, or `application` where the schema lives in the app's models.

## database-rows

Asked with `--table <name> --limit <n> --offset <n>`: prints `columns` (names), `rows` (lists of plain values), `total`.
An adapter may also answer `--tables <a,b,c> --limit <n>`, the first page of several tables in one run, with
`tables`: `[{ name, columns, rows, total }]`, or `{ name, why }` for one it could not read. Doppelgänger asks that way first.

## tests

`tests`: `{ tests, unnumbered, duplicates, unstructured }`. Each of `tests` is `{ id, name, package, file, line, kind, spec,
problems }`: `id` is `T` and three digits, `kind` is `integration`, `unit` or `unstructured`, `spec` is the header of data or
`null`, `problems` is a list of strings. `unnumbered` = `[{ file, line, name }]`; `duplicates` and `unstructured` = lists of
numbers. `searched`: what you looked at; **required when the project has no tests** (an empty answer must say what was searched).

## test-results

Asked with `--all` or `--tests T001,T002`. Prints `results`: each `{ id (T001 or null), name, file, status (passed, failed or
skipped), durationMs, message?, ran, ranNote?, testsApp, replaced?, steps?, value? }`. `ran` is `[{ file, line, name, count }]`
(the app's functions it ran) or `"unavailable"`; `testsApp` is true, false (it ran none of the app's functions) or `null`.
`replaced` is the app files its `jest.mock` / `vi.mock` calls name. `steps` (for tests that send requests) is
`[{ status, body, ran? }]`: what each request got back and the functions that ran during it; `value` is what a test that calls one
function got back. `ranNote` says why `ran` is unavailable, or that it may be incomplete.

## The kit's readers

`kit.extractor.graph`, `.routes`, `.tableUse`, `.interactions`, `.screens`, `.tests` and `.testResults` take one
object saying where the project keeps things. Every part is optional and has the to-do app's place as its default:
`packages` (server folders, each with a `tsconfig.json`; default `["server"]`), `testPackages` (default
`["server", "shared"]`), `testFiles` (globs in each test package; default `test/**` files ending `.test.ts`),
`client` (the phone app, default `"mobile"`), `navigator` (default `"mobile/src/navigation/RootNavigator.tsx"`),
`screensDir` (default `"mobile/src/screens"`), and `wrappers`, the project's functions that wrap a handler and hand
it back (`["asyncHandler"]`), so a handler written inside one is read as the handler.

`kit.extractor.tableUse` also takes `operations: true`, to print `operations` (see table-use above).

`kit.extractor.interactions` also takes: `sources` (globs of the client's files, relative to the client folder),
`naming` (more attributes that name an element, such as `["label"]`), `components: "usage"` (one of the project's
own components given a handler is the interaction at the place it is used, for a project with shared buttons), and
`request`, a function that says whether a call in the client's code is a request to the server:
`request(call)` gets a ts-morph call and returns `{ method, path }` (`path` is the code that gives the path) or `null`.

What the server readers follow: Express `Router()` and `express()` variables, `use` and the route methods, routers made
in a function and mounted with `app.use('/x', makeRouter())`, middleware made by a function, calls resolved by type,
calls into another package of the project, and a function handed to a list method (`rows.map(view)`). They read
TypeScript. Routes registered on a parameter, and calls to a function received as a parameter, are `unresolved`.

`kit.runTests({ runner, cwd | cwds, record?, timeoutMs? })`: `runner` is `"jest"` or `"vitest"`; `cwd` is the folder
the tests run in (or `cwds`, a list). `record` says when to record which functions each test ran: `"always"` (the
default), `"never"`, or a number, to record only when that many tests or fewer are asked for at once. Recording makes
a test many times slower.

`kit.sqliteSchema({ migrations | files })`: a folder (or folders) of `.sql` migrations, applied in file-name order,
or the `.sql` files themselves in the order given. `kit.sqliteRows({ file | dir })`: the database file, or a folder
to take the most recently changed `.sqlite` or `.db` from.
