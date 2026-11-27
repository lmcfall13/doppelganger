# Database schema: tables and columns

**Output** (`database-schema@1`): `tables`, each with `columns` (`name`, `type`, `nullable?`, `key?`, `references?`),
and `enforcedBy`: `database`, or `application` where the schema lives in the app's models (MongoDB).

**May:** read where the project defines its tables: migrations, models, SQL files, templates. **May not:** connect
to a live database, or fill a gap from what the code queries.

**For SQLite with `.sql` migrations, use the stock adapter:** `"entry": "stock:database-schema-sqlite"` with
`"settings": { "migrations": "path/to/migrations" }` (a list of folders is allowed). It applies them in file-name order and
reads the result. It is `unavailable` if a migration is code, doesn't apply, or reaches for files: say that, don't work
around it, unless you can read the SQL out of the code exactly. For rows: `stock:database-rows-sqlite` with
`{ "file": "path/to/app.sqlite" }` or `{ "dir": "path/to/folder" }`.

1. Find where tables are defined. If nothing in the project defines them (lab1 makes them in the Supabase
   dashboard), the adapter is **`unavailable`**, with that reason. Doppelgänger then shows the table names from Table use.
2. Read every column's type as written; don't translate between systems.
3. Check against the definitions: table and column counts, names, types, required and index flags.
