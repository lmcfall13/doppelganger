---
type: spec
status: active
updated: 2026-11-24
---

# Projects and Build Spec

**Working on more than the to-do app: projects, the Build tab, and how Build hands work to the
agent.** Agreed in the review on PR #8 (2026-11-20) and built on `Jerry` the same day. The
decisions are [[0031 Projects are folders in projects, one open at a time, with the same layout]],
[[0032 One database holds every project's knowledge, keyed by project]],
[[0033 Build designs proposed screens, and only the agent writes code]],
[[0034 The agent chooses what the graph shows with a scope]] and
[[0035 Build's tools are a second MCP server]].

## The user story

1. Doppelgänger opens on a list of projects. Each project is a folder in `projects/`. **New
   project** makes a new folder from the template. A switcher at the top left changes project.
2. A new project opens on Build. An existing one opens on the Workstation.
3. On Build you design screens and links. A drawn screen is *proposed* until the code has it, and
   then it is *built*. Proposed screens and every link are kept in Doppelgänger's database. Links
   are never read from the code.
4. Double-clicking a built screen opens the Workstation. Double-clicking or building a proposed one
   hands it to the agent panel in the Workstation. The agent starts from scratch or picks the part
   of the graph to work from, proposes over it, and writes the code after Approve. Once the code
   has the screen, Build shows it as built.
5. The Workstation shows only code that exists and the agent's proposals over it. Front-end design
   lives on Build.

## A project

The layout is `PROJECT_LAYOUT` in `doppelganger_util/extractor/src/config.ts`. It is the same for every
project:

| Folder | Holds |
|---|---|
| `mobile/` | The React Native app (Expo, TypeScript). Every screen is a `<Stack.Screen>` in `src/navigation/RootNavigator.tsx`, with its route name in `src/navigation/types.ts` |
| `server/` | The Express server (TypeScript). The graph is built from it. Numbered tests in `test/` |
| `shared/` | Types both use |
| `.doppelganger/` | The committed graph and the features seed |

New project copies `doppelganger_util/templates/project`. The copy has a Home screen, `GET /health`,
T001, and package names `@<slug>/…`, filled in on copy (`doppelganger_util/server/src/projects.ts`).

### Importing an existing app (not built)

The plan for it is [[Import Spec]], and the adapter study behind it is [[Adapters]].

New project is the only way a project is made today. Each project is saved as a folder in
`projects/<slug>/`, beside `projects/todo-app/`, and the list of projects finds it there.

Importing an app that wasn't made from the template is not built, and is outside this work. It is
onboarding, and much harder than New project:
- **Where it goes:** the app still goes in `projects/<slug>/`, beside the to-do app, in the layout
  above (`mobile/`, `server/`, `shared/`), with package names no other project uses.
- **Adapters:** apps are written in ways Build and the graph don't read, such as tabs, nested
  navigators, file-based routing (expo-router), a login that swaps the navigator's screens, or a
  server that isn't Express. Each project gets its own adapters ([[Adapters]]).
- **What Build shows for it:** its pages, listed, and nothing more (the rule in [[0033 Build designs proposed screens, and only the agent writes code]]).

## Screens on Build

| Status | Means | Where it comes from |
|---|---|---|
| `proposed` | Drawn on Build; nothing in the code | a `screen` row |
| `built` | The navigator registers the screen | the code, read by `findScreens` (`doppelganger_util/extractor/src/screens.ts`) |
| `gone` | It was built and has left the code | the row, kept until someone forgets it |

After every change to the phone app, the rows are brought in step with the code
(`doppelganger_util/server/src/screens.ts`).

**Links are records.** A link is a `screen_link` row that says one screen leads to another, drawn
on Build or added by the agent with `propose_link`. Build never reads links from the code. The
rule is in [[0033 Build designs proposed screens, and only the agent writes code]]: Build parses only what it can read the same way for every
project, which is which pages exist. So the to-do app shows Login, My todos and Stats with no links
until someone records them, and a page with none says there is no record of how it links to other
pages. Build doesn't mark any screen as the one the app opens first.

The map is a tree read left to right (`doppelganger_util/web/src/builder/mapLayout.ts`). It grows
from the screens that lead somewhere but that nothing leads to, such as the to-do app's Log in, or
from the first screen when Back links lead to every screen (`flow.ts`). That only places the
cards; Build still doesn't say which screen the app opens on.

A screen's description says what a person uses it for. Written by a person, it is the truth. One
written by the agent is a guess, and the agent's is refused once a person has written one.

## Data on Build (proposed)

What moves between the screens, as records ([[0037 Build records the data each screen needs and provides]]):
- **Data items:** a name, a kind (`link`, `app`, `server`) and one line.
- **Needs and provides:** what a screen uses and what it hands on.
- **Wires:** one screen provides an item to another that needs it.

All of it is shown in the inspector for the selected screen, under **Data**, and edited there.
The map shows only screens and links. A need nothing provides is flagged. Where the app keeps
data (device storage, the server) isn't on Build; that belongs on the Workstation.

**The phone follows the selected screen.** Each project's `mobile/App.tsx` exposes
`window.__doppelganger.show(name)` and `routes()`, the screens its navigator registers right now.
A screen registered only in some states (the to-do app's My todos, only once logged in) isn't
open to the app until then: the phone says so under it, and moves there as soon as it can
(`doppelganger_util/web/src/builder/showScreen.ts`).

The agent draws the same records with Build's tools, as it builds. The login story: Log in
provides Session to My todos and Stats, and My todos needs User profile, which no screen
provides.

## The hand-off

Building a proposed screen sends the agent panel a message from `doppelganger_util/server/src/handoff.ts`.
The message holds:
- the screen's title and the route name to register
- what it is for, and whether a person wrote that
- the links recorded to and from it
- the screens already built
- what it needs and provides, and where each comes from
- a request to record the data it builds
- the steps: choose a feature or `set_scope`, propose any server change and explain it (or say
  what it will write if only the phone app changes), wait for Approve, then write it and typecheck

A recorded link between two built screens gets a shorter message, asking for its button. The message goes through the
same chat call Approve uses, so the person sees it in the conversation.

## The API (the open project)

In `doppelganger_util/server/src/api/screens.ts` and `doppelganger_util/server/src/api/projects.ts`:

- **Projects:**
  - `GET /api/projects`
  - `POST /api/projects {name, description?, screens?}`: the screens after the template's Home are
    proposed
  - `POST /api/projects/:slug/open`
  - `PATCH /api/projects/:slug {description}`
- **Screens:**
  - `GET /api/screens`
  - `POST /api/screens {title, description?, from?}`
  - `PATCH /api/screens/:name {title | description, from?}`
  - `DELETE /api/screens/:name`
  - `POST /api/screens/:name/build`: the hand-off text
- **Links:**
  - `POST /api/links {from, to}`: record a link
  - `DELETE /api/links/:from/:to`: remove the record
  - `POST /api/links/:from/:to/build`: the hand-off for its button
- **Data** (`doppelganger_util/server/src/api/data.ts`):
  - `POST /api/data`, `PATCH /api/data/:name`, `DELETE /api/data/:name`
  - `POST /api/uses {node, item, side}`, `DELETE /api/uses/:node/:side/:item`
  - `POST /api/wires {item, from, to}`: gives `to` the need if it lacks it;
    `DELETE /api/wires/:item/:from/:to`
- **Code, for the agent:**
  - `POST /api/screens/:name/create`
  - `POST /api/screens/:name/list`
  - `POST /api/links/write`
  - `POST /api/typecheck`

## Build's tools (owned by Luke)

`doppelganger_util/mcp-build`, one call each:
- **Read:** `list_screens`.
- **No code, rows only:** `propose_screen`, `propose_link` (records a link), `describe_screen`,
  `rename_screen`, `cancel_link` and `cancel_screen`.
- **Data, rows only:** `propose_data_item`, `update_data_item`, `cancel_data_item`,
  `record_data_use`, `remove_data_use`, `wire_data` and `unwire_data`.
- **Anything a person can draw, the agent can draw:** a test fails if a Build route that changes
  something has no tool.
- **Template writers, for after Approve:** `create_screen`, `add_link` and `list_screen_file`.
- **No shell, so:** `check_types`.

## Open questions

1. How teammates share what is drawn on Build and the screen descriptions, since each person's
   database is local.
2. Whether a built screen's title should be editable on Build (today the agent changes it in code).

## Done when

The checks recorded in [[Project State]] for 2026-11-20 pass. The flow: make a project, draw a
screen, build it with the agent, approve, and Build shows it built, with no code written before
Approve.

---

**Parent:** [[Specs]]
