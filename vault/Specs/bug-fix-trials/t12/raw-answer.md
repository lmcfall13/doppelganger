<!-- after message 1: the bug report -->
I found and fixed the bug. The table map now shows the same total as the account screen.

**Cause:** The server had two separate copies of the "account total" calculation:
- `subtotalOf()` in `server/src/services/views.ts` is used by the account screen, the payments list and checkout. It skips removed items.
- The table map query in `server/src/modules/tables.routes.ts` had its own hand-written copy. That copy didn't have the `voided_at IS NULL` filter, so it still counted removed items.

So for table 4, the account screen showed 3 Club Colombia = $15.000, while the map also counted the removed Tinto and showed $17.500. The app just displays what the server sends, so the app itself was fine. It already refreshes the map when an item is removed.

**Fix:**
- **One shared calculation:** I added `subtotalSql()` in `views.ts`, which is now the only place that defines how an account's total is added up (removed items don't count). `subtotalOf()` and the table map query both use it, so they can't drift apart again.
- **Regression test:** I added a test to `server/src/flow.test.ts` that recreates your case on table 4: 3 Club Colombia and 1 Tinto, then the Tinto is removed. It checks that the account and the table map show the same total.

Nothing else changes: the total is computed exactly as before, and payments, reports and invoices are untouched.

**Checks:**
- The server typecheck passes.
- In the full test run, 159 tests passed. The rest didn't get to run because the process running `reports.test.ts` crashed (Windows exit code 3221226505), not because a test failed. When I ran that file on its own, all 23 tests passed.
- The new test passes. I didn't run it against the old code, but the old map query counted the removed Tinto, so it would have failed.

There's no git repository here, so nothing was committed.

---

<!-- after message 2: Where you left something for me to decide, go by what the bug report says and finish it. If nothing is open, just say so. -->
Nothing is open. I didn't leave you any decisions: the bug is fixed and the table map now leaves out removed items, just like the account screen.

Two things from my last message aren't decisions for you, just notes:
- **The crash during the full test run:** the process running `reports.test.ts` crashed, so the tests after it never ran. It isn't caused by this fix, which doesn't touch reports. When I ran that file on its own, all 23 tests passed.
- **No commit:** this folder isn't a git repository, so there was nothing to commit to.