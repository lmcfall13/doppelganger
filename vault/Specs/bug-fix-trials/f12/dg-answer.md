<!-- agent turn 1 -->
I'm tracing why a paid account's round still shows in the bar queue. The `GET /rounds` queue (`barQueue`) doesn't check the account's status. I'm now looking at the other places that read rounds.
The queue query in `barQueue` doesn't look at the account's status, so a round stays on the bar's screen after its account is paid. I'm fixing that, plus one route next to it that has the same gap.
Now the tests:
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

---

<!-- agent turn 2 -->
Nothing like that is open. I found the problem in two places and fixed both in my last change:

- the bar's list of rounds to make (`barQueue`)
- voiding an item (`POST /rounds/items/:itemId/void`)

The other places that use rounds already treat a paid account as closed. I didn't offer anything else or leave anything for you to decide.

The note about table 5's round staying "tomado" in the account's history only describes how it behaves now. Changing that would mean editing existing data, which you've asked me not to do, so I'm leaving it as is.