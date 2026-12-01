<!-- agent turn 1 -->
Let me read the route files.
Now tests. Let me find the existing ones.
Highest is T110. Let me read the relevant sections of `flow.test.ts`.
Adding T111 (paid account can't be moved) and T112 (round of a paid account can't change status).
T111 and T112 each show up twice in the results. Let me check that no other test file already uses those numbers.
The highest number in use is T132, so I'll renumber mine to T133 and T134.
I fixed it: the server now refuses to move a paid account to another table.

**Cause:** The route that moves an account to another table checks that the new table exists and is free. It never checked whether the account was already paid. So invoice 000012's account moved from table 3 to 7, and the invoice history (which takes the table from the account) followed it.

**The rule:** once an account is paid, nothing about it changes. I went through every server function that changes accounts, their rounds and their items:

| Route | Already refused a paid account? |
|---|---|
| `POST /accounts/:id/move` | **No.** This is the reported bug. |
| `PATCH /rounds/:id/status` (bar moves a round forward) | **No.** Same gap, see below. |
| `POST /accounts/:id/rounds` (new round) | Yes |
| `POST /accounts/:id/request-bill` (ask for the bill) | Yes |
| `POST /accounts/:id/reopen` | Yes |
| `POST /accounts/:id/merge` | Yes |
| `POST /accounts/:id/charge` | Yes |
| `PATCH /rounds/items/:itemId` (edit an item) | Yes |
| `POST /rounds/items/:itemId/void` (void an item) | Yes |

Voiding an invoice is left as it is. It's the owner's deliberate way to correct a paid sale, and it doesn't reopen the account.

**What I changed:**
- `server/src/modules/accounts.routes.ts`: moving a paid account now returns 409 "La cuenta ya está pagada", the same message the other routes use.
- `server/src/modules/rounds.routes.ts`: changing a round's status on a paid account now returns the same 409. The app's bar queue already hides paid accounts, so the app never makes this request and nothing changes for the staff. The server just no longer accepts it if it's sent.

**Tests:** I added two to `server/src/flow.test.ts`:
- **T133:** moving a paid account from table 3 to table 7 is refused. The account and its invoice stay on table 3, and table 7 stays free.
- **T134:** the bar can't change the status of a round on a paid account.

Both pass, along with the existing tests for moving, merging, bar statuses and item edits (T053, T054, T066–T069, T072). I didn't run the whole suite.

**Not fixed:** invoice 000012 still shows table 7. The fix only stops new moves; it doesn't put back data that was already changed. The audit log should have the move (action `mover`, with the old and new table) if you want to confirm it. Setting that account back to table 3 means editing the database directly; I can help with that if you want.

---

<!-- agent turn 2 -->
Nothing is left open. The bug report asked for one thing, that the server keep a paid account as it was, and that fix is finished and tested.

The only thing I left to you was whether to put invoice 000012's account back on table 3. That isn't something I can do from here: this copy of the project has no database file yet, so the bar's real data, including that invoice, lives on the server where the app actually runs. Fixing that record means a one-off edit to that database. Whoever runs it should look up the `mover` entry for that account in the audit log, which records the old and new table, and set the account's `table_id` back to table 3's.