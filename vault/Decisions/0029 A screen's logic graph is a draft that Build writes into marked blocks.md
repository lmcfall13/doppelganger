---
type: decision
status: proposed
updated: 2026-11-14
decided-by: luke
---

# 0029 A screen's logic graph is a draft that Build writes into marked blocks

## Context

The final project is building apps with the graph. Level 1 (screens and links) could already be
built ([[0026 Apps are started in Doppelganger, written from templates and read back from code]]),
and a feature's client path could be read back from code
([[0028 A feature's client path is read from the code, beside the server graph]]). What was missing
was level 2: drawing what happens on a screen and getting code from it. Luke's design direction
puts typed nodes, Unreal-style execution pins and scaffold nodes at the centre, with a prototype
mode where agents do the heavy lifting.

## Decision

- **Each screen of a built app has a logic graph.** It is drawn with typed nodes and execution
  wires: the large pins in each node's header, as in Unreal Blueprints. It is reached today from
  **Start building it** on a button that isn't built yet.
- **Build is for designing screens; the Workstation is for the code behind them** (Luke,
  2026-11-15). Double-clicking a screen on the Build tab, or **See its code in the Workstation** in
  its panel, opens the Workstation on that screen. Its graph shows the client path of every button
  on the screen, merged, with the server code they reach. Inspecting one button narrows the graph
  to it, and × on the screen banner clears the screen. Double-click no longer opens the logic graph
  on Build. Luke found that page wasn't working for him.
- **In a built app's Workstation the phone always inspects.** Every click inspects, and none
  reaches the app, so nobody taps through it. A screen picker chooses what the phone shows. It is
  tied to the screen focus, so picking a screen also shows its code, and a screen double-clicked
  on Build opens in the phone. The template's `App.tsx` exposes `window.__doppelganger.show(name)`
  for this; the three existing apps' unchanged `App.tsx` were updated to it. The to-do app keeps
  the Inspect switch, because it can only be reached by logging in through its UI.
- **Build has an inspector on the right** (`doppelganger_util/web/src/builder/ScreenInspector.tsx`).
  For the selected screen it shows its title, route name and file, its buttons (and how many
  aren't built), its state, which screens it opens and which open it, and a link to its code in
  the Workstation. With nothing selected it shows the app. The agent prompt for the selected screen
  stays docked under the screen map, apart from the inspector (Luke, 2026-11-15). The inspector's
  name and description are editable ([[0030 A screen's description is its purpose, and a person's edit is the truth]]).
- **Linking screens is visual on Build.** Each screen has a labelled ⊕ link pin. While a link is
  dragged, every other screen shows it can take it, and dropping anywhere on a screen links it.
  Dropping on empty space asks for a name and makes a new screen already linked. A screen nothing
  opens is outlined as *not linked yet*. The inspector can also add links in either direction,
  and Add screen links a new screen from the selected one.
- **The map reads as a tree** (`doppelganger_util/web/src/builder/mapLayout.ts`). It runs left
  to right. Each screen hangs one column to the right of the first screen that opens it, so that
  link is as short as the gap between columns, and a screen sits level with the middle of the
  screens it opens. Branches pack as close as they can with a fixed gap between cards. Screens
  nothing opens start trees of their own below. Every other link is routed orthogonally down the
  gaps between columns and across them between cards, so none crosses one. ELK, which lays out
  the Stack Overview ([[0014 Stack Overview is a collapsible React Flow page]]), was tried first
  and dropped here: it did not centre a screen on the screens it opens, so the map read as
  scattered.
  Cards stay where the layout puts them. A **return link** (`flow.ts`) goes to a screen no
  further from the start, such as Back or Home. It is muted and dashed, and it has a pair of pins of
  its own lower down the cards. It leaves from the left of its screen and arrives on the right of
  the screen it returns to, so it never lies on top of the forward link it mirrors (Luke,
  2026-11-15).
- **A line runs from each button in the phone to its node beside it**
  (`doppelganger_util/web/src/workstation/ButtonLinks.tsx`), in the Workstation only: to the
  button's event node in the code graph. A button is matched the way Inspect matches it, and gets
  no line when two buttons can't be told apart. Build has no such lines; they crossed the screen
  map and confused it (Luke, 2026-11-15).
- **The Workstation opens on a screen, showing every button's code.** That is the screen selected
  on Build, else the one it last had, else the first. Coming back on the same screen finds it as
  it was left: the open feature, Show all and the selected node. The Workstation stays loaded
  between tabs for this. Another screen starts fresh.
  Everything in it is read from the code. Selecting a screen on Build also shows it in Build's phone, through the
  same `window.__doppelganger.show` hook.
- **Five node kinds for the prototype** (`LogicNode` in `doppelganger_util/extractor/src/schema.ts`):
  - **Button:** an element that starts a flow.
  - **Set state:** add 1, subtract 1, toggle, or set to a text.
  - **Show state:** an element that shows a value.
  - **Go to screen.**
  - **Scaffold:** a step described in words, with no code yet.
- **The graph is a draft until Build.** It is saved in `apps/<slug>/.doppelganger/drafts/<Screen>.json`.
  After a build, the code is the truth, and the panel under the graph reads the screen back from
  its code. Read-back uses the client path, so a person can see the build did what they drew.
- **Build writes from templates, then the agent fills in the scaffolds**
  (`doppelganger_util/server/src/logic.ts`, `buildScreen` in `builtApps.ts`):
  - Doppelgänger owns two marked blocks in the screen. One is in the component's body: the state
    and one handler per button, running each wired step top to bottom. The other is in the JSX:
    the buttons and shown values. Each Build rewrites only these blocks, so code anywhere else
    survives.
  - A scaffold becomes a function stub outside the block, named from its description and marked
    `// Doppelgänger scaffold: …`. It is written once. The agent
    ([[0027 The agent writes a screen through the Claude Code CLI]]) then writes the body of each
    stub that is still empty. Later builds keep what it wrote.

- **A button that isn't built yet leads to building it.** In the Workstation of a built app:
  - Inspecting a button that runs no code (no onPress, or one that does nothing) offers
    **Start building it**. That opens its screen's logic graph with the button placed as a
    *Button on the screen*. Build then wires that button's onPress instead of adding a new one.
  - A button that opens a screen the app doesn't have offers **Create <Screen> and build it**.

## Alternatives considered

- **The graph regenerates the code on every change.** Not taken. Hand edits and agent edits would
  be overwritten.
- **The agent writes the whole screen from the graph.** Not taken. It is slower and less
  predictable for the nodes a template can write exactly.
- **Reviving the Electron editor on `Luke-protov1`.** Not taken for now. Its catalog and pin rules
  are the model for these nodes, but the logic graph lives next to the live phone in the page.

## Consequences

- The first prototype worked end to end on 2026-11-14 (a counter: Button → Set state → Scaffold →
  Go to screen). The agent wrote the scaffold in one run, the result typechecked, and the read-back
  matched the drawing.
- **Data does not flow along wires yet.** Steps run in order, but a scaffold that reads state sees
  the value from before the button was pressed: React state updates after the handler. Data pins,
  as in the old editor, are the fix.
- Removing a scaffold node from the graph leaves its function in the code. Nothing calls it.
- The read-back is a list of paths, not a graph drawn over the draft. Drawing what was built over
  what was drawn is the next step for comparing the two.

---

**Parent:** [[Decisions]]
