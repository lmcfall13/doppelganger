# Database schema: tables and columns

**Output** (`database-schema@1`): `tables`, each with `columns` (`name`, `type`, `nullable?`, `key?`, `references?`),
and `enforcedBy`: `database`, or `application` where the schema lives in the app's models (MongoDB).

**May:** read where the project defines its tables: migrations, models, SQL files, templates. **May not:** connect
to a live database, or fill a gap from what the code queries.

1. Find where tables are defined. If nothing in the project defines them (lab1 makes them in the Supabase
   dashboard), the adapter is **`unavailable`**, with that reason. Doppelgänger then shows the table names from Table use.
2. Read every column's type as written; don't translate between systems.
3. Check against the definitions: table and column counts, names, types, required and index flags.
