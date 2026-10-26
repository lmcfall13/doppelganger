---
type: decision
status: accepted
updated: 2026-10-26
decided-by: luke
---

# 0008 Graph editor is Electron React and React Flow

## Context

Decode needs a node editor people can build a graph in. The apps it builds are React and
Node ([[0002 Toy app stack is React Native and Node]]). Luke set three product requirements on
2026-10-26 that the editor has to carry:

- **Typed, color-coded nodes and pins**, so a node's kind reads at a glance. The palette is open.
- **Execution wires as their own, larger connector** in the node's top rows, as in Unreal
  Engine Blueprints, apart from data wires.
- **Scaffold nodes**, placed before any code exists under them, and a **prototype vs.
  production** mode: in prototype mode the agent writes the code under scaffolds, in production
  mode the user does.

The Figma file *CS329 Designs* is a mockup for inspiration, not the spec.

## Decision

- **The editor is a desktop app: Electron, React and TypeScript, with React Flow
  (`@xyflow/react`) for the canvas.** It lives in `packages/editor`.
- **Electron's main process owns everything that touches the machine:** files, and later the
  agent and the generated app's processes. The renderer is sandboxed and reaches it only
  through `packages/editor/src/preload/index.ts`.
- **A graph is a plain JSON file** (`packages/editor/src/renderer/src/graph/file.ts`). It stores
  meaning only, with no colors or wire styling, so it diffs cleanly and a palette change never
  touches a file.
- **The editor's schema stays local** in `packages/editor/src/renderer/src/graph/schema.ts` until
  the team settles the shared schema (open decision 3). Then it moves to `packages/schema`.

## Alternatives considered

- **Tauri.** It uses the same React Flow UI in a smaller app, but its back end is Rust, so the
  agent would run as a separate Node process. That means two languages and nothing gained for
  the course.
- **A local web app** (browser plus a Node server). It is the quickest start, but production
  mode needs real file editing and the live preview needs child processes, which a browser
  cannot do. The renderer still runs alone in a browser (`npm run dev:web`) for quick checks.
- **A native app (Swift and so on).** We would rebuild the canvas from scratch, in a language
  none of the generated code uses.

## Consequences

- One language across the editor, the schema and the generated apps.
- Production mode can embed Monaco, the VS Code editor, next to the graph. Prototype mode can run
  the generated app and show it live.
- Electron ships its own Chromium: about 100–200 MB per install. That is acceptable for a class
  project.
- The editor's React version must match the toy app's (19.2.3). If they differ, npm installs two
  copies and React Flow crashes with "Invalid hook call". Revisit if the toy app upgrades React.

---

**Parent:** [[Decisions]]
