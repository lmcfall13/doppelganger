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

**Mongoose (MongoDB):** the schema lives in the app's models, so `enforcedBy` is `application`. Each model is a
collection, named as Mongoose names it (`Trip` is `trips`, `Activity` is `activities`: use Mongoose's own pluralizer from
the installed project, `require('mongoose').pluralize()`, not your own rule). Per field: `type` is the schema type as
written (`String`, `Number`, `Date`, `ObjectId`, `[String]`); `nullable` is `false` when `required` is set; `key` is
`unique` when `unique: true` (and `primary` for `_id`, which every document has); `references` is the collection a field's
`ref` names. Read the models exactly as written; `default`, `enum` and `min`/`max` are not part of the contract.

1. Find where tables are defined. If nothing in the project defines them (lab1 makes them in the Supabase
   dashboard), the adapter is **`unavailable`**, with that reason. Doppelgänger then shows the table names from Table use.
2. Read every column's type as written; don't translate between systems.
3. Check against the definitions: table and column counts, names, types, required and index flags.
