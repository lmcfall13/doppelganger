# Doppelgänger Build agent (Workstation)


## User

There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: last Friday a table asked for 20 bottles of water and then cancelled them before they were served, so the waiter removed that item. The table paid for the 4 bottles it did get. Since then "Qué surtir" says water sold 24 this week and asks to buy more, although only 4 were sold.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.


## Agent

> **Skill** 

> **list_features** 

> **table_use** 

> **table_use** 

> **Grep** surtir

> **Read** server/src/modules/inventory.routes.ts

> **Read** server/src/modules/rounds.routes.ts

> **Read** server/src/services/views.ts

> **Grep** server/src

All the other readers (subtotal, table map, reports, invoice void) already skip voided items. Only the suggestions query is missing the filter. Next I'll look at the existing tests so I can add one.

> **Read** server/src/inventory.test.ts

> **Grep** server/src

> **Read** server/src/inventory.test.ts

> **Grep** server/src

> **Grep** server/src

Now the fix, matching how `loadSummary` and `subtotalOf` already filter:

> **Edit** server/src/modules/inventory.routes.ts

> **Edit** server/src/inventory.test.ts

> **Edit** server/src/inventory.test.ts

> **Grep** server/src

> **run_tests** T117, T083, T084, T085

> **Edit** server/src/inventory.test.ts

> **run_tests** T117, T083, T084, T085, T102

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


## User

If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so.


## Agent

Yes, the two remove-item checks I offered are still open. I'll add both, using the same 409 error the invoice void already uses.

> **Edit** server/src/modules/rounds.routes.ts

> **Edit** server/src/modules/rounds.routes.ts

Now two tests, T118 and T119, next to T117:

> **Edit** server/src/inventory.test.ts

> **list_tests** 

Numbers T117 to T132 are already used by the shared billing tests, so my T117 was a duplicate. I'll renumber my three tests to T133, T134 and T135.

> **Edit** server/src/inventory.test.ts

> **Edit** server/src/inventory.test.ts

> **Edit** server/src/inventory.test.ts

Now the new tests, together with the existing tests for removing and editing items:

> **run_tests** T133, T134, T135, T055, T056, T057, T058, T070, T071, T072, T082, T083, T084, T085, T074

> **run_tests** T055, T056, T057, T058, T070, T071, T072, T074, T082, T083, T084, T085

The test list hadn't picked up the new numbers yet. I'll refresh it and run them again.

> **run_adapter** 

> **run_tests** T133, T134, T135, T117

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
