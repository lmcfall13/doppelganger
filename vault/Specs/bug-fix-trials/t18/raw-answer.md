<!-- after message 1: the bug report -->
Fixed. Deactivated products no longer show up in "Qué surtir".

**Cause:** The query behind the restock suggestions (`GET /inventory/suggestions` in `server/src/modules/inventory.routes.ts`) never checked whether a product is active. The comment above it says only active products should be included, but the SQL didn't do it. Mojito has stock 0 and a minimum of 5, so it counted as low stock and got a suggestion of 2×5 − 0 = 10. Low-stock items are listed first, which is why it was at the top.

**Fix:** I added `WHERE p.active = 1` to that query. The filter has to be in the SQL itself, not applied afterwards. The list also includes the 5 best sellers of the last 7 days, and filtering later would let a recently deactivated product take one of those spots and push out an active one. Purchases already reject inactive products, so the server and the purchase rules now agree.

**So it can't happen again:** I added two tests to `server/src/inventory.test.ts`:
- **T086:** deactivating Mojito removes it from the suggestions, and the other low-stock products are still listed.
- **T087:** a best seller that gets deactivated is removed from the suggestions.

With the fix temporarily removed, both tests fail. With it in place, all 170 server tests pass and the typecheck is clean. Nothing else about the suggestions changed: same quantities, same order, and the existing test that expects an active Mojito with stock 0 to be suggested still passes.

The pre-filled "surtir" purchase screen in the app already skipped inactive products, so I didn't change anything on the app side.

---

<!-- after message 2: Yes to everything you offered or left for me to decide: go ahead and do it. If nothing is open, just say so. -->
Nothing is open. I didn't offer anything or leave any decisions for you. The fix and its tests are done and checked, so there's nothing more to do.