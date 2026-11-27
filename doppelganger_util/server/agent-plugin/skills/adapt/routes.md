# Routes: what the server answers

**Output** (`routes@1`): `routes`, each `{ method, path, handler, note? }`, and `unresolved`. `path` is complete,
with every mount (`/api/trips/:id`); `handler` is a node ID from the Graph adapter, or `null` when a library serves
it (Swagger's `/api-docs`).

**May:** read registrations in any style. **May not:** make a path from a variable you couldn't read: that is an
`unresolved` entry.

1. Follow `app.use('/prefix', router)` mounts to the full path, including a router mounted in a router.
2. Count registrations straight from the code (`get`, `post`, `put`, `patch`, `delete`, and `all` as a note) and
   compare. A route registered twice appears twice.
3. Parameter names are the project's own (`:id`, `:tripId`): keep them as written. Doppelgänger matches calls to
   routes with parameter names ignored.
