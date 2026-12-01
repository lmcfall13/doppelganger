# Graph: the server's functions and who calls whom

**Output** (`graph@1`): `graph` in the shape of `Graph` in `doppelganger_util/extractor/src/schema.ts`
(nodes `file#qualifiedName`, `calls`, `next`, `unresolved`), and optionally `fingerprints`. One graph per part of
the project that has a server.

**May:** read the code any way it takes (ts-morph is there). **May not:** add an edge you didn't see. A call you
can't follow (a method on a value typed `any`, a computed name) goes in `unresolved` with the line and why.

1. If the server is written like the to-do app's (plain Express, `router.get('/', handler)`), your adapter may call
   `extractor.extractWithFingerprints` (see `contracts.md`); otherwise read it with ts-morph yourself. Either way, compare its node
   count with your own count of declared functions in the server's source (Grep). Tests living inside `src` must be excluded.
2. Wrappers: a handler wrapped in `asyncHandler(fn)` (or similar) is read through, the handler being `fn`. Teach
   the adapter the project's wrappers; don't unwrap them in the app.
3. The project must be installed, or nearly every call is "no known signature". If the install hasn't run, say
   so with `unavailable`, don't output a graph full of unresolved calls.
4. A node is a function that is written in the project. A library's function is not a node.
