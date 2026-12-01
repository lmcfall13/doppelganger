# Doppelgänger Build agent (Workstation)


## User

There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: on table 4 the waiter sent a round with 3 Club Colombia and 1 Tinto, and then removed the Tinto (the customer changed their mind). The account screen shows the right total, $15.000. But the table map still shows $17.500 for table 4.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.


## Agent

> **Skill** 

> **list_features** 

> **Grep** server

> **Read** server/src/modules/tables.routes.ts

> **Read** server/src/services/views.ts

The table map recomputes the subtotal with its own SQL and doesn't skip voided items. Before fixing it, I'll check every other place that reads `round_items` to see where else the rule applies.

> **table_use** 

> **Read** server/src/modules/inventory.routes.ts

> **Read** server/src/modules/invoices.routes.ts

> **Read** server/src/services/views.ts

> **Read** server/src/modules/accounts.routes.ts

I found the cause, and a second place with the same rule broken. Now I'll look at how the tests are written so I can add some.

> **Grep** server/src

> **Read** server/src/flow.test.ts

> **Read** server/src/inventory.test.ts

> **Edit** server/src/services/views.ts

> **Edit** server/src/modules/tables.routes.ts

> **Edit** server/src/modules/tables.routes.ts

> **Edit** server/src/modules/inventory.routes.ts

Next, tests T117 and T118 (the last test is T116).

> **Edit** server/src/flow.test.ts

> **Edit** server/src/inventory.test.ts

> **run_tests** T117, T118, T041, T042, T055, T060, T062, T066, T068, T083, T084, T085, T102, T104

I'll also check that the phone app doesn't add up the subtotal itself anywhere.

> **Grep** 

I fixed it. The cause was that the table map worked out its total separately from the account screen, and its version still counted removed items.

**Cause.** The account screen gets its total from `subtotalOf` (`server/src/services/views.ts`), which skips removed (voided) items. The table map, `GET /tables` in `server/src/modules/tables.routes.ts`, had its own copy of the same SQL sum without that filter. So once the Tinto ($2.500) was removed, the account showed $15.000 and the map still showed $17.500.

**The rule:** a removed item doesn't count toward a table's total or toward what was sold.

**Every place that reads round items, checked:**

| Place | Status |
|---|---|
| Account view and `GET /accounts` (cashier list), via `subtotalOf` | already correct |
| `GET /tables` (table map) | **broken, fixed** |
| `GET /inventory/suggestions` (restock suggestions) | **broken, fixed** |
| Invoice void (puts stock back) | already correct |
| Sales report (`loadSummary`) | already correct |
| Item lists (`itemsOfRounds`) | show every item with its removed mark, so the rule doesn't apply there |

**The fix:**
- **One definition of the total.** I added `ACCOUNT_SUBTOTAL_SQL` in `views.ts` as the only place the account total is defined. `subtotalOf` and the table map both use it, so the map and the account screen can't show different totals again.
- **Restock suggestions.** They counted removed items as sold, even though the comment in that code says they shouldn't. That could make the app suggest buying stock that was never sold. I added `i.voided_at IS NULL` to that query.

The phone app only shows the server's totals; it multiplies price by quantity only for the individual line amounts. Nothing else changes.

**Tests.** I added two:
- **T117** replays your case on table 4 (3 Club Colombia + 1 Tinto, then remove the Tinto) and checks that the map shows the same total as the account.
- **T118** checks that an item removed before payment doesn't count as sold in the restock suggestions.

Both pass, along with the existing tests for tables, removals, payment, moving and merging accounts, restock suggestions and reports. I didn't run the whole suite, and I didn't run the new tests against the old code to watch them fail.


## User

Where you left something for me to decide, go by what the bug report says and finish it. If nothing is open, just say so.


## Agent

Nothing is open. I didn't leave you anything to decide.

The one judgment call was fixing the restock suggestions too, and I already made it based on your report. Your report asked for a fix "so this kind of thing can't happen again". That code had the same fault: removed items were still counted, as if sold, and its own comment says they shouldn't be. Leaving it would have left the same kind of bug in place. If you'd rather the fix cover only the table map, that change is the single `i.voided_at IS NULL` condition in `server/src/modules/inventory.routes.ts` and can be undone on its own.

The two gaps from before are still there. I haven't run the whole test suite, and I haven't run the new tests against the old code to show they fail there.
