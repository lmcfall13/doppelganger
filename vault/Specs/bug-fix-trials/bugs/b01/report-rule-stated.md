There's a bug in this app (a bar point-of-sale: an Expo app in `app/`, an Express server in `server/`, shared code in `shared/`). Please find the cause and fix it.

What the owner sees: in Inventory, a product's movement history no longer explains its stock. Example from last night: "Águila 330 ml" had 48 in stock, a waiter sent a round with 3 of them, and the stock correctly went down to 45. But the product's history shows no "salida" for that sale, so the movements add up to 48 while the stock says 45.

The history is the bar's audit trail. The rule is that at any moment a product's movements add up to its stock, whatever it was that changed the stock.

Fix the server so this holds again. Don't change how the app behaves otherwise.
