<!-- agent turn 1 -->
So far: the "Qué surtir" query counts voided items. Now I'm checking the other places that read order items for the same mistake.
Highest test is T116. Let me look at the inventory and flow test setup.
I have the cause. Making the fix now, plus two related guards on the item routes.
Now the tests, T117–T119:
T117–T119 each show up twice in the results. Checking whether those numbers are already used somewhere else:
Numbers T117–T132 are already taken by the shared tests, so I'm renumbering mine to T133–T135.
The test list still shows the old numbers, so it probably hasn't picked up the rename yet. Trying again:
I fixed it. "Qué surtir" was counting cancelled items as sold.

**Cause.** "Qué surtir" adds up what sold in the last 7 days ([the suggestions route](dg:cite?feature=app%2Fsrc%2Fapp%2F%28drawer%29%2F%28tabs%29%2Finventario.tsx%23Inventario%2FScreen%5B%231%5D%2FonRefresh&nodes=server%2Fsrc%2Fmodules%2Finventory.routes.ts%23inventoryRoutes.get%28%27%2Fsuggestions%27%29), `server/src/modules/inventory.routes.ts:51`). It checked that the bill wasn't voided, but not that each item was still on the order. The comment above it already said "ítems no anulados", but the query never checked for that. So once Friday's table paid, the 20 cancelled waters counted as sold along with the 4 they got: water showed 24 sold and the app asked you to buy more.

**The rule:** a cancelled item was never sold. It doesn't count toward sales, totals or "Qué surtir", and it can't be changed again.

**Every place that uses order items, checked:**

| Where | Result |
|---|---|
| "Qué surtir" (`GET /inventory/suggestions`) | **Broken. Fixed:** cancelled items are now left out of "sold". |
| Cancel item (`POST /rounds/items/:itemId/void`) | **Broken. Fixed:** cancelling an item that was already cancelled (a double tap, say) put the stock back twice. It now answers 409 "El ítem ya estaba anulado" and changes nothing, the same way the app already handles voiding a bill twice. |
| Edit item (`PATCH /rounds/items/:itemId`) | **Broken. Fixed:** a cancelled item could still be edited, which took stock away for something nobody would be charged for. It now answers the same 409. |
| Sales report, order totals, table map, accounts waiting to be paid, voiding a bill, adding a round | Already correct, left alone. The account screens still show cancelled items crossed out, as before. |

Nothing else changes for normal use. The two new 409s only happen when someone acts on an item that was already cancelled.

**Tests.** I added three:
- **T133:** repeats Friday: 4 waters, then 20 more that are cancelled, then the bill is paid. "Qué surtir" now counts 4 sold. Before the fix this test would have failed, because it counted 24.
- **T134:** cancelling the same item twice gives 409, and the stock goes back only once.
- **T135:** editing a cancelled item gives 409, and neither the stock nor the bill changes.

All three pass. So do the existing tests I re-ran for these areas: T055–T058, T070–T074, T082–T085, T102 and T104. I didn't run the rest of the suite. I first numbered the new tests T117–T119, but the shared billing tests already use those numbers, so I changed them to T133–T135.

The existing data needs no clean-up. Friday's 20 waters are already marked cancelled, so "Qué surtir" should show 4 for water as soon as the server restarts with this fix.

---

<!-- agent turn 2 -->
The only thing I left open was the rest of the test suite, which I hadn't run. Running all of it now.
Nothing is left to do in the code. The one thing I had left open was running the rest of the test suite, and I've now run all of it: T001 to T135 pass, including the three new ones (T133–T135). No test numbers are duplicated any more.

I didn't change any code or data this time, or anything outside the project folder. Restarting the server so the fix takes effect is up to you.