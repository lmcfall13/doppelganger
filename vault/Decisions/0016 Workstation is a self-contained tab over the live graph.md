---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0016 Workstation is a self-contained tab over the live graph

## Context

[[0014 Stack Overview is a collapsible React Flow page]] left the Workstation tab disabled until it
was designed. Urja built the first version (PR #4): a phone preview over a mock backend, trace
animations, tests and constraints written into the page, and a Composer as the page's first
screen. The review on 2026-11-01 kept the tab's structure and its look, and replaced every part that
was not backed by the real app. The rework was built on 2026-11-02 and 2026-11-03.

## Decision

- **The Workstation is the first tab, and the page opens on it.** Stack Overview is second.
- **It works on the real app.** Live preview shows the real mini-app, served from port 4000
  ([[0022 The app is served on the page's port so it can be inspected]]), on its real
  `todo.sqlite`. Its header has only Inspect and Reload app.
- **A feature is opened by inspecting the app.** Hold Alt (⌥ on a Mac), or switch on Inspect, and
  click an object. A picker lists its actions, each with its feature, and choosing one opens it.
  There is no feature list, because it would grow with the app.
- **An open feature shows in three places:**
  - **Under the phone,** a card: its description (Edit, or Describe when there is none), its key
    (Copy), what runs it, its routes and tables, how many tests it has, and any notes (not saved
    yet, gone from the code, requests that could not be read).
  - **In the graph pane,** only its subgraph by default, with a **Show all** switch for the whole
    request graph. Nothing is drawn until a feature is open.
  - **In the bottom panel,** **Tests** shows that feature's tests and **Database** shows only the
    tables it touches, with a switch to show all.
- **The Tests tab groups tests by kind.** Opening a test shows its header: what is given, then each
  step's request with the expected and the actual status and body side by side. Tests run one at a
  time or all together, and results last until the page reloads
  ([[0020 The mini-app owns its tests, written as headers of data]]). Each step that has run has a
  **Replay** ([[0021 Test steps record which functions ran, and Replay shows only those]]).
- **Panels resize.** Bars between the phone and the card, and between the graph and the tests, drag
  up and down. Sizes are remembered in the browser. The top bar's toggles hide panes.
- **The code is in `doppelganger_util/web/src/workstation/`,** with CSS classes starting `ws-` under
  one `.ws-root`. It reads the same live graph as Stack Overview and draws it with its own column
  layout.
- **The agent panel is a placeholder.** It will connect through an MCP server and a skill
  ([[Connect the agent through an MCP and a skill]]).

## Alternatives considered

- **A mock backend and a copy of the app** (the first version). Not kept. The results came from
  hand-written replies, not the app; the mock had passwords and a route the real server lacks.
- **Tests and constraints written into the page** (`features.data.ts`). Not kept. Tests belong to the
  mini-app, and constraints are not designed yet.
- **A feature bar listing every feature.** Dropped. It grows with the app, and inspecting finds the
  feature you mean.
- **The Composer as the first screen.** Dropped until its function is clear.
- **Traces reconstructed from the mock's hints.** Replaced by recorded runs, which show what really
  ran.
- **The agent as an overlay or a modal.** Not taken. It would cover the graph an edit is about.

## Consequences

- Inspecting works only on the page served by `npm run dg`. The dev page on port 4001 is a
  different origin, and the pane says so.
- A stale feature cannot be opened from the page, because nothing in the app triggers it. It still
  appears in `GET /api/features`.
- Front-end polish is open: edges can pass behind boxes in the column layout, and long labels wrap
  ([[Polish the Workstation front end]]).

---

**Parent:** [[Decisions]]
