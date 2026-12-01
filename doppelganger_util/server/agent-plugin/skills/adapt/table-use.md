# Table use: which tables each function touches

**Output** (`table-use@1`): `tables`, node ID to the tables or collections it touches, sorted. Functions that touch
none are left out. `unresolved` lists database code with a part only known at run time, where a table could be missing.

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
4. Check: every table named is in the Database schema adapter's output; and for a handful of functions, read
   their source and compare. Read each `unresolved` entry and say, in the adapter's comment, whether it can hide a table.
