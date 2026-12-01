# Database schema: tables and columns

**Output** (`database-schema@1`): `tables`, each with `columns` (`name`, `type`, `nullable?`, `key?`, `references?`)
and, where the schema has them, `unique` (groups of columns unique together) and `uniqueWhere` (unique only among
some rows); and `enforcedBy`: `database`, or `application` where the schema lives in the app's models (MongoDB).

**May:** read where the project defines its tables: migrations, models, SQL files, templates. **May not:** connect
to a live database, or fill a gap from what the code queries.

**SQLite with `.sql` files:** `kit.sqliteSchema({ migrations: 'path/to/migrations' })` (a folder, or a list of
folders) applies them in file-name order to an empty database and reads the result. For a project that keeps its
schema in one file beside its code, name the file: `kit.sqliteSchema({ files: ['server/src/db/schema.sql'] })`.
It is `unavailable` if a migration in the folder is code, doesn't apply, or reaches for files: say that, don't work
around it, unless you can read the SQL out of the code exactly. If the project also changes tables in code
(`ALTER TABLE` when it opens an old database), read that code and say in the adapter's comment whether the `.sql`
already has those columns.

**Mongoose (MongoDB):** the schema lives in the app's models, so `enforcedBy` is `application`. Each model is a
collection, named as Mongoose names it (`Trip` is `trips`, `Activity` is `activities`: use Mongoose's own pluralizer from
the installed project, not your own rule: `new mongoose.Mongoose().model(name, new mongoose.Schema({})).collection.name`
from the project's `node_modules`. Use a fresh `Mongoose` instance; the shared one throws `OverwriteModelError` when a
model is registered twice). Include every field a document holds: `_id` (`ObjectId`, `primary`), `createdAt` and `updatedAt`
(`Date`) when `timestamps` is set, and `__v` (`Number`) unless `versionKey: false`. Per field: `type` is the schema type as
written (`String`, `Number`, `Date`, `ObjectId`, `[String]`); `nullable` is `false` when `required` is set; `key` is
`unique` when `unique: true`; `references` is the collection a field's `ref` names (as `collection._id`). Read the models
exactly as written. Not part of the contract, so left out: `index`, `default`, `enum`, `min`/`max`.

1. Find where tables are defined. If nothing in the project defines them (they are made in a hosted dashboard),
   the adapter is **`unavailable`**, with that reason.
2. Read every column's type as written; don't translate between systems.
3. Check against the definitions: table and column counts, names, types, which columns must be filled, primary
   keys, unique columns and groups, and what each column points to.
