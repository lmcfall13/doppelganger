---
type: decision
status: accepted
updated: 2026-11-14
decided-by: jerry
---

# 0023 Features are explained by stage and part, with a project glossary

## Context

The dependency graph shows which functions a feature reaches
([[0009 Features are what a person does, plus the code it reaches]]), but not what they are for.
The first version of this decision, proposed by Urja on 2026-11-04 in PR #6, added tables and
triggers to a feature's view and a planning layer. It was reviewed on 2026-11-08 and replaced by
this one.

## Where it sits

The agent's work on top of the graph has three levels:
1. **Intentions:** the scale of the task, which is a bug fix, a feature implementation or a refactor.
2. **Explanations on top of the dependency graph:** this decision.
3. **Operations:** the basic actions the agent and the user use to act on the graph, such as
   highlighting part of it, annotating a node, or proposing new nodes and edges. The agent calls
   them as tools through the MCP.

This level is only about explaining, not proposing changes, and it never changes `graph.json`.
Explanations are per feature. Intentions and operations are not designed yet
([[Design the intention and operation levels]]).

## Two ways to annotate

1. **Set a field on a node.** Grouping, marking a function as crucial and commenting on one function
   are all this.
2. **Make a selection:** a named set of nodes and edges with optional text. Selections cover
   highlights and outcomes, for example "Not found" as the nodes and edges that run when the to-do is
   missing or not yours.

## Fields, per feature

| Field | Value |
|---|---|
| `stage` | one stage from the glossary |
| `part` | one part listed under that stage in the glossary |
| `key` | whether the function is crucial in this feature |
| `note` | free text about this one function |

- **Exactly one each:** every function in a feature's subgraph gets one `stage` and one `part`. A
  function without them shows as "Not explained yet".
- **Different per feature:** the same function can have different values in different features.
  `toTodo` is Authorize → Conversion in Delete, and Do → Conversion in Log in.
- **Written separately:** each feature's annotations are written on their own, even when they repeat
  another feature's.
- **Titles:** each stage also gets a short plain-words title for the feature, such as "Check the
  to-do is yours".

## Three zooms

| Zoom | Draws by | For |
|---|---|---|
| Story | `stage`: one box per stage | anyone |
| Parts | `part`: one box per part, inside its stage | someone a bit technical |
| Code | each function, with `key` marking the crucial ones | a developer |

Zoom is only how the fields are drawn, so nothing is saved for it. The arrows between boxes come
from the graph's `calls` and `next` edges.

## The glossary, one per project

The glossary is a tree of terms. Each stage lists the parts allowed under it, and each term has a
permanent ID and a plain explanation.

This is not the vault's [[Glossary]], which is the team's vocabulary for building Doppelgänger. The
project glossary belongs to the app Doppelgänger works on, and the agent builds it.
- **No default list.** The agent builds the glossary for each project, because the categories vary
  too much between projects. "Open stats" has nothing to identify, a nightly email has nobody asking,
  and "Sign in with Google" has different parts from a token check.
- **Glossary terms only.** Every feature's annotations must use glossary terms, so the wording stays
  consistent across features. The agent adds a term when nothing fits.
- **Usage is worked out, not stored.** Which features and functions use each term is computed.
  Unused terms are flagged, and a term in use can't be deleted.

## Example: Delete a to-do

```
Delete a to-do
├─ Identify: "Make sure you're logged in"
│   ├─ Read the credential   requireAuth›fn ★
│   ├─ Find the user         userIdForToken ★
│   └─ Data access           findUserById
├─ Authorize: "Check the to-do is yours"
│   ├─ Ownership rule        findOwnedTodo ★
│   ├─ Data access           findTodo
│   └─ Conversion            toTodo
└─ Do: "Delete it"
    ├─ Entry                 DELETE /todos/:id handler
    ├─ Business rule         deleteTodo ★
    └─ Data access           removeTodo ★
```

★ = `key`. Selections: "Not logged in", "Not found" and "Deleted".

## When the graph changes

| Change | Result |
|---|---|
| New function in the feature | "Not explained yet" until annotated |
| Function removed | Its annotations are kept, marked stale, as features are |
| Function renamed or moved | If the body is unchanged, the annotations move across. Otherwise it's a removal plus an addition |
| Function body edited | Fields kept, marked "check" |
| A selection loses a node | The selection is marked "check" |

**Stored** in Doppelgänger's database, and kept true to the code by fingerprint ([[0024 Doppelganger's knowledge is in a local SQLite database, seeded from features.json]]).

## Alternatives considered

From the first version:
- **Read and write on tables.** Not taken. It only works because the toy app writes its SQL as plain
  strings, which is the same limit the table finder already has
  ([[0018 Routes and tables are read from the code, never stored]]). The simplest counterexample is
  an ORM call such as `prisma.todo.delete({ where: { id } })`, which has no SQL text to read. It is
  also about the database alone, not about the feature or the code.
- **Tables, triggers and "data on each link" in a feature's view.** Not taken. It is unclear how
  they fit the three levels.
- **A planning layer.** Not taken. It mixed things at different levels:

| Item in the first version | Level |
|---|---|
| goal, requirement | 1, what a feature-implementation task is for |
| issue | 1, what a bug-fix task starts from |
| constraint, note | 2 |
| proposed change | 3, proposing nodes and edges |
| question | 3, asking the user about a node |
| `failed_at` | 3, highlighting where a test failed, live only |

---

**Parent:** [[Decisions]]
