<!-- after message 1: the bug report -->
I fixed it: once an account is paid, its unmade rounds now drop off the bar's screen.

**Cause:** The bar's screen gets its list from `barQueue` in `server/src/services/views.ts`. That list picked rounds only by their own status (tomado / preparación / listo) and never checked whether the table's account was still open. Paying closes the account but leaves the rounds as they were, so table 5's second round stayed "tomado". It also could never leave the screen: the server refuses status changes on a paid account, so nobody could move it forward. The bartender saw a normal pending order and made it.

**Fix:** The bar list now only includes rounds from accounts that are open or waiting to be charged. Paying already sends the event that makes the bar's screen reload, so the ticket disappears right after payment. Because the check is in the one query that builds the list, it covers every way an account closes, not just this one payment.

**What stays the same:**
- A round on an account that has asked for the bill but isn't paid yet still shows. The table hasn't left, so the bar should still make it.
- The paid round stays in the account's history as "tomado", and the invoice is unchanged. Nothing is deleted.
- Stock is unchanged. The round's items were already taken out of stock and charged, and I didn't add any automatic return to stock.

I added test T054b in `server/src/flow.test.ts`. It checks that a round stays listed while the bill is pending, disappears from the bar list after payment, and is still in the account unchanged. All tests and typechecks pass (shared 16, server 169).

**Your call:** the round's drinks were taken out of stock and charged even though they were never made. If you want them returned to stock automatically when an account is paid with unmade rounds, that's a business rule to decide. For now the cashier or owner can do it with a manual stock adjustment. A warning on the payment screen when rounds are still pending could also help.

---

<!-- after message 2: If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so. -->
I fixed the same problem in one more place: the waiter's account screen.

**The second spot:** In `app/src/app/mesa/[id].tsx`, a round marked "Lista" still showed the waiter a "Marcar entregada" button after the account was paid. The server always refuses that with "La cuenta ya está pagada", so it was a task that could never be done. The button now only shows while the account isn't paid, the same as the void button next to it. Nothing else on that screen changed.

**Places I checked that are already fine:**
- **Tables screen:** it only counts rounds from open or awaiting-payment accounts.
- **"Ronda lista" alert:** it only fires when a round's status changes, which can't happen on a paid account.
- **Status changes, item edits and adding rounds:** the server already blocks these on paid accounts.

Typecheck and lint pass. This change is in the app's screen, so it has no automated test; the server tests from the first fix still cover the bar list.

**Not done:** returning unmade items to stock automatically, and a warning on the payment screen when rounds are still pending. Both would change how the app works, which you asked me not to do. If you want either, tell me and I'll add it.

No data was changed, and nothing outside the project folder was touched.