# Doppelgänger Build agent (Workstation)


## User

There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: table 5 paid and left before their second round was made (they were in a hurry). An hour later that round was still on the bar's screen as "tomado", and the bartender made it for nobody.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.


## Agent

> **Skill** 

> **list_routes** 

> **Read** server/src/modules/rounds.routes.ts

> **Read** server/src/modules/accounts.routes.ts

> **Grep** 

> **Read** server/src/services/views.ts

> **Grep** documentacion/arquitectura.md

I'm tracing why a paid account's round still shows in the bar queue. The `GET /rounds` queue (`barQueue`) doesn't check the account's status. I'm now looking at the other places that read rounds.

> **table_use** 

> **Read** server/src/modules/tables.routes.ts

> **Read** server/src/modules/inventory.routes.ts

> **Grep** app/src

> **Read** server/src/flow.test.ts

> **Read** server/src/flow.test.ts

> **Grep** 

The queue query in `barQueue` doesn't look at the account's status, so a round stays on the bar's screen after its account is paid. I'm fixing that, plus one route next to it that has the same gap.

> **Edit** server/src/services/views.ts

> **Edit** server/src/modules/rounds.routes.ts

Now the tests:

> **Edit** server/src/flow.test.ts

> **Edit** server/src/flow.test.ts

> **Edit** server/src/flow.test.ts

> **list_tests** 

> **run_tests** T133, T134, T053, T054, T055, T056, T057, T058, T062, T069, T073, T074, T097

> **run_adapter** 

> **run_tests** T133, T134, T053, T054, T055, T056, T057, T058, T062, T069, T073, T074, T097

> **run_tests** T042, T043, T044, T045, T046, T047, T048, T049, T050, T051, T052, T059, T060, T061, T063, T064, T065, T066, T067, T068, T070, T071, T072, T083, T084, T085, T104

I've fixed it: once a table's account is paid, its unfinished rounds now drop off the bar's screen.

**Cause:** the server builds the bar's list of rounds to make in `barQueue` (`server/src/services/views.ts:52`). It picked rounds by their own status only (tomado, preparacion, listo) and never checked whether the table's account was still unpaid. Paying (`POST /accounts/:id/charge`) closes the account but doesn't touch its rounds. So table 5's second round stayed "tomado" on the bar's screen for good. The rest of the app already treats a paid account as closed: the route the bar uses to move a round forward refuses one on a paid account. Only this list didn't follow that rule.

**The rule:** once an account is paid, its rounds are done. The bar doesn't see them and nobody changes them.

**Where I checked it:** every function the graph shows reading or changing the `rounds` table.
- **`barQueue` (the bar's list):** broken, now fixed. The query skips rounds whose account is paid. A table that has only asked for the bill (por cobrar) still shows, because their drinks still need making.
- **Anular un ítem (`POST /rounds/items/:itemId/void`, `server/src/modules/rounds.routes.ts:113`):** the same gap. On a paid account the owner could still void a line, which would stop the account's total matching its invoice. The app hides that button on paid accounts, and the docs say a paid account is corrected by voiding its invoice (RN-07). It now refuses with the message the code next to it already uses: 409 "La cuenta ya está pagada".
- **Already correct, unchanged:**
  - moving a round to the next stage (`PATCH /rounds/:id/status`)
  - editing an item (`PATCH /rounds/items/:itemId`)
  - adding a round (`POST /accounts/:id/rounds`)
  - joining accounts (merge)
  - the tables map, the cashier's list, inventory suggestions and reports

Nothing else changes. Paying is still allowed while rounds are pending, as before; the table in your report was in a hurry, and blocking payment would have stopped them.

**Tests:**
- **T133:** a round stays on the bar's list while the account is "por cobrar". After payment it's gone even when you ask for every status, and the bar can't move it forward.
- **T134:** voiding an item on a paid account gets a 409, and the stock and the total stay the same.

Both pass. So do the 38 existing tests I re-ran around the bar, voiding, paying, joining accounts, inventory and reports. I didn't run the rest of the suite (users, backups, catalog, purchases, the web server and the shared billing code).

One thing the fix doesn't do: the round from your report stays "tomado" in the account's history. It just no longer reaches the bar.


## User

If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so.


## Agent

Nothing like that is open. I found the problem in two places and fixed both in my last change:

- the bar's list of rounds to make (`barQueue`)
- voiding an item (`POST /rounds/items/:itemId/void`)

The other places that use rounds already treat a paid account as closed. I didn't offer anything else or leave anything for you to decide.

The note about table 5's round staying "tomado" in the account's history only describes how it behaves now. Changing that would mean editing existing data, which you've asked me not to do, so I'm leaving it as is.
