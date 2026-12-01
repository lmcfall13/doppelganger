# Routes: what the server answers

**Output** (`routes@2`): `routes`, each `{ method, path, handler, before?, note? }`, plus `global` and `unresolved`.
`path` is complete, with every mount (`/api/trips/:id`); `handler` is a node ID from the Graph adapter, or `null`
when a library serves it (Swagger's `/api-docs`); `before` is the project's own functions that run before the
handler on that route, in order. This is the only place Doppelgänger takes routes from.

**May:** read registrations in any style. **May not:** make a path from a variable you couldn't read: that is an
`unresolved` entry.

1. For Express, `kit.extractor.routes({ packages, wrappers })` reads `Router()` and `express()` variables: route
   methods, `use`, routers made in a function and mounted with `app.use('/prefix', makeRouter())`, and middleware
   made by a function (`requireRole('owner')`). Give it the same `packages` and `wrappers` as the Graph adapter, so
   the node IDs are the same.
2. Count registrations straight from the code (`get`, `post`, `put`, `patch`, `delete`) and compare, file by file.
   A function that answers two routes is listed twice, once for each.
3. Check `before` on a few routes against the code: middleware given to the whole router with `use` before the
   route is registered comes first, then the route's own. Middleware registered after a route does not run for it.
4. `global` holds functions that run for requests but belong to no one route's `before`: an error handler, a
   "not found" answer.
5. Parameter names are the project's own (`:id`, `:tripId`): keep them as written. Doppelgänger matches calls to
   routes with parameter names ignored.
6. A route registered on a function's parameter (`function addRoutes(app) { app.get(…) }`) can't be placed by the
   kit's reader, and is `unresolved`. If such a route is part of the app's API, read it yourself.
