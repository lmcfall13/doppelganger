# The planted bugs

One folder per bug, for Mirador at commit `b846199` of its repository, with its tests numbered T001 to T132.

- `bug.json`: the changes that plant the bug (`plant`: file, old text, new text), what the complete fix is (`truth`), and where the hidden test goes (`hidden`).
- `report-rule-stated.md` and `report-symptom-only.md`: the two bug reports. The final sweep used the symptom-only one.
- `zz_hidden_<bug>.test.ts`: the hidden test. It is copied into `server/src/` for scoring and taken out again.

b06 and b12 were dropped before use (the app's own tests, or the database, already caught one of their places), and b07, b11 and b15 were never part of the sweep: b07 was tried once with the rule stated (t08, a draw).
