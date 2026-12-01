<!-- agent turn 1 -->
Let me read the relevant code directly.
The table map computes its own subtotal in SQL and doesn't skip voided items. `subtotalOf` in views.ts does skip them. Before fixing it, I'll check the other readers of `round_items`.
The map's query is missing the `voided_at IS NULL` filter. The inventory suggestions query has the same gap, even though its comment says "ítems no anulados". Let me look at the tests.
Now the tests: one per place I fixed. The first replays the report on table 4; the second covers the inventory suggestions.
Let me run the rest of the suite to make sure nothing else moved.
I fixed it, and found and fixed one more place with the same bug. All 134 tests pass, including two new ones.

**Cause:** the table map adds up each table's total with its own query, and that query forgot to skip removed items. The account screen gets its total from a shared function in `server/src/services/views.ts:29` (`subtotalOf`), which does skip them. That's why table 4 showed $15.000 on the account (3 Club Colombia) but still $17.500 on the map (including the removed $2.500 Tinto).

**The rule:** a removed item never counts as consumed or sold, wherever an account's items are added up.

**Every place that adds up an account's items, checked against that rule:**
- **Already correct:** the account total and everything built on it (account screen, accounts waiting to be paid, asking for the bill, charging), sales reports, and voiding an invoice.
- **Table map (`GET /tables`) — the reported bug.** It now uses the same `subtotalOf` as the account screen instead of its own query, so the map and the account can't disagree again (`server/src/modules/tables.routes.ts`).
- **Restock suggestions (`GET /inventory/suggestions`) — a second bug the report didn't mention.** Its comment says "ítems no anulados" (not voided), but its query counted removed items as sold, so suggested restock amounts could be too high. I added the missing filter (`server/src/modules/inventory.routes.ts:55`).

Nothing else changes: same responses, same screens.

**New tests:**
- **T133** (`server/src/flow.test.ts`) replays your case on table 4 (3 Club Colombia + 1 Tinto, then remove the Tinto). Both the account and the table map now show $15.000.
- **T134** (`server/src/inventory.test.ts`) checks that a removed item doesn't count as sold in the restock suggestions.

---

<!-- agent turn 2 -->
Nothing like that is open. I fixed both places I found in the last change: the table map and the restock suggestions.

I checked every other place that adds up an account's items, and they already leave removed items out. A few places still list removed items, but that's on purpose: the account screen, the invoice and the bar queue show them marked as removed, and the list of accounts waiting to be paid counts them. None of those adds removed items into a total, so I left them alone.