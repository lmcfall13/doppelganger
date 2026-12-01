<!-- after message 1: the bug report -->
I found and fixed the bug. "Qué surtir" now counts only what was actually sold, so the water shows 4, not 24. All 169 server tests and the typecheck pass.

**Cause:** "Qué surtir" works out "sold in 7 days" in its own SQL query, in `server/src/modules/inventory.routes.ts`. That query skipped cancelled invoices but not removed items. The comment above it even says removed items should be excluded, but the code didn't do it. So the 20 waters the waiter removed were still counted because the table's bill was later paid: 20 + 4 = 24. The sales report (`loadSummary` in `server/src/services/views.ts`) already excluded removed items. The two screens each defined "sold" separately, and the copy in "Qué surtir" was incomplete.

**Fix:**
- **One shared definition:** I added `SOLD_ITEMS` to `server/src/services/views.ts`. It means items not removed, on bills whose invoice isn't cancelled. Both the sales report and "Qué surtir" now build on it, adding only their own date range. A future change to what counts as sold will apply to both, so they can't drift apart again.
- **No other behaviour changes:** The sales report gives the same results as before. "Qué surtir" changes only by leaving out removed items. Bills merged into another table are still counted once.
- **Regression test:** I added a test to `server/src/inventory.test.ts` that replays Friday: order 20 waters, remove them, order 4, pay. It checks that "Qué surtir" no longer suggests buying water and that the sales report shows 4 sold. I put the old query back for a moment to confirm the test fails with the bug, then restored the fix.

This needed no change to the app or the shared code, and no data cleanup. The removed items were already recorded as removed in the database. Once the server runs the new code, the water's figure corrects itself.

---

<!-- after message 2: Yes to everything you offered or left for me to decide about the code in this project: go ahead and do it. Leave data, and anything outside this folder, alone. If nothing is open, just say so. -->
Nothing is left open. I didn't offer any follow-up work or leave any code decisions for you. The fix, the shared definition of "sold" and the regression test are all done, and the tests pass.

One thing outside the project: while checking that the new test catches the bug, I saved a temporary copy of `views.ts` to `/tmp/views.bak`. Since you asked me to leave anything outside this folder alone, I haven't deleted it, but you can remove it safely.