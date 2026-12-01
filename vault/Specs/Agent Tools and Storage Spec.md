---
type: spec
status: active
updated: 2026-11-24
---

# Agent Tools and Storage Spec

**The operations level, the MCP tools that carry it, and where Doppelgänger keeps what it knows.**
The agent's work on the graph has three levels: intentions (the task scale), explanations
([[0023 Features are explained by stage and part, with a project glossary]]) and operations. This
spec covers operations and storage. Intentions are not modes: a bug fix, a feature and a refactor
all use the same tools, and proposals work the same way in each
([[Design the intention and operation levels]]).

**Built on 2026-11-14.** The storage choices are in [[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]] and the agent's in
[[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]. The code: `doppelganger_util/server/src/store/` (tables),
`server/src/knowledge/` (rules), `server/src/agent/` (the chat), `doppelganger_util/mcp` (the tools),
and `server/agent-plugin/` (the skill).

## What is stored today

Two committed files. Everything else is worked out from the code on each request.

| File | Written by | Holds |
|---|---|---|
| `doppelganger_util/graph.json` (now each project's `.doppelganger/graph.json`) | the extractor, again whenever the source changes | the server's functions, `calls` and `next` edges, and code it could not follow |
| `doppelganger_util/features.json` (now each project's `.doppelganger/features.json`, a read-only seed) | `featureStore.ts`, through `PATCH /api/features/:key` | per feature: `description`, `tests`, `layout` |

- **Computed, never stored:** triggers, routes, subgraphs, tables and status
  ([[0018 Routes and tables are read from the code, never stored]]), the test list, test results and
  the functions each step ran ([[0021 Test steps record which functions ran, and Replay shows only those]]).
- **Not ours:** the mini-app's `todo.sqlite`. The Database tab reads it and never writes it.
- **When a feature is saved:** never on Inspect. A feature is computed from the source and shows as
  new until something is saved for it. Today only the feature card's Edit does that.

`graph.json` is a snapshot of the code and can be rebuilt at any time. Only `features.json` holds
knowledge the code does not.

## What moves to a database

**The graph stays computed.** Storing it as the truth would only let it go stale. `graph.json` stays
as a cache. The database holds what the code can't tell us: features, explanations, selections and
proposals.

**Engine:** SQLite through `node:sqlite`, which `database.ts` already uses, in a file of its own,
separate from the mini-app's database.

**Since 2026-11-20 (schema version 2):** the database holds every project. Every table below has a
`project_id` in its key, and there are four more tables: `project`, `screen`, `screen_link` and
`scope`. A proposal belongs to a feature or a scope. The tables are in
`doppelganger_util/server/src/store/schema.ts`
([[0032 One database holds every project's knowledge, keyed by project]]); the Build tables are
described in [[Projects and Build Spec]]. Schema version 3 (also 2026-11-20) takes the status off
`screen_link`: a link is a record, never read from the code. Schema version 4 (2026-11-24, proposed)
adds `data_item`, `data_use` and `data_wire`: what moves between Build's screens
([[0037 Build records the data each screen needs and provides]]).

### Five tables

Lists are JSON columns, not tables of their own.

```
feature      key PK, description, tests [..], layout {..},
             stage_titles {stage_id: title}, part_titles {part_id: title}

glossary     id PK (permanent), stages [..] (empty = it is a stage, else the stages it sits under),
             name, explanation

annotation   feature_key, node_id, stage_id, part_id, key, note, status ok|check|stale,
             fingerprint                       -- PK (feature_key, node_id)

selection    id, feature_key, name, text, nodes [..], edges [..], status ok|check

proposal     id, feature_key, status open|approved|done|cancelled,
             nodes [{id, name, file, add|remove}], edges [{from, to, kind, add|remove}]
```

- **Per feature:** everything except the glossary. One function can sit in different stages and parts
  in different features.
- **The glossary is per project.** A part can sit under more than one stage, such as "Data access"
  under Identify, Authorize and Do.
- **`fingerprint`** is a short fingerprint of the function's code, taken when the annotation was
  written. The node ID is the file and the name, so a rename or a move changes it, and the file holds
  only the code as it is now. When the graph is rebuilt, each function's code is fingerprinted again
  and compared, which is how 0023's rules are applied:
  - a new ID whose fingerprint matches a vanished one is the same function renamed or moved, and the
    annotation moves to the new ID
  - the same ID with a different fingerprint means the code was edited, and the annotation is marked
    check
- **Ghost nodes** from a proposal can be annotated, with the ID the node will have (`file#name`) as
  `node_id`, so they appear in the Story and Parts zooms too. Once the code has the node, the
  annotation is already on it.

### What each zoom is drawn from

Nothing is stored per zoom.

| Zoom | Boxes from | Labels from |
|---|---|---|
| Story | each distinct `stage` in the feature's annotations | `feature.stage_titles`, with the glossary explanation on hover |
| Parts | each distinct `part` inside its stage | `feature.part_titles`, with the glossary name and explanation on hover |
| Code | each annotation row | the function, ★ where `key` is set |

The arrows at every zoom come from the graph's `calls` and `next` edges.

## The MCP tools

The MCP server wraps the HTTP API, so the page and the agent change the same records.

**Read**
- `list_features()`: key, description, status, triggers, routes, tables, tests.
- `get_feature(key)`: the above, plus its subgraph, annotations, selections and open proposals.
- `get_node(id)`: file, lines, role, source, callers and callees, and the features that use it.
- `table_use(table?)`: for one table, the functions that change it and the ones that only read it, each with its
  file, lines and the routes whose requests reach it. With no table, every table with how many functions change and
  read it. It comes from the Table use adapter's `tables` and `writes` and the graph.
- `list_routes(about?)`: every route with its handler and the tables a request to it changes and only reads, through
  every function it reaches. For comparing routes: which change some data without also changing a table they should.
- `list_tests()` and `run_tests(ids)`: results, and the functions each step ran.
- `get_glossary()`.

**Write explanations**
- `set_feature(key, {description, tests})`. This exists today as the PATCH.
- `glossary_add`, `glossary_update`, `glossary_remove`. Removing a term in use is refused.
- `annotate(feature, node, {stage, part, key, note})`. Glossary terms only.
- `set_title(feature, term, title)`: the feature's own label for a stage or a part.

**Operations**

| Tool | Does | Stored |
|---|---|---|
| `show_feature(key)` | Opens the feature in the graph, feature details and tests, and outlines its button in the app when it is on screen | No |
| `select(feature, name, text, nodes, edges)` | Saves a named group, such as the outcome "Not found". Also update and delete | `selection` |
| `set_scope(title, nodes, screen?, feature?)` | The nodes to show (none to start from scratch). When no feature covers the work, it is opened in place of a feature. With `feature`, it belongs to that feature, which stays open with the scope's nodes as its graph: details, tests, Story and Parts still show, and the scope's nodes can be annotated under the feature ([[0034 The agent chooses what the graph shows with a scope]]) | `scope` |
| `propose(feature or scope, nodes, edges)` | Nodes and edges to add or remove, drawn over the real graph. Over a scope, only its own nodes can be removed | `proposal` |
| `cancel_proposal(id)` | The agent withdraws a proposal | `proposal.status` |

**Build's tools** are a second MCP server, `doppelganger_util/mcp-build`, attached to the same panel
([[0035 Build's tools are a second MCP server]]). They are listed in [[Projects and Build Spec]].

## The chat, and citations in it

**The panel runs Claude Code in the project's folder,** through the Claude Agent SDK from our Node
server, with the Doppelgänger skill and our MCP server attached. Its messages stream into the panel.

**The chat history is Claude Code's own sessions.** Doppelgänger keeps no copy. To show past
conversations, the server lists them and reads their messages through the SDK (`listSessions`,
`getSessionMessages`), and a past conversation continues with `resume`. The transcript files
themselves are not parsed, because their format is internal to Claude Code and can change.

**The agent explains every feature it visits.** The skill is generic, with nothing about one app. It
says to explain a feature before answering whenever `show_feature` or `get_feature` finds functions
with no stage and part, or explanations marked check, and both tools say so in their result
(`explainFirst`). That is what fills the Story and Parts zooms.

**Citations are not a tool.** The agent writes them into its message text, following a fixed
format that the skill teaches it. The front end parses them out of the text and draws each as a link.
Clicking one opens the feature and highlights those nodes and edges once.

- **The format:** a Markdown link with its own scheme, each feature key and node ID URL-encoded on
  its own because they hold characters such as `#`, `'` and `(`, with a plain `>` between an edge's
  two IDs:
  `[the ownership check](dg:cite?feature=<key>&nodes=<id>,<id>&edges=<from>><to>)`
- **A `dg:` link that can't be read** shows as plain text, never as a link the browser follows.
- **Stored nowhere else.** A citation exists only in the message text, so it is in the transcript.
- **A citation that no longer matches,** such as one whose node is gone, shows as plain text.

## Proposals

- **Add and remove, for nodes and edges.** A node to add is a ghost with a new ID. A node to remove is
  an existing node, by its ID, and its edges are proposed for removal with it.
- **A proposal never changes the graph.** A node proposed for removal stays in the graph, marked as
  proposed gone, with its annotations kept. It leaves only when the code changes after Approve and the
  rebuilt graph no longer has it. If the proposal is cancelled, the mark goes and nothing else changes.
- **Drawn apart from the graph,** so a proposal is never mistaken for code as it is:
  - nodes to add: ghost nodes
  - edges to add: a different colour
  - nodes and edges to remove: marked for removal, such as struck through
- **Over a feature or a scope, exactly one.** A scope is the part of the graph the agent chose with
  `set_scope` when no feature covers the work, such as a screen that isn't built yet.
- **No rationale field.** The agent explains in the chat, and can cite (`scope=<id>` in place of
  `feature=<key>` inside a scope).
- **Two buttons, Approve and Cancel.** The user can edit the proposal first, then approve it. The
  agent can cancel too, with `cancel_proposal`.
- **Approve makes the agent change the code:** the page sends the agent a message in the chat. It
  is done when the rebuilt graph holds what the proposal adds and no longer holds what it removes.

```
open ──Approve──▶ approved ──graph rebuilt with it──▶ done
  │
  └──Cancel (user or agent)──▶ cancelled
```

## Jumping to a feature the user names

When the user names a feature in the chat without touching the app, the agent calls
`show_feature`:

1. The graph, feature details and tests open on it. This always works.
2. If one of its buttons is on screen, the app outlines it.
3. If not, the agent says in the chat where it is, such as "Delete a to-do is on My todos. Log in
   and add a to-do first."

**Tried on 2026-11-14** on a copy of the Workstation, by a script:

- **Found on screen:** matching the app's elements to a feature's triggers works. It is Inspect in
  reverse, through the same React record.
- **What the app state allows:** logged out, only Log in is on screen. Delete and Mark done appear
  only once a to-do exists. The login is kept in memory, so Reload app logs out.
- **Moving between screens from outside:** possible through the app's navigation object, but only to
  screens that exist in the current state. Logged out, Todos does not exist. Screens left behind stay
  in the page, hidden, so "on screen" has to check what is visible.

**Not built:** the agent driving the app like a user to reach a feature, such as logging in and adding
a to-do. It could come later as a proposed way to reach one.

## Migration

1. A SQLite version behind the existing `FeatureStore` interface, which was already the only code
   that touched `features.json`. The six records are imported once from it, and the API does not
   change.
2. The other tables, and the endpoints behind the explanation and operation tools.
3. The MCP server over the API ([[Connect the agent through an MCP and a skill]]).

**Not shared for now.** Each teammate's database is local. The repo ignores `*.sqlite`, so it stays
out of git.

## Open questions

None for now.

## Done when

- The six features live in the database, and the page works as it does now.
- The agent, through the MCP, can read features and tests, run tests, and write the glossary and
  annotations.
- Citations written in the agent's messages show as links, and highlight the graph once when
  clicked.
- A proposal shows its additions and removals over the graph, and can be approved or cancelled.
  After approval, it closes once the rebuilt graph matches it.
- Naming a feature in the chat opens it, and outlines its button when it is on screen.

---

**Parent:** [[Specs]]
