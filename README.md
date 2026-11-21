# Doppelgänger

An interactive shared engineering state for agentic software engineering. It is one typed graph
that both a developer and a coding agent can read and edit. This is the CS 329M (Autumn 2026)
project of Jerry Yin, Luke McFall, Urja Kohli and Tim Tan.

## Repo layout

| Path | What it is |
|---|---|
| `vault/` | The team's Obsidian vault: the task board, project state, decisions, logs, meetings and research. **Open this folder in Obsidian, not the repo root.** |
| `AGENTS.md` | The operating guide for AI agents. Claude Code, Codex and Cursor all start here. |
| `projects/` | The projects Doppelgänger works on, one folder each, all with the same layout: an Expo app in `mobile/`, an Express server in `server/` and shared types in `shared/`. `projects/todo-app/` is the toy app the first graph was built from (see its `README.md`); **New project** in Doppelgänger adds a folder beside it. |
| `doppelganger_util/` | The Doppelgänger tool: the extractor (graph, interactions, routes, tables, test headers, screens), the graph server (API, test runner, app proxy, agent panel), the two MCP servers, the new-project template and the page (Projects, Build, Workstation and Stack Overview). `npm run dg` starts it. See its `README.md`. |

What the graph is and how it is built: `vault/Specs/Graph and Feature Spec.md`. What is in
progress: `vault/Project State.md`.

## Getting started

1. Clone the repo.
2. In Obsidian, choose **Open folder as vault** and pick `vault/`.
3. Read `vault/Doppelganger.md` and `vault/Project State.md`.
4. Find work on `vault/Tasks/Tasks.md`.
