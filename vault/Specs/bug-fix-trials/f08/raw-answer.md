<!-- after message 1: the bug report -->
I found and fixed it: the restock suggestions were the only place in the app that didn't skip deactivated products.

**Cause:** `GET /inventory/suggestions` (`server/src/modules/inventory.routes.ts:50`) reads every product in the database. Its own comment says only active products should be included ("Entran los activos"), but the query had no filter for that. Mojito has 0 in stock, so it was always under its minimum, and the formula `max(2 × mínimo, vendidos) − stock` gave 10. Low-stock items are sorted first, which is why it showed up at the top. The other screens (inventory list, taking orders, purchases) already leave out inactive products, so this endpoint was the only leak.

**Fix:** I added `WHERE p.active = 1` to that query (`inventory.routes.ts:59`). The filter runs before the "top 5 best sellers" list is built, so a product you've deactivated can no longer take one of those 5 spots from an active one. Nothing else about the suggestions changed: same formula, same order, same response format.

**Keeping it from coming back:** I added test `T133` in `server/src/inventory.test.ts`. It deactivates Mojito (out of stock) and Club Colombia (under its minimum and a top seller), then checks that neither is suggested and that active low-stock items like Aguardiente 1/2 still are.

**Verification:** All 169 server tests pass. I also put the old query back temporarily, and T133 failed against it, so the test does catch this bug. The fix is restored.

No app changes were needed, since the "Qué surtir" screen just shows what the server sends.

---

<!-- after message 2: If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so. -->
Nothing is open from my side. I didn't offer to fix this anywhere else or leave anything for you to decide, so I haven't changed anything this turn.

When I looked into it, the other places that list or use products already skip deactivated ones: the inventory screen, the product list, taking orders and purchases. The restock suggestions were the only gap, and that's fixed and covered by test `T133`.