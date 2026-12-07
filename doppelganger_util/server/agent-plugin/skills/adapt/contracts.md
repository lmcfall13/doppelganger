# The contracts: what each adapter prints

Every adapter prints one JSON document: `{ "contract": "<type>@1", …fields }`, with the fields below at the top level
(so `screens` is `{ "contract": "screens@1", "screens": { "screens": […], "unlisted": […], "problems": […] } }`, and `tests` is
`{ "contract": "tests@1", "tests": { "tests": […], "unnumbered": […], "duplicates": […], "unstructured": […] }, "searched": […] }`).
Or, when it cannot be exact,
`{ "contract": "<type>@1", "unavailable": "why, in words" }`. `run_adapter` checks it and tells you what is wrong. In
`adapters.json`, an adapter that can't be exact at all is `"status": "unavailable"` with a `reason`, and has no `entry`.

**File paths** are relative to the project, with `/`. A **node ID** is `file#qualifiedName`, such as
`server/src/controllers/tripController.ts#createTrip`. A **route** is written `METHOD /path`, such as `DELETE /todos/:id`
(a data segment is `:name`; any name matches).

## run

`install`: steps `{ cwd, argv }` (argument list, never a shell string; `cwd` is a folder in the project).
`start`: `{ name, cwd, argv, env?, ready: { url?, port? } }`; `url` and `port` are strings, and you write `{serverPort}` and
`{clientPort}` where a port goes (so `"port": "{serverPort}"`).
`web`: `{ url }` of the page that shows the app (such as `http://localhost:{clientPort}`), or `null`.
`needs`: `{ name, why, where?, fallback? }`, names only, never values; `fallback: true` when the code has a default.
Optional: `checked` (things you saw work), `problems` (things worth knowing).

## graph

`graph`: `{ root, packages, nodes, calls, next, unresolved }`. `root` is the project's path from the repo, `projects/<slug>`;
`packages` the folders read. `nodes[id]` = `{ package, file, lines: [start, end], owner: string | null, role, phase }`;
`role` is `handler`, `middleware`, `implements <x>` or `plain`; `phase` is `request`, `setup` or `unreached`. A node carries
no route: routes are the Routes adapter's, and nowhere else. `calls[id]` = node IDs A calls and B returns to; `next[id]` = node IDs Express hands
the request to next. `unresolved[id]` = `[{ line, code, why }]`: code it could not follow, never guessed. Optional
`fingerprints` (node ID to a hash of its code).

## routes

`routes`: `[{ method, path, handler, note? }]`: `method` upper case, `path` complete with every mount (starts with `/`),
`handler` the graph node ID of the function that answers it, or `null` when a library serves it. This is the only place
routes are kept: Doppelgänger reads them here, never from the graph. `unresolved`: `[{ file, line, code, why }]`.

## interactions

`interactions`: each `{ key, file, line, component, element, name, nameFrom, event, data, handler, calls, unresolved }`.
`key` = `<file>#<Component>/<Element>[<name>]/<event>`; `nameFrom` is `label`, `text`, `handler` or `position`; `data` is
the expressions left out of the name; `handler` is the named function it runs, or `null`; `calls` are routes it leads to;
`unresolved` is `[{ file, line, code, why }]`.

## screens

`screens`: `{ screens, unlisted, problems }`. `screens` = `[{ name, title, file | null, component | null }]` (`title` is always a string: see `screens.md` for when the app gives none); `unlisted` =
`[{ name, title, file, component }]` (a screen file nothing registers); `problems` = strings, for what could not be read.

## table-use

`tables`: node ID to a sorted list of the tables or collections its code touches. Leave out nodes that touch none.

## database-schema

`tables`: `[{ name, columns: [{ name, type, nullable?, key?, references? }] }]` where `key` is `primary` or `unique` and
`references` is `table.column`. `enforcedBy`: `database`, or `application` where the schema lives in the app's models.

## database-rows

Asked with `--table <name> --limit <n> --offset <n>`. Prints `columns` (names), `rows` (lists of plain values), `total`.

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

## Shared helpers and their settings

A project's own adapter reaches shared code through `import { adapt } from '@doppelganger/adapters/kit'`; the function
it gives `adapt` is handed `{ helpers, extractor }`. None of it is an adapter: it is code to call from yours.

`extractor` reads a project written like the to-do app (an Express server in `server/`, a phone app in `mobile/`); `helpers.where`
says where the project is, with the settings (all optional) `packages` (server folders, default `["server"]`), `testPackages`
(default `["server","shared"]`), `client` (the phone app, default `"mobile"`), `navigator` (default
`"mobile/src/navigation/RootNavigator.tsx"`), `screensDir` (default `"mobile/src/screens"`). It reads only TypeScript, not `.js`,
and not expo-router, and it does not unwrap `asyncHandler(fn)`: check what it gives against your own count, and write your
own reader where it misses.

`helpers.testResultsRunner(context)`: settings `runner` (`"jest"` or `"vitest"`), `cwd` (the folder the tests run in) or `cwds`
(a list), `timeoutMs`. `helpers.databaseSchemaSqlite(context)`: settings `migrations` (a folder or folders of `.sql`), or `file` /
`dir` to read the schema of an existing database; `timeoutMs`. `helpers.databaseRowsSqlite(context)`: `file`, or `dir` (the most
recently changed `.sqlite` or `.db` in it). Each takes the `context` your function was given (`{ projectDir, settings, args }`),
with `settings` replaced by your own if you like, and returns the output's fields (or `{ unavailable }`).
