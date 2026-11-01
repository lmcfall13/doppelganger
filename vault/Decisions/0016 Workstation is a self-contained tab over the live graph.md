---
type: decision
status: proposed
updated: 2026-10-31
decided-by: urja
---

# 0016 Workstation is a self-contained tab over the live graph

## Context

[[0014 Stack Overview is a collapsible React Flow page]] left the Workstation tab disabled until
it was designed. Urja built a Workstation prototype separately, with a phone app pane, trace
animation, tests and constraints, on its own static graph file.

## Decision

- **The Workstation is the second tab of `doppelganger_util/web`.** `App.tsx` passes it the same
  graph `useGraph` gives Stack Overview. It never reads a graph file of its own.
- **Its code stays in `doppelganger_util/web/src/workstation/`.** Its CSS classes start with
  `ws-` and sit under one `.ws-root` element, so it shares no styles with Stack Overview.
- **A feature is computed from the graph** ([[0009 Features are an entry plus its reachable set]]):
  `featureNodes` in `workstation/feature.ts`. A trace only steps along real `calls` and `next`
  edges.
- **The phone pane is linked to the graph by entry strings** (`PATCH /todos/:id`), matched against
  a handler's `entry`. It needs no frontend nodes, so it does not depend on the deferred frontend
  mapping ([[0010 Backend first, frontend and decode deferred]]).
- **Requests are answered by `workstation/mockBackend.ts`** for now, not the toy server.
- **Constraints and tests are data keyed by node ID** in `workstation/features.data.ts`, never
  graph nodes.
- **Layout is its own column layout** (`workstation/layout.ts`), not ELK, behind one function so
  it can be swapped.
- **The Composer is the page's first screen** ("What do you want to build today?" and the build
  animation, `workstation/composer/`). The top bar shows only the wordmark on it; the tabs and Exit
  appear once a tab is open. "Open the current project" skips to Stack Overview, Skip during the
  build and Open Workstation after it land on the Workstation tab, and Exit comes back. It shows again on every page load. Its counts come from
  the live graph and `features.data.ts`. It does not build anything: the app it shows is always
  the toy app.
- **The Composer has its own quiet palette**: warm paper (`#f7f6f2`) and ink (`#141413`) in light
  mode, near-black and off-white in dark mode, no accent colour. The headline and build titles are
  set in Instrument Serif, loaded next to IBM Plex in `doppelganger_util/web/index.html`. The top
  bar's live status is commented out in `App.tsx` on every screen. A plainer version on
  `styles.css` tokens and a rainbow-glow version were both tried and dropped.
- **Panes can be closed, as in an editor.** On the Workstation tab, three top bar toggles hide the
  phone preview, the graph and the bottom panel; the last open one can't be closed. They and the
  agent have Cursor's shortcuts where a browser allows them (⌘B, ⌘J, ⌘I; ⌘E for the graph,
  since ⌥⌘J opens Chrome's console), shown in each tooltip. The bottom
  panel also has its own ×, and with the graph closed it runs along the bottom under the phone. Hidden panes
  stay mounted, so the phone keeps its signed-in state. The graph refits whenever its canvas
  changes size, and the feature bar drops its label when the canvas is narrow. Path only sits next
  to the zoom controls, not in the feature bar, so the features keep one row.
- **The agent opens as a side panel** (`workstation/chat/`), from an icon left of Exit on both
  tabs. The UI calls it the agent, not chat, because it makes edits rather than just talking. It pushes the page over rather than covering it. It is not connected to an agent
  yet: every message gets the same reply saying nothing changed.

## Alternatives considered

- **Keep the prototype's own `graph.json`.** Not taken. Two graph files drift apart, and the
  committed graph is checked by a test.
- **Share Stack Overview's components and `styles.css`.** Not taken yet. Editing those files would
  collide with other branches working on Stack Overview.
- **Show the Composer only inside the Workstation tab.** Tried first, then dropped: the Composer is
  meant to be the tool's front door, not a step inside one tab.
- **Keep the tabs visible on the Composer.** Tried, then dropped: the first screen should be just
  the prompt. "Open the current project" still gets to Stack Overview in one click.
- **Chat as an overlay or a modal.** Not taken. It would cover the graph the edit is about.

## Consequences

- The tab updates live when the toy server changes, with no extra work.
- **The page no longer opens on Stack Overview.** That changes what everyone sees first on
  `http://localhost:4000`, so this decision stays `proposed` until the team agrees. Undoing it is
  one line in `App.tsx`: start `tab` at `'stack'` instead of `null`.
- Constraints and tests use a provisional format. Revisit when
  [[Define the feature annotation format]] is done.
- Revisit the mock backend when the phone pane should call `examples/todo-app/server` itself.
- Revisit the separate layout and styles once the two tabs should look the same.
- The chat panel needs a backend before it does anything; the reply text in `ChatPanel.tsx` is
  the placeholder to replace.

---

**Parent:** [[Decisions]]
