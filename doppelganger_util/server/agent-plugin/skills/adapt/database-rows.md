# Database rows: a page of a table's rows

**Output** (`database-rows@1`): for `--table <name> --limit <n> --offset <n>`: `columns`, `rows` (plain values) and
`total`.

**May:** read, using the keys the person supplied in the environment. **May not:** write, or put a key or a
connection string in its output or its logs.

1. Find how the project connects (a file, Postgres, Supabase, MongoDB) and use the same driver, with a read-only
   call (`SELECT`, `find`).
2. Quote the table name properly: it arrives as an argument, so check it against the names in the database first.
3. Without the keys, output `unavailable` and name the variables it needs. Never run it without them to see what happens.
