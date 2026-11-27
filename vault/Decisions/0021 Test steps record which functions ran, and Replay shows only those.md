---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0021 Test steps record which functions ran, and Replay shows only those

## Context

Each step of a test should be replayable as data flowing through the code. There were two ways to
draw it: every function the route can run, or only the functions that actually ran. They differ
whenever a request stops early. T002 sends an empty title, and the route answers 400 before the
service or the database is called. Showing what actually ran was chosen on 2026-11-03.

## Decision

- **Node loads a recorder into the test process.** When Doppelgänger runs the mini-app's tests, it
  starts them with `--import` of `doppelganger_util/adapters/src/stock/stepRecorder.ts`, so the recorder is
  in place before any of the app's code. The app does not change.
- **The recorder uses V8's own coverage counters.** The mini-app's test helper passes each step
  through `globalThis.__doppelgangerRecordStep`. The recorder resets the counters before the step,
  reads them after it, and maps each function that ran back to its source line through the source
  map that Vitest's transform adds.
- **The runner turns those lines into graph nodes,** each line credited to the innermost node around
  it, with how many times it ran, and adds them to the step's actual response.
- **Replay** sends a dot through the graph along the functions that ran: forward along `calls` and
  `next`, back on returns. Each function lights up as the dot reaches it. Functions on the route
  that did not run stay grey. A banner shows the request, the order in words, and what came back.
- **The order comes from the graph's edges** between the functions that ran. The recording says
  which functions ran and how often, not when.
- **Without the recorder,** as when running `npm test` directly, steps simply run.

## Alternatives considered

- **Every function the route can run.** Not taken. T002 would appear to pass through `createTodo` and
  `insertTodo`, which never ran.
- **Adding tracing code to the app.** Not taken. The app would have to change.
- **Watching requests with a proxy.** Not taken. It sees routes, not functions.

## Consequences

- Recorded on the toy app:
  - **T002** stops at the `POST /todos` handler.
  - **T001's new usernames** go down to `insertUser`.
  - **Logging in as alice,** who already exists, stops at `findUserByUsername`.
- The server package depends on `@jridgewell/trace-mapping` to read the source maps.
- Unit tests cannot be replayed yet ([[Replay unit tests]]).
- In the Workstation's layout an edge can pass behind another box, so the banner spells the order
  out in words.

---

**Parent:** [[Decisions]]
