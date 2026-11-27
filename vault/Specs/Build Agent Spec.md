---
type: spec
status: draft
updated: 2026-11-24
---

# Build Agent Spec

**A design agent for the Build tab: it helps a person work out a project's screens, their input
layouts and the flow between them, and it saves the design as records. It never writes code.**
Proposed by Luke on 2026-11-24, for review by Jerry and Zirui. Nothing here is built yet. The
choice it asks the team to make is [[0036 Build has a design-only agent, and layouts and comments are records]].

The data passed between screens is already recorded on Build ([[0037 Build records the data each screen needs and provides]]); a
layout's elements can point at it. It builds on [[Projects and Build Spec]]:
[[0033 Build designs proposed screens, and only the agent writes code]] (drawing proposes, and only
the Workstation's agent writes code) and [[0035 Build's tools are a second MCP server]].

## Why

A proposed screen today is a name, a title and a description
(`screen` in `doppelganger_util/server/src/store/schema.ts`). That says what the screen is for, but
not what is on it, so the agent that builds it has to invent the layout, and the person only sees
it after the code exists. Designing the input layout of a phone screen (which fields, in what
order, with which keyboard, and where the main action goes) is the part people most want to shape
before any code is written, and it has well-known rules an agent can help with.

## The user story

0. **Starting a project,** the person describes the app, and the agent suggests its first screens
   for them to add or skip, instead of the person typing each one (see *Suggested screens*).
1. On Build, the person opens the **Build agent** docked under the screen map and says what they
   want ("a sign-in that leads to a home screen with my lists").
2. The agent asks two or three questions, then proposes screens and links. They appear on the map
   as proposed while it works.
3. For each screen it sets a **layout**: the screen's elements, top to bottom. The phone shows it as
   a bare-bones wireframe.
4. The person shapes it on the phone, with **Annotate** on:
   - **Draw a box** where something should go, and say what it is. The box becomes an element.
   - **Add a comment** pinned to an element or a spot, with a note saying what to change.
   The agent reads the boxes and open comments and updates the layout. It may suggest a cleaner
   version of a sketch, which the person accepts or not.
5. **Build it** hands the screen to the Workstation's agent, as today
   (`doppelganger_util/server/src/handoff.ts`). The message now carries the layout and any open
   comments, as the brief to build to.
6. On a **built** screen, the code owns the layout. Boxes and comments drawn on it become change
   requests, sent to the Workstation's agent with **Send to the agent**.

## The Build agent

**The same agent as the Workstation's, in a different setup.** The review on PR #8 asked for one
agent ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]). The
Build agent is the same chat service (`doppelganger_util/server/src/agent/chat.ts`), started with:

| | Workstation agent (today) | Build agent (proposed) |
|---|---|---|
| Skills | `server/agent-plugin/skills/doppelganger` | A Build plugin with the design skills below |
| Tools | Read, Glob, Grep, Edit, Write, Skill, both MCP servers | Read, Glob, Grep, Skill and Build's design tools only |
| Writes code | Yes, after Approve | **Never.** No Edit or Write, no `create_screen`, `add_link` or `check_types` |
| Sees | The graph, features, tests | The screens, links, layouts and comments; it may read the code to see what is built |
| Where | The agent panel | Docked under Build's map, its own conversations |

Keeping it design-only is what keeps 0033 true: everything it does is a record a person can see
and change on Build.

## Suggested screens

**The agent suggests screens; the person decides which to add.** Luke, 2026-11-24: in the
new-project flow, typing every screen by hand is too clunky. Today the plan step
(`PlanStage` in `doppelganger_util/web/src/workstation/composer/Composer.tsx`) starts with Home and
a text box, and `POST /api/projects` (`doppelganger_util/server/src/api/projects.ts`) proposes each
typed title.

**In the new-project flow:**
1. After the person describes the app, the plan step asks the agent for screens. It shows each
   one as a card: a title, one line on what it is for, and which screens it leads to.
2. Each card has **Add** and **Skip**, and there is **Add all**. The person can rename a card
   before adding it, ask for **More**, and still type a screen of their own.
3. **Build** makes the project as today. Each added screen becomes a proposed screen, with the
   agent's line as its description, marked as a guess (`generated`), and the links between added
   screens are recorded. Skipped ones are dropped.

**The project doesn't exist yet at that step,** so the agent can't run in its folder. The plan step
calls `POST /api/projects/suggest {idea}`, which runs the Build agent's setup once with no tools
and the `flow-design` skill, and returns the screens and links as data. The page holds them until
**Build**. With no agent signed in, the plan step works as it does today.

**On Build, later:** **Suggest screens** asks the Build agent for more, for the project as it is
now. A suggestion is a screen with status `suggested`: drawn as a faint card with **Add** and
**Dismiss**. Add makes it proposed; Dismiss deletes it. A suggested screen is never handed to the
Workstation's agent, and its links are only recorded once both ends are added.

## The layout

**A screen's layout is an ordered list of elements, kept in the database.** It is a sketch, not
a design: no colours, fonts or exact sizes.

| Field | Meaning |
|---|---|
| `kind` | One of: `header`, `text`, `field`, `secure_field`, `toggle`, `picker`, `list`, `image`, `primary_button`, `button`, `link` |
| `label` | What the person sees ("Email", "Sign in") |
| `purpose` | One line on why it is there |
| `input` | For a field: `text`, `email`, `number`, `phone` or `date`, which picks the keyboard |
| `opens` | For a button or link: the screen it leads to, which must be a recorded link |
| `box` | Where it sits, as fractions of the screen (x, y, width, height from 0 to 1), so it holds when the phone is scaled. Empty for an element the agent placed by order alone |
| `from` | `person` or `agent`. A person's element is kept as they placed it, as a person's description is in 0033 |
| `data_item` | Optional: the data item the element produces or shows ("Email" and "Password" produce Credentials), one of the screen's needs or provides in [[0037 Build records the data each screen needs and provides]] |

The order of the list is the order on screen, top to bottom. Only a **proposed** screen has a
layout here. For a built screen, the code is the layout.

## Annotations

**Built first, on 2026-11-24, ahead of the rest of this spec,** at Luke's ask
(`doppelganger_util/web/src/builder/Annotate.tsx`, `doppelganger_util/server/src/annotations.ts`).

**A toolbar under the phone** picks what a click on the phone does: **Use the app** (clicks reach
the app; clicking an annotation selects it), **Box**, **Comment** or **Draw**. With a drawing tool
chosen, a layer over the app takes every click, so the app doesn't navigate. A proposed screen
isn't in the app yet, so the phone shows a blank page with its title to draw on. A built screen
can be drawn on once the phone is on it.

Three kinds, each with a note saying what should change there:
1. **A box:** drag a rectangle where something should go ("a Sign in with Google button here").
2. **A comment:** click a spot; the note is required. It shows as a numbered pin.
3. **A drawing:** a freehand stroke, with an optional note.

Each has an author (`person` or `agent`) and a status: `open`, `addressed` or `resolved`. The agent
may mark one `addressed`, with a one-line reply saying what it changed; only a person resolves it,
or reopens it. A person's text is theirs. Resolved ones are hidden unless **Show resolved** is ticked.

**The list under the toolbar** numbers the selected screen's annotations as the phone does, with
their text (editable), status, the agent's reply, **Resolve**, **Reopen** and remove.

**Handing them to the agent:**
- Building a proposed screen hands its open annotations over with it, each with where it sits.
- A built screen has **Send to the agent** (`POST /api/screens/:name/notes/build`), which asks the
  Workstation's agent to make the changes, propose first, and mark each one addressed.

**Not yet:** a box doesn't become a layout element (the layout isn't built), and pins are placed by
position only, not anchored to the element under them, so they don't follow a scrolled list or a
moved button.

## Storage

New schema versions in `doppelganger_util/server/src/store/schema.ts`, after version 4 (the data flow,
[[0037 Build records the data each screen needs and provides]]), keyed by project like every table
([[0032 One database holds every project's knowledge, keyed by project]]), one per phase:

- **Version 5, `screen_annotation` (built):** `project_id`, `id`, `screen`, `kind` (box, comment,
  sketch), `x`, `y`, `w`, `h`, `points` (a sketch's stroke), `text`, `author`, `status`, `reply`,
  `created`. One table for all three kinds, in place of the `screen_comment` planned here.
- **Version 6, `screen`:** its status also allows `suggested`, the agent's suggestion awaiting the
  person. The table is rebuilt (new table, copy, drop, rename), since `screen_link` and the data
  tables point at it.
- **Version 7, `screen_element`:** `project_id`, `screen`, `id`, `position`, the fields in the
  layout table, and `data_item` (nullable).

Both are streamed to the page with the screens, as the screens stream is today.

## Tools for the agent

Added to `doppelganger_util/mcp-build` (Luke owns it), each one call to the API:

| Tool | Does |
|---|---|
| `suggest_screen` | Adds a suggested screen, with its purpose and the screens it leads to. It stays suggested until the person adds it |
| `get_layout` | A screen's elements, including the person's boxes |
| `set_layout` | Replaces a proposed screen's elements. Refused for a built screen, and it keeps a person's elements unless the person accepts a change |
| `add_annotation` | Built. Leaves a comment or a box on a screen, from the agent |
| `mark_annotation_addressed` | Built. Marks an annotation addressed, with a reply |
| `remove_annotation` | Built. Removes one the agent made |

`list_screens`, `propose_screen`, `propose_link` and `describe_screen` stay as they are. The Build
agent uses `suggest_screen` when it suggests on its own, and `propose_screen` only when the person
asks it to add a screen.

## The skills

Each skill is one `SKILL.md` in the Build plugin, loaded only when its description fits the
request, so the agent's context stays small.

| Skill | Covers |
|---|---|
| `flow-design` | Turning a goal into screens and links: sign-in, onboarding, list to detail, create and edit, settings; back and home; dead ends. Suggesting a short first set (about five) rather than every screen the app might ever need |
| `input-layout` | Field order and grouping, labels, the right keyboard, one main action within thumb reach, not asking for what the app already knows |
| `screen-states` | The empty, loading, error and success states a screen needs |
| `screen-brief` | Two or three questions (who, what they are trying to do, what success is), then the screen's description |
| `sketch-to-layout` | Reading a person's rough boxes as elements (a wide box at the bottom is usually the main action) and suggesting a cleaner layout |
| `layout-review` | Checking a layout: tap targets of at least 44 points, a label on every field, readable contrast, one main action |

The first two are written first.

## Build order

Estimates are Luke's guesses, not measured.

1. **Suggested screens in the new-project flow:** the suggest route, the cards in the plan step,
   and `flow-design`. About half a day. First, as it removes the clunkiest step.
2. **The Build agent's setup and panel:** the second chat setup, its plugin, and the panel under
   the map, with **Suggest screens** and the `suggested` status. About half a day.
3. **The layout:** schema version 6, the API, `get_layout` and `set_layout`, and the wireframe in
   the phone. About a day.
4. **`input-layout`:** about an hour.
5. **Annotations:** built on 2026-11-24 (boxes, comments and drawings).
6. **Boxes as layout elements,** and `sketch-to-layout`: about half a day, once the layout exists.

## Not in this spec

- Visual design: colours, fonts, spacing.
- Comments on states other than a screen's default view.
- Sharing drawings and comments between teammates, which is open for all of Build
  ([[Projects and Build Spec]], open question 1).

## Open questions

1. Whether the team agrees to a second setup of the one agent (0036).
2. Whether a box on a built screen should become a change request, or only comments should.
3. Whether suggested cards start ticked (the person skips what they don't want) or unticked (the
   person adds what they do). This spec has them unticked, so nothing is added without a choice.
4. How to judge the agent's designs: a small set of prompts ("a sign-in and a personalized home",
   "add a grocery item") checked against `layout-review`'s list. Whether the evaluation lane's work
   on `Tim-evals` already has a format for this is not yet checked.

## Done when

Making a project, a person describes the app and adds screens from the agent's suggestions without
typing one. Then a person asks the Build agent for a sign-in flow and gets proposed screens and
links with layouts shown in the phone. They draw a box and leave a comment, the agent updates the
layout and marks the comment addressed, and **Build it** hands the screen to the Workstation's
agent with the layout in the message. `npm run dg:test` passes, and no code is written before
Approve.

---

**Parent:** [[Specs]]
