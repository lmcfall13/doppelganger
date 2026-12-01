# Database rows: a page of a table's rows

**Output** (`database-rows@1`): for `--table <name> --limit <n> --offset <n>`: `columns`, `rows` (plain values) and
`total`. An adapter may also answer `--tables <a,b,c> --limit <n>` with `tables`, the first page of each in one run,
so the Database tab is filled by one run instead of one per table.

**May:** read, using the keys it names. **May not:** write, or put a key or a connection string in its output or
its logs.

1. Find how the project connects (a file, Postgres, Supabase, MongoDB) and use the same driver, with a read-only
   call (`SELECT`, `find`).
2. **A SQLite file:** `kit.sqliteRows({ file: 'server/data/app.db' })`, or `{ dir: 'server' }` for the most recently
   changed `.sqlite` or `.db` in a folder. It answers both ways of asking, read-only.
3. **A database on a server:** the adapter needs its address or key. List the names in the adapter's entry in
   `adapters.json`, `"needs": ["DATABASE_URL"]`. Doppelgänger gives the adapter the values the person supplied for
   those names, in its environment, and no others. The same names go in the Run adapter's `needs`, so the person is
   asked for them once.
4. Quote the table name properly: it arrives as an argument, so check it against the names in the database first.
5. Without the keys, print `unavailable` and name the variables it needs. Never run it without them to see what happens.
