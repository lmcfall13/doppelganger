<!-- after message 1: the bug report -->
I fixed it: the table map now shows $15.000 for table 4, the same as the account screen.

**Cause:** the server works out each table's total for the map with its own database query, in `server/src/modules/tables.routes.ts`. That query added up every item on the account and never skipped voided ones. The account screen uses a different function, `subtotalOf` in `server/src/services/views.ts`, which does skip them. So the removed Tinto ($2.500) was still counted on the map: $15.000 + $2.500 = $17.500. The app only displays what the server sends, and it already refreshes the map when an item is removed, so the problem was entirely on the server.

**Fix:** to stop this happening again, the total is now calculated in one place.
- I added `subtotalSql` in `server/src/services/views.ts`. It's the single definition of an account's total: quantity × price of the items that haven't been voided.
- The account screen (through `subtotalOf`) and the table map both use it now, so they can't disagree again. Payment, the cashier screen and requesting the bill already went through `subtotalOf`, so their numbers don't change.

Nothing else changes in how the app behaves.

**Test:** I added a test in `server/src/flow.test.ts` that repeats your case: table 4, 3 Club Colombia + 1 Tinto, then the Tinto is removed. It checks that the map total matches the account total and leaves out the Tinto. All 169 server tests pass and the type check is clean. I didn't run the new test against the old code, but the old query would have given $17.500 and failed it.

---

<!-- after message 2: If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so. -->
I didn't offer anything else or leave anything for you to decide, so there's nothing more to fix, and I made no changes this time.

When I searched for the bug, the table map was the only place that added up an account's total on its own. Everywhere else that shows that total already went through the function the account screen uses, and the sales reports already leave out removed items.