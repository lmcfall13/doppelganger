---
type: decision
status: accepted
updated: 2026-11-03
decided-by: jerry
---

# 0022 The app is served on the page's port so it can be inspected

## Context

Inspecting an object in the app means the page has to see inside the app's frame. Browsers allow
that only when both come from the same origin, meaning the same host and port. The app's dev server
runs on port 8081, and the page on port 4000. A spike on 2026-11-03 showed that serving the app
through port 4000 works, and that the element under the pointer can be traced back to the code.

## Decision

- **The graph server also serves the real app.** `/app/` is the app, with the prefix removed, and
  every path the server does not claim goes to the app's dev server on 8081, including its
  live-reload websocket. The page's own built files moved under `/__dg/` so that every other path
  can belong to the app. The app does not change.
- **Inspecting:** hold Alt (⌥ on a Mac), or switch on Inspect. While inspecting, the page catches
  every pointer, mouse and click event in the frame before the app sees it. The picker opens when
  the pointer is released, because browsers send no click to a disabled button.
- **The element is matched to the code** through what React records about each element in
  development (`__reactFiber$…`): the nearest element with a handler for one of the parsed events,
  then the nearest parsed component above it. Candidates are narrowed by their fixed label or text;
  an object named by its handler or position matches by elimination.
- **The picker lists each action** in words and as code (for example "press" and `onPress`), with
  its feature. Choosing one opens that feature. While a key is held, a box outlines what would be
  picked.

## Alternatives considered

- **Ctrl as the key.** Not taken. On a Mac, Ctrl+click is a right-click, so no click arrives.
- **Adding a script to the app.** Not taken. The app would have to change.
- **Matching by the text on screen only.** Not taken. It fails for unlabeled objects such as the
  todo's toggle row.
- **Leaving the app on its own port.** Not taken. The page could not see inside it.

## Consequences

- Inspecting works only while the app runs in development, because React's record is internal and
  exists only there. `npm run dg` always runs it that way.
- It works only on the page served on port 4000. The dev page on 4001 is a different origin.
- Two identical unlabeled objects in one component are both offered in the picker.

---

**Parent:** [[Decisions]]
