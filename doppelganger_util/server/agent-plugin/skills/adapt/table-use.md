# Table use: which tables each function touches

**Output** (`table-use@1`): `tables`, node ID to the tables or collections it touches, sorted. Functions that touch
none are left out.

**May:** read SQL in strings, tagged templates (`` sql`…` ``), query builders and ORM calls. **May not:** name a
table you only inferred. A call whose table you can't read is left out of `tables` and said in a note on stderr.

1. Find how this project talks to its database and read each call down to its table.
2. Watch for `ON CONFLICT … DO UPDATE SET`: `SET` is not a table (the extractor's reader gets this wrong).
3. For MongoDB the name is the one the model library gives (`Trip` becomes `trips`): take it from the library's own
   pluralizer, not from your own rule.
4. Check: for each function, look at its source with Grep and compare.
