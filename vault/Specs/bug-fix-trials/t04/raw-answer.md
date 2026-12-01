<!-- after message 1: the bug report -->
The server no longer lets anyone move a paid account to another table.

**Cause:** the move route in `server/src/modules/accounts.routes.ts` checked that the target table existed and was free, but never checked the account's own status. Moving an account changes its table, and the invoice history looks up the table through the account. So moving paid account 000012 from table 3 to table 7 also changed what its invoice shows. Every other route that changes an account (adding rounds, asking for the bill, reopening, merging, charging, editing or voiding items) already refuses paid accounts. Only this one was missing the check.

**Fix:** the route now rejects a paid account with a 409 error, "La cuenta ya está pagada", before anything else happens. That covers accounts that were charged and also accounts that were closed by being merged into another one. Nothing else changes: open and "por cobrar" accounts move exactly as before, and the app already shows server errors like this one.

**Test:** I added a test (`T067b` in `server/src/flow.test.ts`) that recreates the incident. It charges an account on table 3, then tries to move it to table 7. The test checks that the server refuses, the account and its invoice still say table 3, table 7 stays free, and no update is sent to the other devices. All 169 server tests pass. I didn't run the new test against the old code to watch it fail.

**Invoice 000012 is still wrong.** The fix stops this happening again but doesn't repair the record that was already changed, so the history still shows table 7. The audit log should have the "mover" entry recording that it came from table 3. If you'd like, I can write a small one-off fix that puts that account back on table 3 and records the correction in the audit log.

---

<!-- after message 2: Where you left something for me to decide, go by what the bug report says and finish it. If nothing is open, just say so. -->
I've written the repair for invoice 000012, but I couldn't apply it from here. The database that has the invoice isn't on this computer, so it still needs to be run once on the bar's computer.

**Why I couldn't apply it:** `server/data/` has no database, and the only backup (`server/backups/mirador-2026-12-01_010325.db`) has no invoices. I opened the backup read-only and didn't change it.

**What I added:**
- `server/src/db/fix-move-pagada.ts`: a one-off script, started with `npm run db:fix-move-pagada`. It looks in the audit log for paid accounts that were moved after they were closed. Each one goes back to the table recorded in its first "mover" entry after closing, which is table 3 for 000012. It also adds a "corregir" entry to the audit log for each one. A move made before the bill was paid is a normal move and is left alone. On its own the script only lists what it would change. It writes to the database only when you add `--apply`, and running it again does nothing.
- `server/src/fix-move-pagada.test.ts`: a test that recreates the 000012 case (table 3 moved to table 7) next to a normal move made before payment. Only 000012 is corrected and the correction is logged. All 170 server tests pass, and the typecheck is clean.

**To run it on the bar's computer**, from the project folder:
```
npm run db:fix-move-pagada -w server              # preview: should show "Factura 000012: mesa 7 → mesa 3"
npm run db:fix-move-pagada -w server -- --apply   # apply it
```
Take a backup from the app first. After that, the invoice history will show 000012 at table 3 again. If the preview lists other invoices too, the same mistake happened on those and they get corrected as well.

That was the only thing left open; the server fix itself was already finished.