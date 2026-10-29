---
type: map
status: active
updated: 2026-10-26
---

# Decisions

**One file per choice someone could reasonably undo.** This is how an agent learns that something
was deliberate before it "fixes" it. Make one from `Templates/Decision Template.md`, number it,
and add it to the list below in the same edit.

`status` is `proposed` or `accepted`. **When a decision stops being true, delete it.** The decision
that replaces it says what it replaced. Git history keeps the old text. Numbers are never reused,
so a gap in the list is a deleted decision.

## Decisions

- [[0001 Team vault lives in the repo]]: `proposed`. The team's notes and task board are an
  Obsidian vault in `vault/`, with one file per task.
- [[0002 Toy app stack is React Native and Node]]: `accepted`. The toy app is a React Native
  client and a Node.js server.
- [[0003 Toy app setup]]: `accepted`. Expo with a web target, React Navigation (not Expo
  Router), Express, a `Store` interface, TypeScript, and code before graph.
- [[0008 Graph schema v0]]: `accepted`. One node kind (`process`), two edge kinds (`calls`,
  `next`). Containers are attributes. Collapse levels are repository → package → directory →
  owner → process, and `file` is an attribute.
- [[0009 Features are an entry plus its reachable set]]: `accepted`. Features, data and the graph
  are separate layers. A feature's nodes are its entry plus everything reachable from it. Outcome
  paths are agent-annotated.
- [[0010 Backend first, frontend and decode deferred]]: `accepted`. Replaces the encode/decode
  split (0004) and decode's levels (0005–0007), which were deleted.
- [[0011 The toy app stores data in SQLite]]: `accepted`. `node:sqlite` behind the existing
  `Store` interface, inside the server package, with literal SQL.
- [[0012 The tool is TypeScript-only, built on ts-morph]]: `accepted`. The extractor reads
  TypeScript and Express only, and writes `doppelganger_util/graph.json`, which is committed.
- [[0013 The graph file is the source of truth, served and watched on port 4000]]: `accepted`.
  Agents read `graph.json`. The graph server re-extracts on change and pushes it over SSE.
- [[0014 Stack Overview is a collapsible React Flow page]]: `accepted`. React Flow and ELK,
  collapsing by the levels in 0008, colored by role. Workstation comes later.
- [[0015 Library entries are what its API files export]]: `proposed`. For a library target, what
  its API files export are entries with role `api`, and `request` means reachable from an entry.

---

**Parent:** [[Doppelganger]]
