---
type: map
status: active
updated: 2026-10-26
---

# Decisions

**One file per choice someone could reasonably undo.** This is how an agent learns that something
was deliberate before it "fixes" it. Make one from `Templates/Decision Template.md`, number it,
and add it to the list below in the same edit.

`status` is `proposed`, `accepted`, or `superseded`. When a decision is superseded, link to the
one that replaced it. Never delete it.

## Decisions

- [[0001 Team vault lives in the repo]]: `proposed`. The team's notes and task board are an
  Obsidian vault in `vault/`, with one file per task.
- [[0002 Toy app stack is React Native and Node]]: `accepted`. The toy app is a React Native
  client and a Node.js server.
- [[0003 Toy app setup]]: `accepted`. Expo with a web target, React Navigation (not Expo
  Router), Express, an in-memory store, TypeScript, and code before graph.
- [[0004 Work splits into encode and decode pairs]]: `accepted`. Luke and Urja on decode
  (graph → code), Tim and Jerry on encode (code → graph), the toy app as the shared baseline.
- [[0005 Decode work does not read the toy app code]]: `accepted`. The graph → code side may use
  the app's screens, never its code.
- [[0006 Level 1 is app states and Level 2 is transition logic]]: `accepted`. For decode, Level 1
  is the app's screens and Level 2 is the node graph between two of them.
- [[0007 Level 2 nodes target screen elements]]: `accepted`. Nodes point at what the user sees,
  for example `My todos › list`. Each element declares its state binding once, on its screen.
- [[0008 Graph editor is Electron React and React Flow]]: `accepted`. The decode editor is a
  desktop app in `packages/editor`, with typed pins, Blueprints-style exec pins and scaffold nodes.
- [[0009 The graph is split into App Server and Database sections]]: `accepted`. Every node has a
  section, shown as a lane. Screens sit on the graph, and clicking an element traces its flow.
- [[0010 Nodes come from a catalog with fixed pins]]: `accepted`. Every logic node is a catalog
  definition with fixed pins, settings such as a request's method, and a family color.

---

**Parent:** [[Doppelganger]]
