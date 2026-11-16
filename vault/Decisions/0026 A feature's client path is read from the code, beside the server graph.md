---
type: decision
status: proposed
updated: 2026-11-14
decided-by: luke
---

# 0026 A feature's client path is read from the code, beside the server graph

## Context

The graph holds only server code ([[0010 Backend first, frontend and decode deferred]]). So a
feature that stays in the app showed nothing: Open stats and Log out in the to-do app, and every
button in an app built in Doppelgänger, which has no server
([[0024 Apps are started in Doppelganger, written from templates and read back from code]]). This
was open question 5 in [[Graph and Feature Spec]]. The route finder already walked this code, from a
button's handler through calls, props, context and state, to find the requests. It only kept the
routes.

## Decision

- **Each feature gets a client path**: the code its triggers run in the app, recorded by the route
  finder as it walks (`doppelganger_util/extractor/src/routes.ts`). It is computed from the code
  every time and never stored, like routes ([[0018 Routes and tables are read from the code, never stored]]).
  It is the `client` field on a feature (`ClientPath` in `doppelganger_util/extractor/src/schema.ts`).
- **Six node kinds:** `event` (what the person does: the interaction, where the path starts),
  `function`, `state` (a `useState` value it sets), `effect` (a hook that runs because that state
  changed), `navigate` (`navigation.navigate('Name')`) and `request` (a call to the server).
- **Five edge kinds:** `calls`, `sets`, `runs`, `navigates`, `requests`.
- **A request joins the server graph.** In the Workstation, each request gets a wire to the server
  handler that serves its route. So a feature shows one path from the button to the database.
- **`graph.json` does not change.** The process graph is still server-only (0008, 0010), and the
  Stack Overview and the extractor tests are unchanged. Client code appears only inside a
  feature, in an **app** frame beside the server's package frames.
- **A button is also named from fixed text nested inside it**
  (`<Pressable><Text>Today</Text></Pressable>`), checked after every other way of naming it, so
  no existing feature's key changes.

## Alternatives considered

- **Client functions as process nodes in `graph.json`.** Not taken. It changes the schema the
  encode side works on, and it needs a React extractor of its own. Per-feature paths answer what
  the Workstation needs: what a button runs.
- **A second walker for client code.** Not taken. The route finder already follows props, context
  and state. Recording its walk keeps one answer to "what does this button reach".

## Consequences

- Open stats now shows that it opens the Stats screen, and Log out shows that it clears the token,
  which runs the effect that would load the list but stops at its guard.
- Clicking a client node does nothing yet: the Inspector shows only server processes.
- Replay still lights only server functions, because test runs record server code only.
- Revisit if the team wants client code in `graph.json`, for example for the Stack Overview or
  for evals over the whole app.

---

**Parent:** [[Decisions]]
