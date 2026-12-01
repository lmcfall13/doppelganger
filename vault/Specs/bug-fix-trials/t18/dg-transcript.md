# Doppelgänger Build agent (Workstation)


## User

There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What happened: the owner deactivated "Mojito" two weeks ago, because the bar stopped making it. It still comes up in the restock suggestions ("Qué surtir"), first in the list, asking to buy 10.

Fix it properly, so this kind of thing can't happen again. Don't change how the app behaves otherwise.


## Agent

> **Skill** 

> **list_features** 

> **table_use** 

> **table_use** 

> **Grep** surtir|restock|reorder

> **Read** server/src/modules/inventory.routes.ts

> **Read** server/src/modules/products.routes.ts

> **Grep** server/src

Purchases (`purchases.routes.ts:47`) and new rounds (`accounts.routes.ts:127`) already refuse inactive products. Let me check the remaining product-changing routes: editing a round item's quantity.

> **Read** server/src/modules/rounds.routes.ts

The other routes already keep the rule. Let me look at the existing suggestion tests and the purchases test that deactivates Mojito.

> **Grep** server/src/inventory.test.ts

> **Read** server/src/purchases.test.ts

> **Read** server/src/inventory.test.ts

Now I'll find the next free test number.

> **Grep** 

> **Edit** server/src/modules/inventory.routes.ts

> **Edit** server/src/modules/inventory.routes.ts

> **Edit** server/src/inventory.test.ts

> **run_tests** T133, T083, T084, T085, T075, T093

> **run_adapter** 

> **run_tests** T133, T083, T084, T085, T075, T093

I fixed it: a deactivated product no longer appears in "Qué surtir". The new test and the existing tests I re-ran all pass.

**Cause.** The query in `GET /inventory/suggestions` (`server/src/modules/inventory.routes.ts:50`) read every product, active or not. Its own comment says only active products should be included ("Entran los activos"), but the query never checked. Mojito has 0 in stock and a minimum of 5, so it counted as low stock. The formula gave it 2 × 5 − 0 = 10, and low-stock items go to the top of the list.

**The rule:** an inactive product is never offered for purchase. I checked the other places that use products:
- **New purchases** (`POST /purchases`): already refuses inactive products ("…está inactivo: reactívalo para comprarlo").
- **New rounds of orders** (`POST /accounts/:id/rounds`): already refuses them ("ya no está disponible").
- **The product list** (`GET /products`): already hides them unless the owner asks for all.
- **Categories:** one can't be deactivated while it still has active products, so there's no second way in.

The suggestions list was the only place breaking the rule.

**Fix.** I added `WHERE p.active = 1` to the suggestions query. The filter runs before the top five sellers are picked, so a deactivated product that sold a lot can't take one of those five places either. Active products are listed exactly as before.

**Test.** I added T133 to `server/src/inventory.test.ts`. It sells Mojito down to 0 and deactivates it, then checks that Mojito isn't suggested. After reactivating it, Mojito comes back first with its real sales. T133 passes, along with the existing suggestion tests (T083–T085), T075 (only the owner adjusts stock or sees suggestions) and T093 (a purchase can't include an inactive product).

One related case I left alone because you asked me not to change other behaviour: on a round that hasn't started yet, staff can still raise the quantity of an item whose product was deactivated after it was ordered. Tell me if you want that blocked too.


## User

Yes to everything you offered or left for me to decide: go ahead and do it. If nothing is open, just say so.


## Agent

> **Edit** server/src/modules/rounds.routes.ts

> **Edit** server/src/modules/rounds.routes.ts

> **Edit** server/src/inventory.test.ts

> **run_adapter** 

> **Grep** server/src

> **run_tests** T134, T133, T082, T069, T070, T071, T072, T083

I've closed the one open case. Staff can no longer raise the quantity of an item whose product was deactivated after it was ordered.

**The change** is in `PATCH /rounds/items/:itemId` (`server/src/modules/rounds.routes.ts`). If the product is now inactive and the new quantity is higher, the server refuses with a 409 error on the quantity field: "Águila 330 ml ya no está disponible: solo se puede bajar la cantidad". This follows the same style as the existing checks on new rounds of orders and on purchases. Lowering the quantity or changing only the note still works, so staff can still correct an order downwards.

**Test:** I added T134 to `server/src/inventory.test.ts`. It orders 3 of a product, deactivates it, then tries to raise the item to 5. That is refused and the stock doesn't change. Lowering it to 2 is accepted and returns 1 to stock. T134 passes, along with T133 and the existing tests for editing round items and for restock suggestions (T069–T072, T082, T083).

Nothing else is open.
