# AGENTS.md

The operating guide for AI agents working in the Doppelgänger repo. Read it first, every session,
whatever tool you run in. `CLAUDE.md` points here.

This file says **how to work**. `vault/Doppelganger.md` says **where things are**.
`vault/Project State.md` says **what is true right now**.

## Read before working

In order:

1. **This file.**
2. **`vault/Project State.md`**: this week's goal, what is in flight, what is blocked, and the
   open questions.
3. **`vault/Glossary.md`**: the project's terms each have one meaning, so use them that way. If
   a term you need is missing, add it.
4. **The task note you are working on** in `vault/Tasks/`, plus any decision it links to.

Read nothing else by default. Navigate from `vault/Doppelganger.md` when you need more.

## What lives where

| Thing | Owner of the truth |
|---|---|
| Shape of the code, schema types, behavior | **The code.** Notes link to it and never paraphrase it |
| *Why* the code is the way it is | `vault/Decisions/` |
| What is happening now | `vault/Project State.md` |
| Who is doing what | `vault/Tasks/`, one file per task |
| What happened | `vault/Log/`, one file per person per week |
| What a word means | `vault/Glossary.md` |

**One fact lives in one place.** When you are about to restate something another note already
says, link to it instead. Duplicated facts drift apart.

## Vault rules

- **Every note has frontmatter:** `type`, `status`, `updated` (YYYY-MM-DD), plus the fields its
  template adds. Templates are in `vault/Templates/`. Unknown values are left empty. Never guess
  them.
- **Every note ends with a `**Parent:**` link** to its folder's map note (`Tasks.md`,
  `Decisions.md`, and so on). **Add the note to that map in the same edit.** That does not apply
  to tasks, which a query finds.
- **Wikilinks resolve by filename across `vault/`**, so filenames must be unique and specific.
  Never use `notes.md` or `index.md`.
- **Link code by repo-relative path**, for example `packages/schema/src/node.ts:42`.
- **Never invent dates, numbers or results.** Mark anything unverified as `status: draft` and
  say what would confirm it.

## Tasks

- **One task, one file** in `vault/Tasks/`, made from `Templates/Task Template.md`. The filename
  is the task, written as an imperative ("Write schema v0").
- `status` is one of `todo`, `doing`, `blocked`, `review`, `done`. `owner` is a teammate's first
  name in lowercase. `week` is an ISO week (`2026-W42`).
- **An agent may move a task to `review`** once the done condition in the task is met, with the
  commit linked. **Only a person moves it to `done`.**
- Never keep a checklist of tasks inside another note. The board in `Tasks/Team Board.base` is a
  query, and it only sees task files.

## Write back before the session ends

1. **Update your lane's section of `vault/Project State.md`.** Overwrite it, don't append. It
   should read as the current truth.
2. **Append to your log**, `vault/Log/<ISO week> <Name>.md`: what was done, what is next, and
   what was surprising. Create it from `Templates/Log Template.md` if this week's file does not
   exist yet.
3. **Update the status of any task you touched.**
4. **If you made a choice someone could reasonably undo**, record it in `vault/Decisions/`.
   When a decision stops being true, delete it and say in the replacing decision what it
   replaced. Git history keeps the old text.

## Never commit

- API keys or `.env` files. Use `.env.example` with empty values.
- Any user-study participant's name or personal data. Use participant IDs.
- Per-person Obsidian state (`workspace.json`). `.gitignore` already covers it.

## Commits

Make small commits. Put the **why** in the message body. When code and its decision or task
update belong together, put them in the same commit.
