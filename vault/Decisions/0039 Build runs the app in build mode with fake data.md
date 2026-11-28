---
type: decision
status: proposed
updated: 2026-11-25
decided-by: luke
---

# 0039 Build runs the app in build mode with fake data

## Context

Build's phone runs the real app. Luke, 2026-11-25: to see the screens past a login, you have to
use the app, so the login screen stands between you and the rest of the design. The to-do app
registers My todos and Stats only once someone has logged in against the real server. Build is for
designing, so it should show every screen straight away, with fake data.

[[0033 Build designs proposed screens, and only the agent writes code]] keeps Doppelgänger from
reading an app's code for anything it can't read the same way in every project. Faking an app's
data from outside, from the server's route types, would mean reading each app's types. It would
also still leave the login screen in the way.

## Decision

- **Build loads the app with `?doppelganger=build`.** The Workstation's phone loads it without
  the flag, so it keeps running against the real server. Doppelgänger only sets the flag, and
  reads nothing from the app's code to do it.
- **Build mode is a convention in every app**, from `doppelganger_util/templates/project`:
  - `mobile/src/buildMode.ts` exports `BUILD_MODE`, true when the page's address has the flag.
  - **Every screen is registered** in build mode, whatever state the app is in, so Build can show
    any screen. The screens behind a gate ([[0038 Build shows gates and scopes as areas]]) are
    there as if the gate holds.
  - **The app starts as a fake signed-in user**, or with whatever else its gates need.
  - **`request()` in `mobile/src/api/client.ts` answers from `mobile/src/api/fake.ts`** instead
    of the server. That file holds fake records in memory, and fake handlers for each route
    (`'GET /todos'`). Changes made while designing stay until the page reloads, and nothing
    reaches the real server or its database.
  - A route with no fake fails with a message naming the route and `fake.ts`.
- **The agent keeps the fakes up to date as it builds.** When it adds a server route, it adds a
  fake for it. When a screen sits behind a gate, the navigator still registers it in build mode.
  The skill and the hand-off both say so.
- **The to-do app follows the convention**, as the example: a fake user, Sam, with a few to-dos.

## Alternatives considered

- **A fake server in Doppelgänger, with data made up from the server's route types.** Not taken.
  - It reads each app's types, which is against 0033.
  - The data would be generic filler.
  - It still leaves the login screen in the way.
- **Fakes as a second API client with the same functions, kept in step by TypeScript.** Not taken
  for now. The extractor follows the to-do app's calls from its screens through `client.ts` to the
  server routes, and swapping clients would change those imports. The fakes are matched by route
  instead, and a missing one fails loudly.
- **Build signs in with a test account on the real server.** Not taken. A proposed design often
  has no server code yet, and it would write to the real database.

## Consequences

- Build shows every screen at once, with data, and designing never touches the real database.
- The fakes are only as good as the agent and people keep them. A route with no fake fails in
  Build, with a message saying where to add it.
- Build shows the fake data, not the real data. The Workstation is where the app runs for real.
- An app made before this convention behaves as it did, until its build mode is added.
- Not yet: editing the fake data from Build, and fake data that follows the data items
  ([[0037 Build records the data each screen needs and provides]]).

---

**Parent:** [[Decisions]]
