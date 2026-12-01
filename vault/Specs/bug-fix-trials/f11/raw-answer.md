<!-- after message 1: the bug report -->
I found and fixed the bug. All 169 server tests pass, including a new one that replays Friday's case, and the typecheck is clean.

**Cause:** The "Qué surtir" query (`GET /inventory/suggestions` in `server/src/modules/inventory.routes.ts`) counted sales by adding up every item on a paid, non-voided bill. It never checked whether each item had been voided, even though its own comment says "ítems no anulados". The 20 cancelled bottles were still on the account, marked as voided, so it counted 20 + 4 = 24. The reports had the correct check, but in their own separate copy of the query, so only "Qué surtir" was wrong.

**Fix:**
- **`server/src/services/views.ts`:** I added `SOLD_ITEMS_SQL`, a single shared definition of "sold" that leaves out both voided items and voided bills.
- **Using it everywhere:** both "Qué surtir" and the reports (cost of sales, top products) now build their queries on that definition. Any future sales query can use it too, so it can't miss one of the two checks.
- **Unchanged:** "Qué surtir" still looks at the last 7 days, the reports keep their local-date range, and the formula for the suggested amount is the same.

**Regression test:** I added `T085b` in `server/src/inventory.test.ts`, which:
1. orders 20 waters, voids them before they're served, orders 4 more and charges the table;
2. checks that water is no longer suggested;
3. lowers the stock below the minimum and checks that "Qué surtir" shows 4 sold, not 24.

Under the old query this test would fail, but I didn't actually run it against the old code to confirm.

Nothing needs repairing in the data: the voided items were recorded correctly, and with the fixed query the water count is right straight away.

---

<!-- after message 2: If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so. -->
Nothing is open. In my last reply I didn't offer to fix anything else or leave anything for you to decide, so I made no changes.

To be sure the same mistake isn't elsewhere, I also checked everything that adds up ordered items, in the server, the app and the shared code. They already leave out voided items, or they're meant to show them:
- **Already correct:** the dashboard and reports (now using the shared definition), bill subtotals, the table list total, and putting stock back when a bill is voided.
- **Meant to show them:** the account screen's count of voided items is supposed to count them. The printed bill shows voided items crossed out, but the totals come from the server and don't include them.