---
type: decision
status: accepted
updated: 2026-10-24
decided-by: luke
---

# 0003 Toy app setup

## Context

[[0002 Toy app stack is React Native and Node]] fixed the stack but left the setup open. Every
choice here was made for the same reason: **the toy app exists so we can build a graph from it**
([[Toy App Spec]]).

## Decision

- **Expo with a web target**, so Playwright can drive the app in a browser.
- **React Navigation, not Expo Router.** Screens are registered explicitly, and `navigate()`
  calls appear in the code as visible edges. Expo Router creates routes from file names, so those
  edges would be implied and invisible to the extractor. Expo's own template instructs agents to
  use Expo Router, and `examples/todo-app/mobile/AGENTS.md` overrides that.
- **Express** with explicit route registration. Coding models also write Express reliably, which
  matters for decode.
- **Storage behind a `Store` interface.** It started as in-memory `Map`s, the smallest option.
  SQLite replaces them as the running store, and the in-memory store stays for tests
  ([[0011 The toy app stores data in SQLite]]).
- **TypeScript in all three packages**, with a `shared/` package for types and `computeStats`.
  This gives the graph real cross-boundary data edges.
- **Code first, graph second.** Luke chose on 2026-10-11 to build the app and then build the graph
  from the code. The spec's "draw the graph first" proposal was not taken.

## Consequences

- One npm workspace at the repo root covers all three packages (`package.json`).
- Getting the client → server edges is the hard part for encode. The client defines one function
  per route in `mobile/src/api/client.ts`, but the link from those functions to the server's routes
  is still only a matching method and path string.

---

**Parent:** [[Decisions]]
