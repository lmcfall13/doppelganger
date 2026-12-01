# Graph: the server's functions and who calls whom

**Output** (`graph@2`): `graph` with `nodes` (ID `file#qualifiedName`), `calls`, `unresolved` and `startup`, and
optionally `fingerprints`. It says nothing about routes: no `entry`, no handler or middleware role, no `next`.
Those come from the Routes adapter, and Doppelgänger puts the two together.

**May:** read the code any way it takes (`kit.tsMorph` is there). **May not:** add an edge you didn't see. A call
you can't follow (a function received as a parameter, a method on a value typed `any`, a computed name) goes in
`unresolved` with the line and why.

1. For an Express server in TypeScript, start from `kit.extractor.graph({ packages: […], wrappers: […] })`. List every
   package of the project the server's code calls into (`['server', 'shared']`), or calls into the others come back
   unresolved. Name the project's handler wrappers (`asyncHandler`, `route`) in `wrappers`: don't unwrap them in the app.
2. Compare its node count with your own count of the functions written in those folders. Test files beside the
   code (`*.test.ts`) are left out.
3. Read the `unresolved` list. Each entry should be something that truly can't be followed. A call to a function
   written in the project that shows up there is a miss: find out why.
4. The project must be installed, or nearly every call is "no known signature". If the install hasn't run, say
   so with `unavailable`; don't print a graph full of unresolved calls.
5. A node is a function that is written in the project. A library's function is not a node.
6. For a server written another way (not Express, not TypeScript), write the reading yourself with `kit.tsMorph`,
   to the same output.
