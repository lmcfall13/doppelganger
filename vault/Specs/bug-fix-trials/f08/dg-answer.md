<!-- agent turn 1 -->
I found the cause: the restock suggestions query never checks whether a product is active. Before I fix it, I'm checking the other places that read products for the same gap.
Fix is in; renumbering my new test to the next free number (T133) and running the inventory tests.
The new test isn't picked up by Doppelgänger's test list yet. I'm checking how the tests adapter finds test numbers.
The new test is now registered as T133. Running it with the related tests.
Fixed. Mojito came up because the restock suggestions (`GET /inventory/suggestions`) never checked whether a product was active. The comment above that code says only active products should be included, but the query didn't do it.

**Cause:** in `server/src/modules/inventory.routes.ts:50`, the query read every product. Mojito has stock 0 and a minimum of 5, so the "at or below the minimum" rule made it a low-stock item, and low-stock items are listed first. Max(2 × minimum, sold in 7 days) − stock gives 10, which is why it asked for 10.

**Fix:** I added `WHERE p.active = 1` to that query (`inventory.routes.ts:59`). I filtered in the query rather than afterwards because the "top 5 sellers of the last 7 days" are also picked from these rows. A product deactivated in the last week could otherwise still take one of those 5 places from an active product. Everything else about the suggestions works as before.

**The rule:** an inactive product must not be offered for ordering or buying. I checked every server function that reads or changes products:
- **Already correct, left alone:**
  - the product list (`GET /products`, hidden unless `?all=1`)
  - adding a round (rejects inactive products)
  - creating a purchase (rejects them with "está inactivo: reactívalo para comprarlo")
  - turning off a category (refused while it has active products)
- **Correctly not filtered:** reports, invoices, past rounds and stock movements. They are history, and inactive products' past sales should still count.
- **One case I left as it was:** if a product is deactivated while it's already on an open round, the waiter can still change that line's quantity. That edits an order already taken rather than offering the product, so I didn't change it. Tell me if you want that blocked too.
- **The "Crear compra con esto" button** builds the purchase from these suggestions, so it won't add Mojito any more either.

**Test:** I added **T133** in `server/src/inventory.test.ts`. It deactivates Mojito and a top seller that's also low on stock, then checks that neither is suggested and that active low-stock products still are. T133 passes, along with the existing suggestion tests (T083–T085) and the inactive-product tests (T037, T093). I didn't run the full test suite.

---

<!-- agent turn 2 -->
The open offer was the item edit on an open round. I'll block raising the quantity of a product that has since been deactivated. Lowering it or changing the note will still work, the same way the stock check only applies to what's added.
The one place I'd left for you to decide is now fixed: on a round that has been taken but not started, you can't raise the quantity of an item whose product was deactivated since it was ordered.

**Change:** in `server/src/modules/rounds.routes.ts`, the item edit (`PATCH /rounds/items/:itemId`) now reads whether the product is active. If the new quantity is higher and the product is inactive, it refuses with a 409 on the `qty` field: "*Tinto ya no está disponible: solo puedes bajar la cantidad*". This uses the same kind of error as the existing "not enough stock" check, so the app shows it in the same place under the quantity field.

**What still works:**
- lowering the quantity, which returns stock as before
- changing only the note
- every edit on active products

**Test:** I added **T134** in `server/src/flow.test.ts`. It orders 2 Tinto, deactivates Tinto, and checks that raising to 3 is refused with stock unchanged, while lowering to 1 with a note goes through. T134 passes, along with the existing item-edit tests (T070–T072), T082 and last turn's T133.

Nothing else is still open. I didn't touch any data or anything outside the project folder.