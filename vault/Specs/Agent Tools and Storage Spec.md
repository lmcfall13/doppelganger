---
type: spec
status: draft
updated: 2026-11-14
---

# Agent Tools and Storage Spec

**The operations level, the MCP tools that carry it, and where Doppelgänger keeps what it knows.**
The agent's work on the graph has three levels: intentions (the task scale), explanations
([[0023 Features are explained by stage and part, with a project glossary]]) and operations. This
spec covers operations and storage. Intentions are still open
([[Design the intention and operation levels]]).

## What is stored today

Two committed files. Everything else is worked out from the code on each request.

| File | Written by | Holds |
|---|---|---|
| `doppelganger_util/graph.json` | the extractor, again whenever the source changes | the server's functions, `calls` and `next` edges, and code it could not follow |
| `doppelganger_util/features.json` | `featureStore.ts`, through `PATCH /api/features/:key` | per feature: `description`, `tests`, `layout` |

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

### Five tables

Lists are JSON columns, not tables of their own.

```
feature      key PK, description, tests [..], layout {..}, stage_titles {stage_id: title}

glossary     id PK (permanent), stages [..] (empty = it is a stage, else the stages it sits under),
             name, explanation

annotation   feature_key, node_id, stage_id, part_id, key, note, status ok|check|stale,
             body_at_write                     -- PK (feature_key, node_id)

selection    id, feature_key, name, text, nodes [..], edges [..], status ok|check

proposal     id, feature_key, status open|approved|done|cancelled,
             nodes [{id, name, file}], edges [{from, to, kind, add|remove}]
```

- **Per feature:** everything except the glossary. One function can sit in different stages and parts
  in different features.
- **The glossary is per project.** A part can sit under more than one stage, such as "Data access"
  under Identify, Authorize and Do.
- **`body_at_write`** is what the function looked like when the annotation was written. It is what
  0023's rules check against: renamed with the same body keeps its fields, an edited body is marked
  check.
- **Ghost nodes** from a proposal can be annotated with their proposal ID as `node_id`, so they appear
  in the Story and Parts zooms too.

### What each zoom is drawn from

Nothing is stored per zoom.

| Zoom | Boxes from | Labels from |
|---|---|---|
| Story | each distinct `stage` in the feature's annotations | `feature.stage_titles`, with the glossary explanation on hover |
| Parts | each distinct `part` inside its stage | the glossary name |
| Code | each annotation row | the function, ★ where `key` is set |

The arrows at every zoom come from the graph's `calls` and `next` edges.

## The MCP tools

The MCP server wraps the HTTP API, so the page and the agent change the same records.

**Read**
- `list_features()`: key, description, status, triggers, routes, tables, tests.
- `get_feature(key)`: the above, plus its subgraph, annotations, selections and open proposals.
- `get_node(id)`: file, lines, role, source, callers and callees, and the features that use it.
- `list_tests()` and `run_tests(ids)`: results, and the functions each step ran.
- `get_glossary()`.

**Write explanations**
- `set_feature(key, {description, tests})`. This exists today as the PATCH.
- `glossary_add`, `glossary_update`, `glossary_remove`. Removing a term in use is refused.
- `annotate(feature, node, {stage, part, key, note})`. Glossary terms only.
- `set_stage_title(feature, stage, title)`.

**Operations**

| Tool | Does | Stored |
|---|---|---|
| `show_feature(key)` | Opens the feature in the graph, feature details and tests, and outlines its button in the app when it is on screen | No |
| `cite(feature, nodes, edges)` | Returns an ID the agent puts in its chat message as linked text. Clicking the text opens the feature and highlights those nodes and edges once | With the chat message, not the database |
| `select(feature, name, text, nodes, edges)` | Saves a named group, such as the outcome "Not found". Also update and delete | `selection` |
| `propose(feature, nodes, edges)` | Ghost nodes and proposed edges over the real graph | `proposal` |
| `cancel_proposal(id)` | The agent withdraws a proposal | `proposal.status` |

## Proposals

- **Drawn apart from the graph:** ghost nodes, and proposed edges in a different colour, so they are
  never mistaken for code that exists.
- **No rationale field.** The agent explains in the chat, and can cite.
- **Two buttons, Approve and Cancel.** The user can edit the proposal first, then approve it. The
  agent can cancel too, with `cancel_proposal`.
- **Approve makes the agent write the code.** When the rebuilt graph holds the proposal's nodes and
  edges, it is done.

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

1. A SQLite version behind the existing `FeatureStore` interface, which is already the only code
   that touches `features.json` ([[0019 Features are stored in features.json]]). The six records are
   imported once, and the API does not change.
2. The other tables, and the endpoints behind the explanation and operation tools.
3. The MCP server over the API ([[Connect the agent through an MCP and a skill]]).
4. An export command that writes the database as sorted JSON, so the state can still be committed
   and reviewed. The repo ignores `*.sqlite`, so the database file itself is not shared through git.

## Open questions

| # | Question |
|---|---|
| 1 | Whether `body_at_write` keeps the function's text or a fingerprint of it |
| 2 | Where chat history, and the citations in it, are kept |
| 3 | How teammates share and merge the database: the export alone, or something more |
| 4 | Whether Parts boxes get per-feature titles like Story boxes (`part_titles`) |
| 5 | How a proposal links to an intention, once intentions are designed |

## Done when

- The six features live in the database, and the page works as it does now.
- The agent, through the MCP, can read features and tests, run tests, and write the glossary and
  annotations.
- `cite` links in the chat highlight the graph once when clicked.
- A proposal shows as ghost nodes and coloured edges, and can be approved or cancelled. After
  approval, it closes once the rebuilt graph contains it.
- Naming a feature in the chat opens it, and outlines its button when it is on screen.

---

**Parent:** [[Specs]]
