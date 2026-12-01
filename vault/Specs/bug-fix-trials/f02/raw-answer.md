<!-- after message 1: the bug report -->
I found the cause and fixed it. The server tests pass (169 of 169, including a new one for this case), and the TypeScript type check passes.

**Cause:** The "move account" route (`server/src/modules/accounts.routes.ts`, `POST /accounts/:id/move`) checked that the target table existed and was free, but never checked whether the account was already paid. The app only hides the "Mover de mesa" button on paid accounts. A screen that hasn't refreshed yet (for example, the account was paid from another device) can still send the request, and the server accepted it. Invoices don't store their own table number: the history looks it up from the account. So moving the paid account also changed the table shown on invoice 000012.

**Fix, in two places:**
1. **Server route:** moving an account whose status is `pagada` is now rejected with a 409 error: *"La cuenta ya está pagada: no se puede mover"*. Accounts closed by merging also have status `pagada`, so they're blocked too.
2. **Database (`server/src/db/schema.sql`):** a new trigger, `paid_account_keeps_table`, refuses any change to the table of a paid account, even if some future code skips the route check. It uses `CREATE TRIGGER IF NOT EXISTS`, so existing databases get it the next time the server starts, without changing any data.

Moving open or awaiting-payment accounts, merging, charging and everything else works as before.

**Test:** `T067b` in `server/src/flow.test.ts` charges an account on table 3 and then tries to move it to table 7. It checks for the 409 error, that no table-update events are sent, that the invoice still shows table 3, that table 7 stays free, and that the database blocks a direct update.

**Invoice 000012 still shows table 7.** The fix prevents new cases but doesn't undo yesterday's. The bad move was saved in `audit_log` (action `mover`, with `from: 3, to: 7`), so it can be reversed by pointing that account back at table 3. The live database isn't in this folder, so I didn't touch it. Back it up first, and run the correction **before** deploying this fix, because the new trigger will also block this update:

```sql
UPDATE accounts SET table_id = (SELECT id FROM tables WHERE number = 3)
WHERE id = (SELECT account_id FROM invoices WHERE number = 12);
```

If the fix is already deployed, I can write a small one-off script that pauses the trigger just for this correction.

---

<!-- after message 2: If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so. -->
Nothing like that is open. I didn't offer to fix this problem anywhere else, and I didn't leave any other place for you to decide on.

My only offer was a one-off script to put invoice 000012 back on table 3. That would change data, and you've asked me to leave data alone, so I haven't written or run it. Nothing else has changed since my last message.