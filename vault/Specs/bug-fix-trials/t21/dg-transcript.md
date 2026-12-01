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

> **Grep** Qué surtir

> **Read** server/src/modules/rounds.routes.ts

> **Read** server/src/modules/inventory.routes.ts

> **Read** server/src/services/views.ts

> **get_node** accountRoutes.get('/')

> **get_node** invoiceRoutes.post('/:id/void')

> **get_node** tableRoutes.get('/')

So far: the "Qué surtir" query counts voided items. Now I'm checking the other places that read order items for the same mistake.

> **Read** server/src/modules/accounts.routes.ts

> **Read** server/src/modules/invoices.routes.ts

> **Read** server/src/modules/tables.routes.ts

> **Grep** server/src

> **list_features** 

> **list_features** 

> **Grep** server/src

Highest test is T116. Let me look at the inventory and flow test setup.

> **Read** server/src/inventory.test.ts

> **Read** server/src/flow.test.ts

> **Read** server/src/flow.test.ts

> **Read** server/src/flow.test.ts

I have the cause. Making the fix now, plus two related guards on the item routes.

> **Edit** server/src/modules/inventory.routes.ts

> **Edit** server/src/modules/rounds.routes.ts

> **Edit** server/src/modules/rounds.routes.ts

Now the tests, T117–T119:

> **Edit** server/src/inventory.test.ts

> **Edit** server/src/flow.test.ts

> **Edit** server/src/flow.test.ts

> **run_tests** T117, T118, T119, T083, T084, T085, T055, T056, T057, T058, T070, T071, T072, T073, T074, T082, T102, T104

T117–T119 each show up twice in the results. Checking whether those numbers are already used somewhere else:

> **Grep** 

> **Grep** 

Numbers T117–T132 are already taken by the shared tests, so I'm renumbering mine to T133–T135.

> **Edit** server/src/inventory.test.ts

> **Edit** server/src/flow.test.ts

> **Edit** server/src/flow.test.ts

> **run_tests** T133, T134, T135, T117, T118, T119

> **list_tests** 

The test list still shows the old numbers, so it probably hasn't picked up the rename yet. Trying again:

> **run_tests** T133, T134, T135, T117, T118, T119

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


## User

Yes to everything you offered or left for me to decide about the code in this project: go ahead and do it. Leave data, and anything outside this folder, alone. If nothing is open, just say so.


## Agent

The only thing I left open was the rest of the test suite, which I hadn't run. Running all of it now.

> **run_tests** T001, T002, T003, T004, T005, T006, T007, T008, T009, T010, T011, T012, T013, T014, T015, T016, T017, T018, T019, T020, T021, T022, T023, T024, T025, T026, T027, T028, T029, T030, T031, T032, T033, T034, T035, T036, T037, T038, T039, T040, T041, T042, T043, T044, T045, T046, T047, T048, T049, T050, T051, T052, T053, T054, T055, T056, T057, T058, T059, T060, T061, T062, T063, T064, T065, T066, T067, T068, T069, T070, T071, T072, T073, T074, T075, T076, T077, T078, T079, T080, T081, T082, T083, T084, T085, T086, T087, T088, T089, T090, T091, T092, T093, T094, T095, T096, T097, T098, T099, T100, T101, T102, T103, T104, T105, T106, T107, T108, T109, T110, T111, T112, T113, T114, T115, T116, T117, T118, T119, T120, T121, T122, T123, T124, T125, T126, T127, T128, T129, T130, T131, T132, T133, T134, T135

Nothing is left to do in the code. The one thing I had left open was running the rest of the test suite, and I've now run all of it: T001 to T135 pass, including the three new ones (T133–T135). No test numbers are duplicated any more.

I didn't change any code or data this time, or anything outside the project folder. Restarting the server so the fix takes effect is up to you.
