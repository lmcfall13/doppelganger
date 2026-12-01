# Table use: which tables each function touches

**Output** (`table-use@1`): `tables`, node ID to the tables or collections it touches, sorted. Functions that touch
none are left out. `writes`, node ID to the ones among them that it changes: rows added, updated or removed, or the
table itself changed. `unresolved` lists database code with a part only known at run time, where a table could be missing.

Doppelgänger's agent asks "which functions change this table, and which routes reach them" and "which routes change
some data without also changing that table". Both answers come from `writes`, so a missing one hides a function
from the agent when it checks a rule everywhere.

**May:** read SQL in strings, tagged templates (`` sql`…` ``), query builders and ORM calls. **May not:** name a
table you only inferred.

1. Find how this project talks to its database and read each call down to its table.
2. For SQL written in the code (`db.prepare('…')`), `kit.extractor.tableUse({ packages, wrappers })` reads it. It
   credits SQL to the function that runs it: a statement kept in a constant (`const SELECT = '…'`) and used as
   `` `${SELECT} WHERE id = ?` `` belongs to the function that uses it. A `${…}` that is only known at run time is
   listed in `unresolved`. It does not take these for tables: the `SET` of `ON CONFLICT … DO UPDATE SET`, a name
   the statement defines with `WITH name AS (…)`, a named parameter (`@from`), text in quotes.
3. For MongoDB the name is the one the model library gives (`Trip` becomes `trips`): take it from the library's own
   pluralizer, not from your own rule.
4. `kit.extractor.tableUse` fills `writes` from the SQL: the target of `INSERT`, `UPDATE`, `DELETE` and `REPLACE`,
   and of `CREATE`/`ALTER TABLE`. A table an `INSERT … SELECT` only reads from is not a change. With a query builder
   or an ORM, a change is a call that creates, updates, upserts or deletes (`insert`, `update`, `save`, `deleteMany`, …).
5. Decide whether the database needs nodes of its own. Look at how a route reaches its SQL. If it calls a function
   of the project's that holds the query (a store, a repository, a model method), those functions are in the graph
   already: leave `operations` out. If the handlers run their queries themselves (`db.prepare('UPDATE …').run()`
   inside the route), nothing in the graph shows the database: pass `operations: true` to `kit.extractor.tableUse`,
   and say why in the adapter's comment. Each function then calls a node per table and operation, shared with
   every other function that does the same, so two routes that update one table meet at one node.
6. Check: every table named is in the Database schema adapter's output; and for a handful of functions, read
   their source and compare. For `writes`, search the code for the words that change data and compare the tables
   file by file. Read each `unresolved` entry and say, in the adapter's comment, whether it can hide a table.
