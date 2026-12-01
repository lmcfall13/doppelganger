# Doppelgänger Build agent (Workstation)


## User

There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: yesterday the cashier, by mistake, moved an account that was already paid to another table. The server let it through. Invoice 000012 was for table 3, and now the invoice history shows it as table 7.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.


## Agent

> **Skill** 

> **list_features** 

> **table_use** 

Rule: a paid (closed) account never changes. Tables to check: accounts, rounds, round_items, payments, invoices.

> **table_use** 

> **table_use** 

> **table_use** 

> **table_use** 

> **table_use** 

Let me read the route files directly.

> **Read** server/src/modules/accounts.routes.ts

> **Read** server/src/modules/rounds.routes.ts

> **Read** server/src/modules/invoices.routes.ts

> **Read** server/src/services/views.ts

> **Glob** server/test/**/*

> **list_tests** 

> **Read** server/src/flow.test.ts

Let me check where the app advances round status, to make sure blocking it on paid accounts wouldn't change normal behavior.

> **Grep** app

> **Grep** app

> **Read** app/src/app/mesa/[id].tsx

Found it. Writing the fix in the move handler, the same way the other handlers check status.

> **Edit** server/src/modules/accounts.routes.ts

> **Edit** server/src/flow.test.ts

> **run_tests** T133, T066, T067, T068, T069, T062, T065, T073, T074

> **list_tests** 

The test list hasn't picked up the new test yet; refreshing it.

> **run_adapter** 

> **run_tests** T133, T066, T067, T068, T069, T062, T065, T073, T074, T059

I found and fixed it: the server no longer lets anyone move a paid account to another table.

**Cause:** the "Mover de mesa" handler (`POST /accounts/:id/move`) never checked the account's status. It only checked that the destination table existed and was free, so it rewrote `table_id` on paid accounts too. The invoice history doesn't store a table number. It looks up the account's current table, so invoice 000012 started showing table 7. The app hides the button on paid accounts, but the screen can be out of date. If the account was charged on another device while the cashier still had it open as unpaid, the button is still there and the server accepted the move.

**Rule:** a paid account never changes.

**Fix:** `server/src/modules/accounts.routes.ts:191`. The move handler now refuses a paid account with 409 "La cuenta ya está pagada". That's the same check and message the round and charge handlers already use. Open and por-cobrar accounts move exactly as before, and the app already shows that error in its usual alert.

**Every other place that writes to a paid account's data:**
- **Already refuse paid accounts (unchanged):** merge, adding a round, asking for the bill, reopening, charging, editing an item and voiding an item.
- **Owner's invoice void:** this is the intended way to correct a paid account, so I left it as is.
- **Round status (`PATCH /rounds/:id/status`):** this is the one other route with no account-status check. I left it alone because the app uses it on paid accounts. A waiter can still press "Marcar entregada" on a round that was ready when the bill was paid. Blocking it would change that, and it only records whether the drinks were delivered, not anything on the invoice. Tell me if you want it locked too.

**Tests:** I added T133 in `server/src/flow.test.ts`. It charges an account on table 3, tries to move it to table 7 as the cashier and as the owner, and checks that both get 409. It also checks that the account and its invoice still show table 3, table 7 stays free and nothing is written to the audit log. T133 passes, along with the move, merge, charge, invoice-history, invoice-void and reopen tests (T059, T062, T065–T069, T073, T074).

**Invoice 000012 is still wrong.** This fix stops it happening again but doesn't repair the record already changed. The audit log has a `mover` entry for that account with `{from: 3, to: 7}`, so the original table is recorded. Setting that account's `table_id` back to table 3 will fix the history. I can't run SQL against your live database from here, but I can write the statement if you'd like.


## User

If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so.


## Agent

You said yes to the one fix I left for you to decide: locking round status on paid accounts. I won't write the SQL repair for invoice 000012, because that's data.

> **Edit** server/src/modules/rounds.routes.ts

> **Edit** app/src/app/mesa/[id].tsx

> **Edit** server/src/flow.test.ts

> **run_adapter** 

> **run_tests** T134, T133, T051, T053, T054, T056, T057, T072, T097, T062, T069, T073

> **check_types** 

I've locked the other open case: rounds on a paid account can no longer change status. Every route that changes a paid account now refuses.

- **Server:** `server/src/modules/rounds.routes.ts:59`. `PATCH /rounds/:id/status` now refuses with 409 "La cuenta ya está pagada", the same check and message the move fix uses. Rounds on open and por-cobrar accounts work exactly as before.
- **App:** `app/src/app/mesa/[id].tsx:141`. On a paid account, "Marcar entregada" is now hidden, the same way the void button already is. Without this, waiters would see a button that only shows an error. The bar's queue already hides rounds from paid accounts, so that screen doesn't change.

The one visible change is the one you approved: a round still marked "ready" when its account is paid can no longer be marked delivered.

**Tests:** I added T134. It charges an account while one of its rounds is ready, then tries to mark that round delivered as the waiter and as the owner. Both get 409, the round stays ready and no update is sent to the other devices. T134 passes, along with T133 and the round-status, void, charge and realtime tests (T051, T053, T054, T056, T057, T062, T069, T072, T073, T097). The app's typecheck also passes.

I didn't touch any data. Invoice 000012 still shows table 7. To fix it, set that account's `table_id` back to table 3, which is the table recorded in its `mover` audit entry.
