# Database schema: tables and columns

**Output** (`database-schema@1`): `tables`, each with `columns` (`name`, `type`, `nullable?`, `key?`, `references?`),
and `enforcedBy`: `database`, or `application` where the schema lives in the app's models (MongoDB).

**May:** read where the project defines its tables: migrations, models, SQL files, templates. **May not:** connect
to a live database, or fill a gap from what the code queries.

**For SQLite with `.sql` migrations, call the shared helper from your own adapter:**
`await adapt((context, { helpers }) => helpers.databaseSchemaSqlite(context))`, with `"settings": { "migrations": "path/to/migrations" }`
in its `adapters.json` entry (a list of folders is allowed). It applies them in file-name order and reads the result. It is
`unavailable` if a migration is code, doesn't apply, or reaches for files: say that, don't work around it, unless you can read the
SQL out of the code exactly. If the tables are made in code, `"settings": { "dir": "server" }` (or `file`) reads the schema of the
database file the app makes: that is exact once the file exists, and `unavailable` before. For rows, the same way with
`helpers.databaseRowsSqlite` and `{ "file": "path/to/app.sqlite" }` or `{ "dir": "path/to/folder" }`.

**Mongoose (MongoDB):** the schema lives in the app's models, so `enforcedBy` is `application`. Each model is a
collection, named as Mongoose names it (`Trip` is `trips`, `Activity` is `activities`: use Mongoose's own pluralizer from
the installed project, not your own rule: `new mongoose.Mongoose().model(name, new mongoose.Schema({})).collection.name`
from the project's `node_modules`. Use a fresh `Mongoose` instance; the shared one throws `OverwriteModelError` when a
model is registered twice). Include every field a document holds: `_id` (`ObjectId`, `primary`), `createdAt` and `updatedAt`
(`Date`) when `timestamps` is set, and `__v` (`Number`) unless `versionKey: false`. Per field: `type` is the schema type as
written (`String`, `Number`, `Date`, `ObjectId`, `[String]`); `nullable` is `false` when `required` is set; `key` is
`unique` when `unique: true`; `references` is the collection a field's `ref` names (as `collection._id`). Read the models
exactly as written. Not part of the contract, so left out: `index`, `default`, `enum`, `min`/`max`.

1. Find where tables are defined. If nothing in the project defines them (lab1 makes them in the Supabase
   dashboard), the adapter is **`unavailable`**, with that reason. Doppelgänger then shows the table names from Table use.
2. Read every column's type as written; don't translate between systems.
3. Check against the definitions: table and column counts, names, types, required and index flags.
