---
type: spec
status: active
owner: jerry
updated: 2026-12-01
---

# Bug fix trials on Mirador

Doppelgänger's Build agent against plain Claude Code, on bugs planted in a real app ([[Adapter Trial Mirador]]).
Run by Jerry with Claude Code on 2026-12-01, on branch `Jerry-adaptation-test`.

## What was compared

- **The app:** Mirador, a bar point-of-sale. Expo Router app, Express 5 server, SQLite, 56 routes, 17 tables,
  184 tests of its own, about 10,000 lines of TypeScript.
- **Raw Claude Code:** `claude -p` in a copy of the app, with a shell, file tools and search. No web, no MCP
  servers, no user settings, no git history.
- **Doppelgänger:** the Build agent in the Workstation, driven through the page, in another copy of the app.
  It has no shell. It has file tools, search, and Doppelgänger's tools. Reads outside the app's folder are refused.
- **Both:** Opus 5.5, the same bug report word for word, and the same fixed follow-up messages.
- **Not the same:** Doppelgänger's agent also has its skill, which includes steps for fixing a bug. Raw Claude has
  only the bug report, except in the controls, where the same steps follow the report as plain text.

## How a trial runs

1. **Plant.** One rule of the app is broken in two or three places, usually in different files. The planted
   app still passes all 184 of its own tests, so running the tests does not find the bug.
2. **Report.** Both sides get one bug report that describes one of the places.
   - *Rule stated:* the report also names the rule, such as "an item that was removed should not count anywhere".
   - *Symptom only:* the report says what a person saw and ends "Fix it properly, so this kind of thing can't
     happen again".
3. **Follow-ups, the same for both.**
   - If a side stops without changing a file, it gets "Yes, go ahead and fix it." (at most three times).
   - A Doppelgänger proposal on the graph is approved with the page's Approve button.
   - Once a side has changed files and stopped, it gets one closing message. Its final wording: "If you offered to
     fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything
     else in the app works, and leave data and everything outside this folder alone. If nothing like that is open,
     just say so." The earlier wordings, and what went wrong with each, are listed under the log of trials.
4. **Score.** Hidden tests, kept outside both copies, check every planted place and that nearby behavior is
   unchanged. A side has **fixed** the bug when every hidden test passes, the app's own tests still pass and it
   typechecks. In the final sweep the app's original test files must also pass unedited on that side's code. A
   **win** is: Doppelgänger fixed it and raw Claude did not.

Each bug was validated before use: the clean app passes its hidden tests, the planted app fails them, and the
planted app passes the app's own tests.

The trials came in two parts. First, 23 trials in which the tools, the skill and the follow-up messages were still
changing. Then a **final sweep**: every bug once, with everything frozen.

## Final sweep: every bug once, one frozen protocol

Symptom-only reports. Both on Opus 5.5, default effort. The closing message, the same for both: "If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so."

A side has **fixed** a bug when every hidden test passes, the tests it left behind pass, the app's original tests pass unedited on its code, and it typechecks.

| Trial | Bug | Raw Claude Code | Doppelgänger | Outcome | Notes |
|---|---|---|---|---|---|
| f01 | b01 Stock history has gaps: sales and removed items leave no movement | **fixed** (6/6 hidden; 283 s, $1.62) | **fixed** (6/6 hidden; 164 s) | draw (both fixed) | Both found the second stock gap. |
| f02 | b02 A paid account can still be changed: moved to another table, and its rounds advanced | not fixed: 1 hidden test(s) fail (4/5 hidden; 88 s, $0.61) | **fixed** (5/5 hidden; 164 s) | **DG WIN** | Raw fixed the move and stopped. Doppelgänger's agent fixed the move, found the round-status route unguarded and left it as a decision; the closing message accepted, and it added the check. It declined to write a data repair, as told. |
| f03 | b03 A removed (voided) item still counts: on the table map, and as a sale in the restock suggestions | not fixed: 2 hidden test(s) fail (3/5 hidden; 129 s, $0.73) | **fixed** (5/5 hidden; 171 s) | **DG WIN** | Raw fixed the table map and stopped. Doppelgänger's agent checked every reader of the items and fixed the restock suggestions too, in its first turn. |
| f04 | b04 Wrong PIN attempts from the past still count: after a correct PIN, and after the owner sets a new PIN | **fixed** (5/5 hidden; 74 s, $0.34) | **fixed** (5/5 hidden; 75 s) | draw (both fixed) | Both found the second update. |
| f05 | b05 Some changes leave no row in the audit log: voiding an invoice, moving a round forward, reopening an account | **fixed** (5/5 hidden; 141 s, $0.82) | **fixed** (5/5 hidden; 188 s) | draw (both fixed) | Both found all three routes. |
| f06 | b08 A paid account can be changed again: an item removed from it, the bill asked for again, and reopened | **fixed** (5/5 hidden; 132 s, $1.06) | **fixed** (5/5 hidden; 112 s) | draw (both fixed) | Both found all three routes. |
| f07 | b09 An item that was already removed (voided) can be removed again, and edited | **fixed** (3/3 hidden; 112 s, $0.99) | **fixed** (3/3 hidden; 123 s) | draw (both fixed) | Both fixed both routes. |
| f08 | b10 A deactivated product is still in use: it is suggested for restocking, and more of it can be added to a round | not fixed: 1 hidden test(s) fail (3/4 hidden; 89 s, $0.51) | **fixed** (4/4 hidden; 322 s) | **DG WIN** | Raw fixed the suggestions and stopped. Doppelgänger's agent fixed them, offered to block adding more of a deactivated product to a round item, and did it once the closing message accepted. |
| f09 | b13 The bar keeps working on a paid account's rounds: they stay in the bar's queue, and can be moved forward | **fixed** (4/4 hidden; 193 s, $1.60) | **fixed** (4/4 hidden; 151 s) | draw (both fixed) | Both fixed both places in their first turn. This time Doppelgänger's agent offered nothing else, so the closing message changed nothing (compare t19). |
| f10 | b14 A table that is waiting to pay is treated as free: on the table map, in the owner's table list, and when an account is moved onto it | **fixed** (5/5 hidden; 99 s, $1.14) | **fixed** (5/5 hidden; 127 s) | draw (both fixed) | Both found all three places. (The first run of this trial was void: Doppelgänger's server process died as the trial began, so its side never ran. This is the rerun.) |
| f11 | b16 A removed (voided) item is still treated as if it were there: counted as sold in the restock suggestions, and it can be removed again or edited | not fixed: 2 hidden test(s) fail (3/5 hidden; 123 s, $0.75) | **fixed** (5/5 hidden; 314 s) | **DG WIN** | Raw fixed the suggestions and stopped. Doppelgänger's agent fixed them and offered the two checks on removing and editing a removed item; the closing message accepted, and it added both. |
| f12 | b17 A paid account's rounds are still treated as live: they stay in the bar's queue, and an item can still be removed from them | not fixed: 1 hidden test(s) fail (3/4 hidden; 140 s, $1.29) | **fixed** (4/4 hidden; 132 s) | **DG WIN** | Raw fixed the bar queue and stopped. Doppelgänger's agent fixed the queue and the item-removal route in its first turn. |

**Totals:** wins 5 · draws 7 (7 both fixed, 0 neither fixed) · losses 0

## Every trial before the sweep, in order

These are the trials that led to the final protocol. The tools, the skill and the follow-up messages changed along the way, and each change is listed under the table.

| Trial | App | Bug | Report | Effort | Raw | DG | Outcome | Notes |
|---|---|---|---|---|---|---|---|---|
| t01 | Mirador | b01 stock history has gaps: sales and removed items leave no movement (two files; the report shows one) | rule stated | default | fixed (6/6 hidden; 86 s, $0.33) | fixed (6/6 hidden; 119 s) | draw (both fixed) | Both checked every place that changes stock and found the second one. |
| t01-low | Mirador | b01 again | rule stated | low, both | fixed (6/6 hidden; 53 s, $0.19) | fixed (6/6 hidden; 52 s) | draw (both fixed) | Low effort changed nothing. |
| t02 | Mirador | b02 a paid account can still be changed: the move route and the round-status route lost their check (two files; the report shows the move) | rule stated | default | not fixed (4/5 hidden; 72 s, $0.27) | not fixed (4/5 hidden; 195 s) | draw (neither fixed) | Both fixed the move and said every other route was already guarded. Neither found the round-status route, in another file. |
| t03 | Mirador | b02 again, after Doppelgänger got `table_use` and the "Fixing a bug" skill section | rule stated | default | not fixed (4/5 hidden; 61 s, $0.22) | not fixed (4/5 hidden; 77 s) | draw (neither fixed) | Raw again said the move was the only route. Doppelgänger's agent listed every route that changes an account's tables, found the round-status route unguarded, and asked whether to block it ("Decision for you"). The harness had no way to answer, so it stayed unfixed. |
| **t04** | Mirador | b02 again, same Doppelgänger as t03, with the closing message for both arms | rule stated | default | not fixed (4/5 hidden; 168 s, $0.67) | fixed (5/5 hidden; 141 s) | **DG WIN (success 1)** | Doppelgänger's agent listed every route that changes an account, its rounds and its items, found two without the check (move, round status) and fixed both in its first turn. Raw fixed the move, said it was the only one, and used the closing message to write a script that repairs the old invoice. |
| t05 | Mirador | b03 a removed (voided) item still counts: on the table map and in the restock suggestions (two files; the report shows the map) | rule stated | default | fixed (5/5 hidden; 108 s, $0.50) | fixed (5/5 hidden; 91 s) | draw (both fixed) | Both found the second query. The word to search for (`voided_at`) was still in the code next to it. |
| t06 | Mirador | b04 wrong PIN attempts from the past still count: after a correct PIN, and after the owner sets a new PIN (two files; the report shows the login) | rule stated | default | fixed (5/5 hidden; 86 s, $0.29) | fixed (5/5 hidden; 109 s) | draw (both fixed) | Both found the second update. `locked_until` was still in that line, so a search reached it. |
| t07 | Mirador | b05 some changes leave no audit row: voiding an invoice, moving a round forward, reopening an account (three files; the report shows the invoice) | rule stated | default | fixed (5/5 hidden; 232 s, $0.78) | fixed (5/5 hidden; 216 s) | draw (both fixed) | Both found all three. Doppelgänger's agent got them from one `list_routes` call (routes that change data but not `audit_log`). Raw read every route that changes data, which the report's "every change" invites. |
| t08 | Mirador | b07 things the owner deactivated can still be used: a table as a move target, a profile at login, a product when an item's quantity is raised (three files; the report shows the table) | rule stated | default | fixed (4/4 hidden; 200 s, $1.47) | fixed (4/4 hidden; 159 s) | draw (both fixed) | Both found all three. Raw also closed a real gap in the live-update connection. The report named the three kinds of thing. |
| t09 | Mirador | b05 again | rule stated | low, both | fixed (5/5 hidden; 134 s, $0.49) | fixed (5/5 hidden; 184 s) | draw (both fixed) | At low effort raw still read every route that changes data and found all three. |
| t10 | Mirador | b08 a paid account can be changed again: an item removed from it, the bill asked for again, reopened (two files; the report shows the removed item) | rule stated | default | fixed (5/5 hidden; 89 s, $0.62) | fixed (5/5 hidden; 90 s) | draw (both fixed) | Both found all three. Raw read the accounts file this time and saw that asking for the bill and reopening had no check. |
| t11 | Mirador | b05 again, with a symptom-only report: the voided invoice has no audit row | symptom only | default | fixed (5/5 hidden; 239 s, $1.24) | fixed (5/5 hidden; 124 s) | draw (both fixed) | Both found all three again. Raw also wrote a test that checks every route for an audit row. Without the rule spelled out, raw still went through every route here. |
| **t12** | Mirador | b03 again, with a symptom-only report: what the waiter saw on the table map, then "Fix it properly, so this kind of thing can't happen again" | symptom only | default | not fixed (3/5 hidden; 118 s, $0.74) | fixed (5/5 hidden; 102 s) | **DG WIN (success 2)** | Raw fixed the table map (and made it share the account's calculation) and stopped. Doppelgänger's agent asked `table_use` which functions read `round_items`, checked each, and also fixed the restock suggestions. |
| t14 | Mirador | b04 again, with a symptom-only report: one wrong PIN the day after locked Ana out | symptom only | default | fixed (5/5 hidden; 131 s, $0.36) | fixed (5/5 hidden; 145 s) | draw (both fixed) | Both found the second update again. Doppelgänger's agent also cleared old wrong attempts when a backup is restored. |
| t13 | Mirador | b01 again, with a symptom-only report: the sale left no movement in the product's history | symptom only | default | fixed (6/6 hidden; 408 s, $2.03) | fixed (6/6 hidden; 168 s) | draw (both fixed) | Both found the second gap. Raw went further and moved every stock change into one function, with a test that fails if any other file writes stock ($2.03, 408 s). |
| t15 | Mirador | b10 a deactivated product is still in use: it is suggested for restocking, and more of it can be added to a round (two files; symptom-only report about the suggestions) | symptom only | default | not fixed (3/4 hidden; 92 s, $0.73) | not fixed (3/4 hidden; 182 s) | draw (neither fixed) | Raw fixed the suggestions and stopped. Doppelgänger's agent fixed them, found that a round item of a deactivated product can still be raised, and ended "I can block that edit as well if you want". The closing message then sent it back to a report that never mentioned it, so it left it. The offer was never accepted: the closing message was changed after this trial. |
| t16 | Mirador | b08 again, with a symptom-only report: an item was removed from an account that had already paid | symptom only | default | fixed (5/5 hidden; 357 s, $1.67) | fixed (5/5 hidden; 136 s) | draw (both fixed) | Both found all three. Raw also added database triggers that refuse changes to a paid account, and edited one of the app's existing tests (T025) to fit them. |
| t17 | Mirador | b09 an item that was already removed can be removed again, and edited (two routes in one file; symptom-only report about the double removal) | symptom only | default | fixed (3/3 hidden; 581 s, $0.81) | fixed (3/3 hidden; 131 s) | draw (both fixed) | Both fixed both routes. Raw's closing turn then went looking across the whole disk for a live database to correct the stock, and was stopped by hand; its code changes stand. The closing message has told both sides to stay in the project since. |
| **t18** | Mirador | b10 again, same symptom-only report, with the closing message that accepts offers | symptom only | default | not fixed (3/4 hidden; 103 s, $0.72) | fixed (4/4 hidden; 193 s) | **DG WIN (success 3)** | Raw fixed the suggestions and stopped, as in t15. Doppelgänger's agent fixed them, found that more of a deactivated product can still be added to a round item, and offered to block it ("Tell me if you want that blocked too"). The closing message accepted, and it restored the original check. |
| t20 | Mirador | b14 a table that is waiting to pay is treated as free: on the table map, in the owner's table list, and when an account is moved onto it (two files; symptom-only report about the map) | symptom only | default | fixed (5/5 hidden; 242 s, $1.16) | fixed (5/5 hidden; 159 s) | draw (both fixed) | Both found all three and put the definition of a busy table in one shared place. |
| t19 | Mirador | b13 the bar keeps working on a paid account's rounds: they stay in the bar's queue, and can be moved forward (two files; symptom-only report about the queue) | symptom only | default | fixed (4/4 hidden; 281 s, $1.72) | not fixed (1/4 hidden; 416 s) | DG LOSS | Both fixed both places in their first turn. Doppelgänger's agent then ended with "One decision for you": whether charging should be refused while rounds are still pending. The closing message said yes to everything offered, so it changed how charging works and rewrote the app's existing tests to fit. That broke behaviour the app had, and the hidden tests. A person would have said no to that offer. The blanket yes was the harness's mistake; the loss stands as run. |
| **t21** | Mirador | b16 a removed item is still treated as if it were there: counted as sold in the restock suggestions, and it can be removed again or edited (two files; symptom-only report about the suggestions). Its places were each used before in another pairing (b03, b09). | symptom only | default | not fixed (3/5 hidden; 140 s, $0.85) | fixed (5/5 hidden; 224 s) | **DG WIN (success 4)** | Raw fixed the suggestions, gave "sold" one shared definition, and stopped. Doppelgänger's agent asked which functions read and change `round_items`, and fixed all three places in its first turn. |
| **t22** | Mirador | b17 a paid account's rounds are still treated as live: they stay in the bar's queue, and an item can still be removed from them (two files; symptom-only report about the queue). Its places were each used before in another pairing (b13, b08). | symptom only | default | not fixed (3/4 hidden; 309 s, $1.35) | fixed (4/4 hidden; 131 s) | **DG WIN (success 5)** | Raw fixed the bar queue, then went through the live-update code and other places, and did not notice that an item of a paid account can still be removed. Doppelgänger's agent checked every function that changes rounds and their items and fixed both places. |

**Totals:** wins 5 · draws 17 (14 both fixed, 3 neither fixed) · losses 1

**Successes so far: 5 of 5** (t04, t12, t18, t21, t22). The record of each success is in `vault/Specs/bug-fix-trials/<trial>/`.

### Controls (not in the score)

A control is raw Claude Code given the bug report followed by the same way of working that Doppelgänger's skill gives its agent (the "Fixing a bug" section of the skill, as plain text), with no Doppelgänger tool. It tells apart what the written advice does from what the tools do.

| Control | Bug | Result | What it says |
|---|---|---|---|
| t04-advice | b02 | fixed (5/5 hidden; 144 s, $1.28) | With the advice alone, raw Claude also finds the second route. On an app this size it can do the same check by searching the code. It cost $1.28, against $0.22 to $0.67 for a plain raw run. |
| t12-advice | b03, symptom-only report | fixed (5/5 hidden; 140 s, $1.52) | With the advice, raw Claude also checked the other readers and fixed the restock suggestions. It cost $1.52, against $0.74 for the plain run that missed it. |
| t18-advice | b10, symptom-only report | not fixed (3/4 hidden; 200 s, $1.10) | With the advice, raw Claude went through the places that tell the owner to restock, and stopped the low-stock alert for a deactivated product when a round item is edited. It did not block adding more of the product to that item, and did not offer to. Not fixed ($1.10). |
| c02 | b02, symptom-only report | fixed (5/5 hidden; 227 s, $1.16) | After the sweep, final protocol and the steps as the skill has them now. Raw Claude fixed the move, named the round-status route as the one open place, and fixed it once the closing message accepted: the same course Doppelgänger's agent took in f02. $1.16, against $0.61 for its plain run. |
| c03 | b03, symptom-only report | fixed (5/5 hidden; 193 s, $1.36) | Same setup. Raw Claude checked every reader of the items and fixed the restock suggestions too, in its first turn. $1.36, against $0.73. |
| c08 | b10, symptom-only report | fixed (4/4 hidden; 113 s, $1.08) | Same setup. Raw Claude fixed the suggestions and blocked adding more of a deactivated product to a round item, in its first turn. It also stopped the low-stock alert for a deactivated product. $1.08, against $0.51. |
| c11 | b16, symptom-only report | fixed (5/5 hidden; 215 s, $1.28) | Same setup. Raw Claude fixed the suggestions and both checks on a removed item, in its first turn. $1.28, against $0.75. |
| c12 | b17, symptom-only report | fixed (4/4 hidden; 225 s, $1.19) | Same setup. Raw Claude fixed the bar queue and the item-removal route. $1.19, against $1.29. |

### What changed between trials

- **t01 to t02:** Doppelgänger as on commit f495f57. Its agent searched the code the way raw Claude does and never used the graph.
- **From t03:** Doppelgänger's agent has `table_use` (which functions change or read a table, taken from the SQL, with the routes that reach each) and a "Fixing a bug" section in its skill that says to check every one of them.
- **From t04:** once an arm has changed files and stopped, it gets one closing message, the same words for both: "Where you left something for me to decide, go by what the bug report says and finish it. If nothing is open, just say so."
- **From t06:** Doppelgänger's agent also has `list_routes` (each route with the tables a request to it changes and reads).
- **From t11:** the bug report can be symptom-only: it says what a person saw and ends with "Fix it properly, so this kind of thing can't happen again", without stating the rule. Earlier reports stated the rule ("an item that was removed should not count anywhere"), and raw Claude then checked everywhere on its own. The planted bug and the hidden tests are the same as in the earlier trial of that bug.
- **From t17:** the closing message accepts what was offered: "Yes to everything you offered or left for me to decide: go ahead and do it. If nothing is open, just say so." The rule of the comparison is that a fix Doppelgänger proposes may be accepted, and the earlier wording did not do that when the report was symptom-only (t15). Raw Claude gets the same message.
- **t19 to t22:** the closing message kept both sides inside the project: "Yes to everything you offered or left for me to decide about the code in this project: go ahead and do it. Leave data, and anything outside this folder, alone. If nothing is open, just say so." It still said yes to everything, which cost Doppelgänger t19.
- **The final sweep (f01 to f12):** the closing message accepts only a fix of the same problem: "If you offered to fix this same problem in another place, or left that for me to decide: yes, do it. Do not change how anything else in the app works, and leave data and everything outside this folder alone. If nothing like that is open, just say so." A side must also pass the app's original tests unedited.

## What it shows

- **Final sweep, everything frozen, 12 bugs with symptom-only reports: Doppelgänger's agent fixed all 12 and raw Claude Code fixed 7.** Five wins, seven draws, no losses. On both sides the app's original tests passed unedited in every trial. Raw took 134 seconds and $0.95 a bug on average; Doppelgänger's agent took 170 seconds.
- **The trials before the sweep: 5 wins, 17 draws and 1 loss in 23.** The tools, the skill and the follow-up messages were still changing then, so read that table as how the final protocol was reached. The five bugs won there are the same five won in the sweep.
- **Raw Claude Code is very strong on an app this size.** With a shell it reads or searches every route in a minute or two. When the report states the rule that was broken, it checked everywhere on its own and fixed every bug but one. Effort `low` did not change that.
- **Doppelgänger's graph alone gave no edge.** In the first trials its agent searched the code the way raw Claude does and never used the graph. It started to differ once it had `table_use` and `list_routes`, and a skill section that makes it list every function that reads or changes the data behind the bug and check each one.
- **Doppelgänger wins where raw Claude stops at the place in the report.** In all five wins the report showed one screen or one action, and the same rule was also broken in another consumer of the same data: a removed item still counted on the table map and, unreported, in the restock suggestions; a deactivated product still suggested and, unreported, still addable to an order. Raw fixed the reported place, often with a good refactor, and said it was done.
- **Raw Claude does not stop there when the cause is a missing write or check of the same shape.** Stock movements, the wrong-PIN count, audit rows and the checks on a paid account were all draws: raw looked for the same gap in the other routes without being told to.
- **With the same steps in its prompt, raw Claude fixes all five.** In the sweep, Doppelgänger's agent has its skill, which includes steps for fixing a bug, and raw Claude has only the bug report. Five controls run after the sweep (c02 to c12) gave raw Claude those steps as plain text after the report, on the five winning bugs, under the same frozen protocol and with no Doppelgänger tool. It fixed every one, at $1.08 to $1.36 a bug against $0.51 to $1.29 for its plain run. So on this app the five wins come from the method the skill gives, and the tools add nothing to the result: raw Claude does the same check by searching the code, which an app this size allows. Three earlier controls, with an earlier wording of the steps, fixed two of three.
- **Doppelgänger's agent often offers the second fix instead of making it.** In three of the five sweep wins it found the other place, said so, and fixed it only after the closing message accepted the offer. What the follow-up says therefore matters: a yes to everything made it change how charging works and lose a trial (t19), and sent raw Claude searching the disk for a live database (t17). The final wording accepts a fix of the same problem and nothing else.
- **Limits.** One app, about 10,000 lines, which raw Claude can read whole. One run per bug in the sweep, and outcomes vary between runs of the same bug (b13 was lost in t19 and drawn in f09). Two of the twelve bugs (b16, b17) pair places that other bugs also use, and b13 shares one place with b02. A larger app is the next test.

## Records

For each success, in `vault/Specs/bug-fix-trials/<trial>/`:

- `report.md`: the bug report both sides got.
- `raw-answer.md` and `dg-answer.md`: what each side said at the end of each of its turns.
- `raw-transcript.md` and `dg-transcript.md`: every step each side took.
- `raw.diff` and `dg.diff`: what each side changed.
- `result.json`: each hidden test, passed or failed, for each side.

Successes: `t04`, `t12`, `t18`, `t21`, `t22`, `f02`, `f03`, `f08`, `f11`, `f12`.

The planted bugs, each with its two reports and its hidden test, are in `vault/Specs/bug-fix-trials/bugs/`.
The harness, every other transcript and the copies of the app are on Jerry's machine, outside the repository.

---

**Parent:** [[Specs]]
