<!-- after message 1: the bug report -->
I fixed it. All 169 server tests pass, including a new one for this case, and the typecheck is clean.

**Cause:** When the cashier charges an account, the server marks it `pagada` but leaves its rounds in whatever state they were in. The bar queue (`barQueue` in `server/src/services/views.ts`) picked rounds by round status only and never checked whether the account was still open. The status endpoint also refuses to move rounds on a paid account (`rounds.routes.ts:59`), so the bar had no way to clear table 5's second round. It stayed in "tomado" for good.

**Fix:** The bar queue now leaves out rounds whose account is `pagada` (`server/src/services/views.ts:57`). A paid account never reopens, and voiding the invoice keeps it `pagada`, so nothing from a paid account should ever reach the bar. Because the check is in the query itself:
- It also catches rounds stuck in "listo" (waiting for a waiter to deliver to a table that already left) and accounts closed by merging.
- Tickets that are already stuck, like table 5's, disappear on the next refresh. No data cleanup is needed.
- The bar screen updates on its own after a charge. The charge already sends the event that makes the app reload the queue, and the queue now comes back without those rounds.

Nothing else changes. Charging, voids and the status rules work the same, and rounds for open accounts and accounts waiting to pay still show as before.

**Test:** `T054b` in `server/src/flow.test.ts`. One table has a "listo" round and a "tomado" round, another table has a pending round, and the first table pays. Both of the paid table's rounds leave the queue and the other table's round stays.

One thing I left alone: the unmade drink stays on the bill and its stock stays deducted, because the customer paid for it. If you'd rather return it to stock, the existing void flow can do that. I can make it automatic if you want, but that would change how billing works.

---

<!-- after message 2: Yes to everything you offered or left for me to decide about the code in this project: go ahead and do it. Leave data, and anything outside this folder, alone. If nothing is open, just say so. -->
Done. When a table is charged, drinks the bar never started now go back to stock. All 171 server tests pass, and the server and app both typecheck and lint cleanly. I didn't touch the database, the backups or anything outside the project folder.

**How it works now**
- **Charging** (`server/src/modules/accounts.routes.ts`): items in rounds still "tomado" go back to stock. Each one is logged as an `ajuste` with the reason "Cobrada sin preparar", linked to its round, and noted in the audit log. The bill stays the same, since the customer paid for it. Rounds already in "preparación" or "lista" stay deducted, because the drink may already exist; item voids already work that way.
- **Voiding an invoice** (`invoices.routes.ts`): it skips items that went back to stock at charge time, so nothing is returned twice.
- **Restock suggestions** (`inventory.routes.ts`): the "sold in 7 days" figure leaves out those items too. They were paid for but never used, so counting them would make you reorder too much.
- **App** (`app/src/hooks/use-realtime.ts`): when a table is freed, product lists reload so the returned stock shows right away instead of after the next routine refresh.

**Tests**
- New: `T054c` covers charging and then voiding the invoice, and `T085b` covers the suggestions.
- Changed: the setup for some older tests (`T073`/`T074` and the `sell` helper in `inventory.test.ts`) now delivers the round before charging. Those tests charged rounds the bar had never started, which now puts that stock back, so I made them look like a real served sale. What they check is unchanged.

**Limits**
- Tables that paid before this change, like table 5's round, keep their stock deducted, because I left the data alone. If you want it back, the owner can do a manual stock adjustment.
- The profit estimate still counts the cost of drinks that were paid for but never made, since I didn't change any reports.