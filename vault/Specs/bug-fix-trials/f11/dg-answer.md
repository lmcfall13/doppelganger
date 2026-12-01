<!-- agent turn 1 -->
All the other readers (subtotal, table map, reports, invoice void) already skip voided items. Only the suggestions query is missing the filter. Next I'll look at the existing tests so I can add one.
Now the fix, matching how `loadSummary` and `subtotalOf` already filter:
I found and fixed the bug: "Qué surtir" was counting items the waiter had removed as if they had been sold.

**Cause.** When the waiter removes an item, the server keeps it marked as cancelled ("anulado") instead of deleting it. The "Qué surtir" query (`GET /inventory/suggestions` in `server/src/modules/inventory.routes.ts`) only excluded voided invoices, not cancelled items. So once the table paid, the 20 cancelled waters counted as sold together with the 4 they got: 24. The code's own comment says it should count only items that weren't cancelled.

**The rule:** an item removed from an account never counts as sold or charged, anywhere. I checked every place that reads order items:

| Where | Already skips cancelled items? |
|---|---|
| Account subtotal (`subtotalOf`) | yes |
| Table map total (`GET /tables`) | yes |
| Reports: cost of sales and top products (`loadSummary`) | yes |
| Stock returned when an invoice is voided (`POST /invoices/:id/void`) | yes |
| Account and invoice details, bar queue (`itemsOfRounds`) | shows them, marked as cancelled, which is correct |
| Pending accounts list (`GET /accounts`) | counts them on purpose, to show how many were removed |
| **"Qué surtir" (`/inventory/suggestions`)** | **no, so this was the bug** |

**Fix:** one condition added to that query (`i.voided_at IS NULL`), written the same way as the reports query. Nothing else behaves differently.

**Test:** I added T117 in `server/src/inventory.test.ts`, which replays your case. It orders 4 waters and then 20, removes the 20, charges the table, and checks that water isn't suggested. Stock is back at 20 with 4 sold, so there's nothing to buy. Without the fix it would show 24 sold and suggest buying 4. T117 passes, and so do the existing tests for the suggestions and reports (T083, T084, T085, T102). I didn't run the rest of the test suite.

Your data is fine: the bug only affected this count. The page will show the right numbers now; nothing needs correcting.

**Two other problems I noticed in the remove-item code** (`server/src/modules/rounds.routes.ts`), which I didn't change because you asked me not to change anything else:
- **Removing an item twice:** `POST /rounds/items/:itemId/void` doesn't check whether the item was already removed. Removing it a second time would put its stock back again, so stock would be too high.
- **Editing a removed item:** `PATCH /rounds/items/:itemId` would still let someone change its quantity, which also changes stock.

Each would take a short check, like the one that stops voiding an invoice twice. Want me to add them?

---

<!-- agent turn 2 -->
Yes, the two remove-item checks I offered are still open. I'll add both, using the same 409 error the invoice void already uses.
Now two tests, T118 and T119, next to T117:
Numbers T117 to T132 are already used by the shared billing tests, so my T117 was a duplicate. I'll renumber my three tests to T133, T134 and T135.
Now the new tests, together with the existing tests for removing and editing items:
The test list hadn't picked up the new numbers yet. I'll refresh it and run them again.
I fixed both remove-item problems I offered last time. Nothing else from that offer is still open.

Both changes are in `server/src/modules/rounds.routes.ts`:

- **Removing an item that was already removed** (`POST /rounds/items/:itemId/void`) now stops with "El ítem ya estaba anulado". Before, it returned the stock a second time.
- **Editing a removed item** (`PATCH /rounds/items/:itemId`) now stops with "El ítem está anulado: no se puede editar". Before, it changed the quantity and the stock.

Both use the same kind of 409 error the app already gives when you void an invoice twice. Everything else about removing and editing items works as before.

**Tests:** I added two to `server/src/inventory.test.ts`:
- **T134:** removing an item twice is refused, and stock and stock movements stay the same.
- **T135:** editing a removed item is refused, and stock, movements and quantity stay the same.

I also had to fix something from last time: I'd numbered the "Qué surtir" test T117, but the shared billing tests already used that number. It's now T133.

T133, T134 and T135 pass. So do the existing tests for removing items, editing items, voiding invoices, "Qué surtir" and the shared billing test T117 (T055–T058, T070–T072, T074, T082–T085). I didn't run the rest of the suite. No data or files outside this folder were touched.