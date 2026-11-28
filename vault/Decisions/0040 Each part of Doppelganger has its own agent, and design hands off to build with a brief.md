---
type: decision
status: proposed
updated: 2026-11-26
decided-by: luke
---

# 0040 Each part of Doppelgänger has its own agent, and design hands off to build with a brief

## Context

Today one agent, set up once with Jerry's `doppelganger` skill
(`doppelganger_util/server/agent-plugin/skills/doppelganger/SKILL.md`), does everything. Luke,
2026-11-26:

- **An annotation turns into a full build.** When a person annotates a screen and sends it, the
  agent builds the frontend and the backend at once. The skill calls annotations requirements to
  build, and the annotation hand-off ends with the same steps as building a whole screen,
  including proposing server functions. Luke wants a design pass first, on the frontend only,
  and the functionality built after.
- **The Build tab is really for design.** It should be called Design.
- **One general agent doesn't know much about design.** Each part of Doppelgänger should have its
  own agent: design, the Workstation (building the functionality), and tests. The design agent
  should know how to make a good-looking app.

Earlier decisions this changes:

- [[0033 Build designs proposed screens, and only the agent writes code]] lets only the
  Workstation's agent write code, after Approve.
- [[0036 Build has a design-only agent, and layouts and comments are records]] proposed a second
  setup of the agent that never writes code, with layouts kept as records.
- [[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]] and the
  review on PR #8 asked for one agent.

[[0039 Build runs the app in build mode with fake data]] makes a frontend-first pass possible:
in build mode the app runs on fakes, so screens can be finished before any server code exists.

## Decision

### The Build tab becomes Design

The tab and its words say **Design**. Code names (`BuildView.tsx`, `mcp-build`, `/api/screens`)
stay as they are for now, so the rename doesn't break anything. They change only if the team wants
that later.

### One agent runtime, three setups

Each setup has its own skills, tools, permissions and conversations, started by the one chat
service (`doppelganger_util/server/src/agent/chat.ts`). There is still one runtime, the Agent SDK,
and one MCP server over the API (0025). What differs is what each agent knows and is allowed to do.

| Agent | Where | Skills | Can change | Cannot change |
|---|---|---|---|---|
| **Design** | Design tab | `frontend-design` and `mobile-design` (in `design-plugin`), and later the flow and layout skills from [[Build Agent Spec]] | `mobile/` and the types in `shared/` | `server/`, and the server functions the graph shows |
| **Build** | Workstation | Jerry's `doppelganger` skill, as it is | the whole app, after Approve (0033) | nothing new |
| **Test** | the Workstation's test list | a testing skill (new) | tests in `server/test/` and the app's test files | the code being tested |

- **Permissions are enforced, not just asked for.** `canUseTool` refuses an Edit or Write outside
  an agent's paths, with a message saying which agent can make that change.
- **The agent panel shows the agent of the tab you're on.** Each agent has its own conversation
  history, so the Design agent's back-and-forth never fills the Build agent's context.

### The Design agent writes the frontend, on fake data

This amends 0033 and replaces 0036's rule that the Build agent never writes code.

- **The Design agent changes the screens' code itself:** layout, styles, components, navigation,
  and the client functions a screen calls. The phone on the Design tab shows each change as it's
  made.
- **It never touches the server.** When a screen needs data that doesn't exist yet, it adds a
  **fake route** to `mobile/src/api/fake.ts`, with fake records that look real, and a client
  function in `client.ts` that calls it.
- **Annotations are handed to the Design agent.** Its hand-off asks for the change on the
  frontend, and not for server functions.
- **0036's layout records (`screen_element`) aren't needed.** A proposed screen's layout is the
  screen's code, running on fakes. Annotations stay as they are (schema version 5).
- **0033's Approve still holds for functionality.** Server functions are proposed over the graph
  and approved before the Build agent writes them.

### The handoff: a design brief

1. **The fake routes are the contract.** Any key in `fake.ts`, such as `'POST /todos'`, with no
   server route behind it is functionality the design needs. Doppelgänger finds these the same way
   in every app (0033), by comparing the keys in `fake.ts` with the server routes in the graph.
2. **The person approves the design.** **Ready to build** on the Design tab saves a **design
   brief**, a record in the database (`design_brief`, the next schema version), with:
   - the screens it covers, and their resolved annotations
   - the files the Design agent changed
   - **the contract**: each fake route with no server route, and the Design agent's note on what
     it takes and returns
   - the data items, needs, provides, gates and scopes the screens use (0037, 0038)
   - anything the Design agent couldn't do on the frontend alone
3. **The Build agent starts from the brief, in a new conversation.** It sees the brief, not the
   design conversation. Then it follows Jerry's flow: it proposes the server functions over the
   graph, waits for Approve, writes the routes so they take and return what the fakes do, and
   connects the screens to them. It leaves the fakes in place, so the Design tab keeps working.
4. **The Test agent checks the contract.** For each route in the brief, it writes a test that the
   real route takes and returns the same shapes as the fake, then runs the app's tests.
5. **A design problem goes back as an annotation, not code.** If the Build agent finds the design
   can't work as drawn (a list that needs paging, a missing error state), it adds an annotation to
   that screen (`add_annotation`) and doesn't change the UI. The brief goes back to Design.
6. **A brief has a status:** `ready`, `building`, `needs design`, `testing`, `done`. It's done
   when the contract tests pass. Design and the Workstation both show it.

The agents never share a conversation. They share the records (screens, data, annotations, briefs)
and the code, and every handoff between them is something the person can see and approve.

### The design skills

The Design agent has its own plugin, `doppelganger_util/server/design-plugin`, so the Build and
Test agents never load these skills. It holds two of them:

- **`frontend-design`**, as Luke gave it on 2026-11-26, unchanged, so it can be updated from where
  it came from. It sets the approach: ground the design in the subject, plan a small token system
  (palette, type, layout, principles), check the plan against generic defaults, then build and
  critique. It also covers writing in the interface.
- **`mobile-design`**, written for Doppelgänger. It applies `frontend-design` to a phone app, and
  sets the Design agent's rules:
  - the first screen is the hero, and the tokens live in `mobile/src/theme.ts`
  - styles are `StyleSheet` objects, not CSS
  - a phone's quality floor: touch targets, safe areas, text size, contrast, reduced motion,
    keyboard, and loading, empty and error states
  - the frontend only: data comes from fakes, and annotations are design requests
  - list the fake routes with no server route before the person approves, for the brief

## Alternatives considered

- **One agent that switches skills by tab.** Not taken. One conversation would carry design
  chatter into building, and permissions can't differ by tab within one session. 0036 named this
  as the thing to revisit.
- **A design agent that never writes code (0036).** Replaced. Records can't show how a screen
  really looks, and the Workstation's agent would still have to invent the visual design.
  Writing the frontend on fakes shows the real screen, with no server risk.
- **Handing off by pasting the design conversation into the Build agent.** Not taken. It's long,
  hard to check, and nothing keeps it true. A brief is short, can be checked, and is worked out
  from the code.
- **Separate runtimes or processes for each agent.** Not taken. Three setups of one service get
  the separation without a second system to keep up (0036's reason, still true).

## Consequences

- An annotation gets you a design change you can see, quickly, with no server code.
  Functionality comes after, on purpose, from an approved brief.
- The fake routes become the record of what the server owes the design. A fake with no route
  shows as open work.
- There are three setups to keep consistent. A change to how the agent runs touches all three,
  and Jerry's skill now serves only the Build agent.
- This reverses parts of 0033 and 0036, and both were the team's. Jerry and Zirui should agree
  before the agents are split.
- Open:
  - `frontend-design` says its terms are in a `LICENSE.txt` that isn't in the repo yet. Add it,
    with where the skill came from, before this is shared outside the team.
  - where the Test agent's panel sits, as there is no Test tab
  - whether the Design agent may delete a screen's code, or only change it
  - whether a brief covers one screen or a batch

## Build order

1. Rename Build to Design. About 30 minutes.
2. Split `chat.ts` into three setups, with path permissions and a panel per tab. About a day.
3. The annotation hand-off goes to the Design agent, with `frontend-design` and `mobile-design`
   loaded (the skills are written). About an hour.
4. The design brief: the contract from `fake.ts`, Ready to build, and the Build agent starting
   from it. About a day.
5. The Test agent and its contract tests. About half a day.

---

**Parent:** [[Decisions]]
