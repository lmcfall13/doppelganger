---
type: decision
status: accepted
updated: 2026-11-20
decided-by: jerry
---

# 0033 Build designs proposed screens, and only the agent writes code

## Context

Luke's Build tab (PR #8) drew a project's screens and links, and every drawing wrote code at
once: templates for new screens and links, a Claude Code CLI writer for a screen's content, and a
logic graph per screen that Build turned into code. The review on PR #8 set a different story
([[Projects and Build Spec]]): front-end design lives on Build, and the Workstation shows only code
that exists and the agent's proposals over it.

## Decision

- **What is drawn on Build is *proposed*:** a row in `screen` or `screen_link`
  ([[0032 One database holds every project's knowledge, keyed by project]]), and nothing in the code.
- **The code decides which screens are *built*.** A screen is built when the navigator
  (`mobile/src/navigation/RootNavigator.tsx`) registers it as a `<Stack.Screen>`, read by
  `findScreens` in `doppelganger_util/extractor/src/screens.ts`. After every change to the phone
  app, the rows are brought in step: proposed becomes built, and a built one that left the code
  becomes *gone*.
- **Links are records, never read from the code.** A link is a `screen_link` row saying that one
  screen leads to another. A person draws it on Build, or the agent adds it with `propose_link`.
  It has no status. Schema version 3 dropped the links that had been read from the code.
- **The rule: Build parses only what it can read the same way for every project.** That is which
  pages exist. Anything it can't read deterministically for every project isn't parsed, such as
  how one page leads to another or which page opens first. Build lists the pages, and the rest
  is what people and the agent record. A project imported later gets the same: its pages are
  listed, and nothing more.
- **Only the agent writes code,** in the Workstation, after the person approves. Double-clicking a
  built screen opens the Workstation. Double-clicking or building a proposed screen or link sends
  the agent panel a message (`doppelganger_util/server/src/handoff.ts`). The message says:
  - what to build, and the exact route name to register
  - what it is for
  - to choose the part of the graph to work from
    ([[0034 The agent chooses what the graph shows with a scope]]) and propose before writing code
- **A person's description of a screen is the truth;** the agent's is a guess, and is refused once
  a person has written one. Carried over from Luke's 0030.
- **A proposed screen can be renamed and taken back on Build.** A built one's title is in its code,
  so the agent changes it.
- **The template writers stay, for the agent:** create a screen, add a link, add a file the
  navigator doesn't use. They are reached through Build's tools
  ([[0035 Build's tools are a second MCP server]]).

Replaces 0027 (the Claude Code CLI writes a screen), 0028 (a feature's client path beside the
server graph), 0029 (a screen's logic graph that Build writes into marked blocks) and 0030 (a
screen's description in `screens.json`, now in the database with the same rule).

## Alternatives considered

- **Writing code on every drawing** (PR #8). Not taken: code would change before anyone saw a
  plan, outside the Workstation's propose and Approve.
- **A separate screen writer, `claude -p`** (0027). Not taken: one agent, in the panel, with the
  skill and the tools, does all the work.
- **The client path in the Workstation graph** (0028). Not taken: the Workstation graph stays the
  server's functions, and front-end design is on Build. Its "Start building it", screen focus,
  always-on inspect and lines from buttons went with it.
- **A logic graph per screen** (0029). Not taken: it was a second way to change code that skipped
  proposals, and it overlapped the Workstation.
- **Reading links from `navigation.navigate` calls** (built on `Jerry` on 2026-11-20 and taken out
  the same day). Not taken: it read one way of moving between screens, missed the to-do app's
  sign-in, and has nothing to read for a page that isn't built yet.
- **Reading the other ways an app moves between screens,** with more rules or with the agent. Not
  taken: no set of rules reads every app, and the agent's reading would be a guess. Apps written
  other ways need adapters (see importing an existing app in [[Projects and Build Spec]]).

## Consequences

- Build's map can show screens the code doesn't have yet, and a person can design a whole app
  before any code is written.
- The agent must register a screen under the route name it was given, or Build shows a new built
  screen beside the proposed one.
- The to-do app shows Login, My todos and Stats with no links until someone records them. Its
  sign-in, which swaps the navigator's screens, and its Stats button, which calls
  `navigation.navigate`, are treated the same: neither is read.
- A page with no recorded links says "No record of how this page links to other pages".
- Build doesn't say which screen the app opens first. It used to mark the first screen written in
  the navigator, which was wrong for the to-do app: it opens on Login, but My todos was marked.
- Writing a button in the code doesn't add a link. The agent records it with `propose_link`.

---

**Parent:** [[Decisions]]
