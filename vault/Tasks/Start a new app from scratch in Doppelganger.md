---
type: task
status: review
owner: luke
lane:
week: 2026-W46
due:
blocked_by: []
pr:
updated: 2026-11-20
---

# Start a new app from scratch in Doppelganger

**Why:** the final project is building apps with the graph. This is the first step: start an app
inside Doppelgänger and build its first screens there
(0026, since replaced by [[0031 Projects are folders in projects, one open at a time, with the same layout]]).

**Done when:** from the "New app" tab, a person can describe an app, choose its first screens and
build it; the app's folder appears under `apps/`, the app runs in the phone, and adding a screen or
drawing a link on the Build tab changes the running app. `npm run dg:test` passes.

## Notes

- **2026-11-14:** Built on branch `Luke-new-app`. Tried by hand in the browser pane: made a habit
  tracker with Home, Today and Habit details; linked Home → Today → Habit details; added Settings;
  tapped through the links in the phone; switched to the to-do app and back. `npm run dg:test`
  passes, and the written app typechecks.
- **2026-11-14, later:** The agent can now write a selected screen through the Claude Code CLI
  (0027, since replaced by [[0033 Build designs proposed screens, and only the agent writes code]]). Tested with a fake agent and a
  fake CLI. The real CLI was reached from the page, but every run failed with "Credit balance is
  too low": on Luke's machine the CLI was signed in to a Stanford org key with no Claude plan.
- **2026-11-14, after Luke signed in again (Stanford enterprise plan):** one real run confirmed.
  Asked Today for a checklist of three habits with a streak count. It took 13 seconds, changed only
  `src/screens/TodayScreen.tsx`, kept its Habit details button and the marker line, and typechecked.
  In the phone, checking all three habits showed "1 day streak".
- **2026-11-14, Workstation:** the Workstation now reads whichever app is open. Checked by hand:
  opened Habit tracker, and the Workstation showed its 3 buttons as features, an empty graph and no
  tests. Inspecting its Today button opened the feature, which says it doesn't reach the server.
  Switching back to the to-do app restored its 6 features, 29 graph nodes and 2 tests.
- **2026-11-14, client path:** a feature now shows the code it runs in the app
  (0028, since replaced by [[0033 Build designs proposed screens, and only the agent writes code]]). Checked by
  hand: Log in shows submit → signIn → `POST /auth/login` into the server, and token → effect →
  `GET /todos`. Habit tracker's habit row shows toggleHabit setting three states. Buttons named
  by nested text (Today, Habit details). No saved feature key changed.
- **2026-11-14, logic graph:** prototype of building with the graph
  (0029, since replaced by [[0033 Build designs proposed screens, and only the agent writes code]]). Checked by
  hand on a Counter app: Button → Set state → Scaffold → Go to screen, built in one click. The agent
  wrote the scaffold, it typechecked, the read-back matched, and tapping the button in the phone
  counted and opened Done.
- **2026-11-14, not-built buttons:** fixed Inspect matching buttons named by their nested text.
  Before the fix, clicking one matched nothing and left the previous feature's graph on screen.
  A button that runs no code, or that opens a missing screen, now offers to start building it
  (0029). Checked by hand: Counter's Start over was wired to go Home, and Invite's missing Friends
  screen was created.
- **2026-11-15, screen code in the Workstation:** double-clicking a screen on Build now opens
  the Workstation on it, with the code behind every button on that screen
  (0029, since replaced by [[0033 Build designs proposed screens, and only the agent writes code]]). Checked by
  hand on Counter's Home: two buttons and their paths.
- **2026-11-20, review:** PR #8 was reviewed and merged into `Jerry`, then reworked there to the
  agreed story ([[Projects and Build Spec]]). Kept: opening one project at a time, the Composer, the
  Build tab's map, inspector and layout, reading screens back from code, the template writers (now
  for the agent), naming a button by its text, and a person's screen description as the truth.
  Not kept: projects outside the repo, writing code on drawing, the CLI writer, the client path,
  the logic graph and the Workstation changes that went with them. Decisions 0031 to 0035 replace
  0026 to 0030. Build's MCP server is now Luke's: [[Wrap the Build tools as an MCP server]].
- **Open (before 2026-11-20):** where the logic graph itself should live now that Build is for design. Start building
  it still opens it on the Build tab.
- **Next:**
  - Data pins, so a scaffold gets the new value instead of the one from before the press.
  - Draw the read-back over the draft, so differences show.
  - Show a client node's code when it is clicked.
  - Agree 0026–0030 with the team.
  - Let the agent fill in the plan step from the description.
  - Lay out the Build tab for a narrow window: below about 700px the graph is pushed off-screen.
  - Save screen positions.

---

**Parent:** [[Tasks]]
