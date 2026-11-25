---
type: decision
status: proposed
updated: 2026-11-24
decided-by: luke
---

# 0037 Build records the data each screen needs and provides

## Context

Build shows which screens exist and the links between them, but not what information moves
between them. Luke, 2026-11-24: on a login flow, Build should show that credentials, a session
and a user profile are what let the home screen show a page for that user. Most of that isn't
passed from one screen to the next. Log in sends the credentials to the server, gets a session
back and keeps it where every screen can read it, and Home uses the session to load the profile.
Labels on links alone would show the wrong story.

[[0033 Build designs proposed screens, and only the agent writes code]] sets Build's rule: it
reads from the code only what it can read the same way for every project, which is which pages
exist. How data moves can't be read that way either.

## Decision

- **Data flow is a set of records** in the one database
  ([[0032 One database holds every project's knowledge, keyed by project]]), schema version 4,
  `doppelganger_util/server/src/dataFlow.ts`:
  - **Data items** (`data_item`): a name a person would use, a kind and one line. The kind is
    `link` (passed when one screen opens another), `app` (kept app-wide) or `server` (loaded from
    the server).
  - **Needs and provides** (`data_use`): a screen needs an item, or provides one.
  - **Wires** (`data_wire`): one screen provides an item to another, which needs it.

  None of them has a status, the same as links.
- **Drawn like Blueprint nodes.** A card's flow pins (links) sit in its header. Below the title,
  each item it needs is a pin on the left and each item it provides is a pin on the right,
  coloured by kind. Wires are curves from a provides pin to a needs pin. A need that nothing
  provides is a hollow pin, flagged. A card is as tall as its rows. A toggle switches between the
  flow alone and the flow with data.
- **Anything a person can draw on Build, the agent can draw too.**
  - Every record has one route in `doppelganger_util/server/src/api/data.ts`, and Build's MCP
    server (`doppelganger_util/mcp-build`) has a tool for each.
  - A test in `mcp-build` fails if a Build route that changes something has no tool. That test
    also added tools for three things only the page could do before: renaming a proposed
    screen, removing a link, and adding an unlisted screen file.
  - Dropping a wire on a node gives it the need, by hand or with `wire_data`.
- **The agent keeps the map true to the code.**
  - The hand-off lists what a screen needs and provides, and where each comes from.
  - The hand-off and the skill both ask the agent to record the items, uses and wires of what
    it builds.
  - Luke expects most of the data map to be drawn by the agent as it builds.

## Alternatives considered

- **Data as labels on links.** Not taken. App-wide and server data don't travel along a link,
  so the login story would read as "Log in passes the profile to Home".
- **Wires matched by item name** (draw one wherever a node provides what another needs). Not
  taken. It's ambiguous when two nodes provide the same item, and it hides what someone chose.
- **Storage nodes on Build** (Device storage, App state, Server, as nodes with the same pins).
  Built and then taken out the same day. Luke, 2026-11-24: storage on Build looked clunky,
  especially the Add storage menu, and where the app keeps data belongs on the Workstation.
  Build shows only screens, and wires run from screen to screen.
- **Reading data flow from the code.** Not taken, for the reason in 0033.

## Consequences

- Build's map can show the data a design needs before any code exists. A need nothing provides
  is visible on the map and in the hand-off.
- The data map is only as true as what people and the agent record.
- Each person's database is local, so a data map isn't shared with teammates. This is the same
  open question as for screens and links ([[Projects and Build Spec]]).
- Not yet: fields inside an item, a record of who added each item, the agent filling in a map
  from code that already exists, and where the app keeps data, which is for the Workstation.
- Fits beside [[0036 Build has a design-only agent, and layouts and comments are records]]: a
  layout's elements could later say which data items they show or collect.

---

**Parent:** [[Decisions]]
