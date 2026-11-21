---
type: decision
status: proposed
updated: 2026-11-15
decided-by: luke
---

# 0027 The agent writes a screen through the Claude Code CLI

## Context

Templates can only write blank screens and buttons
([[0026 Apps are started in Doppelganger, written from templates and read back from code]]).
Prototype mode needs an agent to write what a screen actually shows. The team has no API key in the
repo, and each person already has a coding-agent CLI signed in to their own account.

## Decision

- **The agent is a command-line coding agent run headless, behind one interface**
  (`doppelganger_util/server/src/agent.ts`). The first backend is the Claude Code CLI:
  `claude -p … --output-format json`, signed in with the person's own login. No key lives in the
  repo. `DG_AGENT=none` turns it off, and `DG_AGENT_MODEL` picks the model (`sonnet` by default).
- **It is locked down:** file tools only (Read, Edit, Write, Glob, Grep), no shell and no web, edits
  only inside the app's folder, and the person's user settings (hooks, plugins) are not loaded.
  Settings passed down from a parent Claude session are dropped, so the CLI uses the person's own
  login.
- **One screen per run, plus any new screens it needs.** On the Build tab, click a screen, describe
  it, and the agent rewrites that screen's file. When the request needs a place a person goes to that
  doesn't exist yet (a profile, a detail page), the agent makes it as a new screen file,
  `src/screens/<Name>Screen.tsx`, from the template, and opens it with `navigate('<Name>')`. It
  never edits the screen list (`src/screens/index.ts`). Luke, 2026-11-15: asked for a friend's
  profile, the agent built it as a view swapped in with state inside the invite screen, because it
  was only allowed one file, so the map never showed it. Doppelgänger then:
  - adds each new screen file to the screen list itself, and has its description written
    ([[0030 A screen's description is its purpose, and a person's edit is the truth]]),
  - puts back any other file the agent changed or added,
  - reports plainly if the screen lost a link, lost the line new links go above, or no longer
    typechecks,
  - reports a link to a screen that doesn't exist,
  - keeps one Undo, which puts the screen back as it was before the run and removes the screens it
    made.
- **Screen files written anywhere else show on the map.** A `*Screen.tsx` file in `src/screens` that
  exports a `<Name>Screen` component but isn't in the screen list (written by hand, or by an agent
  in a terminal) is read as *unlisted* (`findScreens` in `doppelganger_util/extractor/src/screens.ts`).
  Build shows it on the map as a dashed card, with its links, and **Add to app** adds it to the
  screen list without changing its code. It is never added on its own: a file someone is still
  writing should not become a screen.
- **One run at a time.** A second request while the agent is writing gets a 409.

## Alternatives considered

- **An API key (xAI or Anthropic).** Not taken for now. It would need a shared key and billing. It
  can be a second backend with the same interface.
- **The Cursor CLI.** Not taken. On Luke's machine it is signed in to his work team, not a personal
  account. Its headless mode would fit the same interface.
- **Letting the agent edit any file in the app.** Not taken. One screen per run keeps a change small
  enough to check and undo.

## Consequences

- Each teammate needs the Claude Code CLI signed in to an account that has a Claude plan or credit.
  When the login has no credit, the panel says so and says to run `/login`.
- A run takes tens of seconds and holds the request open (the timeout is 240 seconds). The first
  real run took 13 seconds.
- There are now two agents. The agent panel runs Claude Code through the Agent SDK, with the skill
  and the MCP server ([[0025 The agent runs through the Claude Agent SDK, with an MCP server over the API]]). This one is the Build tab's screen writer, a separate `claude -p` call.
  Open: whether the screen writer should run through the same SDK backend, or become one of the
  panel's operations.

---

**Parent:** [[Decisions]]
