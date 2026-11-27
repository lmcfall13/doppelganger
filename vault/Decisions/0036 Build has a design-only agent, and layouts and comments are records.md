---
type: decision
status: proposed
updated: 2026-11-24
decided-by:
---

# 0036 Build has a design-only agent, and layouts and comments are records

> Partly replaced by [[0040 Each part of Doppelganger has its own agent, and design hands off to build with a brief]]
> (proposed): the design agent writes the frontend on fake data, so it does write code, and layouts
> are the screens' code rather than `screen_element` records.

## Context

On Build, a proposed screen is only a name, a title and a description
([[0033 Build designs proposed screens, and only the agent writes code]]). Nothing says what is on
the screen, so the Workstation's agent invents the layout when it builds it, and the person sees
the layout only once code exists. Luke, 2026-11-24: he wants an agent on Build that helps design
screens and their flow, with skills for the input layout of phone screens, and wants people to
draw where elements go and leave comments on the phone, and the agent to suggest a new app's
screens instead of the person typing each one. The review on PR #8 asked for one agent
([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]).

## Decision

Proposed. The details are in [[Build Agent Spec]].

- **The Build agent is the one agent in a second setup,** started by the same chat service
  (`doppelganger_util/server/src/agent/chat.ts`) with its own skills, its own conversations, and only
  Build's design tools. **It never writes code:** no Edit or Write, and none of Build's code tools
  (`create_screen`, `add_link`, `check_types`). Code is still written only by the Workstation's
  agent, after Approve.
- **The agent suggests screens; a person adds them.** In the new-project flow it suggests the
  first screens from the app's description, and on Build it can suggest more. A suggestion is a
  screen with status `suggested` until the person adds it (then `proposed`) or dismisses it. Only an
  added screen is handed to the Workstation's agent.
- **A proposed screen has a layout:** an ordered list of elements (kind, label, purpose, input type,
  the screen a button opens, an optional box as fractions of the screen), kept in the database in
  `screen_element`. The code owns a built screen's layout.
- **Annotations are records,** in `screen_annotation` (schema version 5, built 2026-11-24): a box,
  a comment or a drawing on a screen, at a position as fractions of the screen, with a note, an
  author, a status (`open`, `addressed`, `resolved`) and the agent's reply. The agent may mark one
  `addressed`; only a person resolves it.
- **A person's element is the truth for where it goes,** as a person's description is (0033). The
  agent suggests changes to it and the person accepts them.
- **Handing a screen to the Workstation's agent carries its layout and open comments** as the brief.

## Alternatives considered

- **A separate Build agent with its own runtime.** Not proposed: the review asked for one agent, and
  a second setup of the same service gets the separation without a second system to keep up.
- **Letting the Build agent write the screen's code from its layout.** Not proposed: it would undo
  0033, where only the Workstation's agent writes code, after Approve.
- **Keeping the layout in the screen's description, as text.** Not proposed: the phone can't draw
  text as a wireframe, and comments can't be pinned to it.

## Consequences

- People can see and shape a screen's layout before any code exists, and the coding agent gets a
  brief instead of guessing.
- Schema versions 5 (annotations, built) to 7 (after 0037's version 4), new routes in `doppelganger_util/server/src/api/screens.ts`, and new tools in
  `doppelganger_util/mcp-build`, which Luke owns ([[0035 Build's tools are a second MCP server]]).
- Two setups of the one agent to keep consistent: a change to how the agent runs touches both.
- Revisit if the team prefers one agent setup that switches skills by tab.

---

**Parent:** [[Decisions]]
