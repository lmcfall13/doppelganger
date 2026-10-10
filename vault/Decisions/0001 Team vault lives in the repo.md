---
type: decision
status: proposed
updated: 2026-10-10
decided-by: luke
---

# 0001 Team vault lives in the repo

## Context

Four people and their AI agents need a shared place for tasks, project state and reasons. Agents
read files much more reliably than they read issue trackers or chat history.

## Decision

- The team's notes live in an **Obsidian vault at `vault/`** in the code repo. The repo root is
  not the vault, because Obsidian would index `node_modules` and build output and flood search
  and graph view.
- **Tasks are one file each** in `Tasks/`, and the board is a Bases query. With four people
  committing at once, a single shared list would conflict on almost every merge.
- **Logs are one file per person per ISO week**, for the same merge reason.
- `AGENTS.md` at the repo root is every agent's entry point.

## Alternatives considered

- **GitHub Issues and Projects:** the standard tool, with notifications and assignment emails.
  But agents need API access to read it, and it sits apart from the code and the reasons.
- **Vault at the repo root:** one less folder, but noisy, for the indexing reason above.

## Consequences

- Teammates who do not use Obsidian still get plain markdown with frontmatter, but no rendered
  board.
- Proposed by Luke on 2026-10-10. **The group still has to confirm it.** See open decisions 5–6 in
  [[Project State]].

---

**Parent:** [[Decisions]]
