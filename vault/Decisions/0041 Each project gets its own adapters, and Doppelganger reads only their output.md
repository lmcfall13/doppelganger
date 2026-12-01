---
type: decision
status: accepted
updated: 2026-12-01
decided-by: jerry
---

# 0041 Each project gets its own adapters, and Doppelganger reads only their output

The rules are Jerry's, from his reviews of PR #9 and PR #11. Urja built the adapter runner, the
contracts and the Import flow (`urja-adapter-runner`). The branch `Jerry-adaptation-test` applies the
PR #11 review and adapts a real app, Mirador ([[Adapter Trial Mirador]]). What each adapter type
outputs is in [[Adapters]]; how a project is imported is in [[Import Spec]].

## Context

Jerry wants an Import feature. The first draft reshaped an imported app until Doppelgänger's readers
could read it. The trial on lab1-todoApp ([[Adapter Trial lab1-todoApp]]) showed how fragile the readers
are: `asyncHandler` and a custom `<Button>` hid most routes and actions, and the fixes changed the app's
own code. Jerry's answer was to move the abstraction up a level: each project gets its own adapters.

## Decision

- **An adapter is a script written for one project** that gives Doppelgänger one thing it needs from
  it. **Doppelgänger only reads adapter outputs.**
- **Every project has its own adapters, the to-do app included.** They are files in the project's
  `.doppelganger/adapters/`, listed in `.doppelganger/adapters.json`. There is no adapter inside
  Doppelgänger ("stock" adapters are gone). A project made from the template gets the template's scripts.
- **Adapters share code through the kit** (`doppelganger_util/adapters/src/kit`): the extractor's
  readers, a Jest and Vitest runner, and SQLite readers. An adapter loads it from `DG_KIT`. The kit's
  readers take what differs between projects (handler wrappers, how the client calls the server, the
  project's own buttons); what a project does that they don't read, its adapter reads with its own code.
- **Each type has one fixed output, its contract.** There are 10 types.
- **One place for each fact.** Routes come only from the Routes adapter (`routes@2`: the handler, and
  what runs before it). The Graph adapter (`graph@2`) says which functions there are and who calls
  whom. Doppelgänger puts the two together, and matches the Interactions adapter's calls to the routes.
- **No guessing.** If an adapter cannot read something exactly, it says so (`unresolved`, or `unavailable`).
- **Two ways to build one:** read the project as it is, or change the project's format where the
  contract is a format (tests: numbers and headers). **No refactoring the app's own code.**
- **One environment per project**, the to-do app included. The repo's own install covers only
  `doppelganger_util/*`. A project's Run adapter lists its install steps. This replaces 0031's shared install.
- **Keys** (a database address, a login secret) are kept in the person's home folder
  (`~/.doppelganger/keys/`), outside the project and the repo. The app gets the ones its Run adapter
  names; an adapter gets the ones its `adapters.json` entry names under `needs`. Nothing else gets them,
  and the agents' file tools are refused in that folder.
- **Importing:** imported code is out of git by default. One Approve, of a few plain lines. While
  the import runs, every agent may write only adapters and tests, and only Doppelgänger writes the
  import's records. When the import is finished the limits lift, and the project is worked on like any other.
- A test that ran none of the app's functions is flagged as not testing the app.

## Alternatives considered

- **Reshape the app to fit the readers** (the first draft). Ruled out: it changes app code and only
  works for apps written like the to-do app.
- **Adapters that live inside Doppelgänger for apps shaped like the to-do app** ("stock" adapters,
  built first). Taken out: on any other app they gave wrong answers in the right shape (3 of 12 routes
  on lab1), and they made two paths where one is enough.
- **Routes written on the graph as well as in the Routes adapter** (built first). Taken out: two
  copies of one fact can disagree.
- **Approve each change.** Not taken: the plan is a few lines.
- **Keys kept in the project's `.doppelganger/env`** (built first). Taken out: the file was kept from
  git only by the import's own ignore file, and the project's folder is where agents and adapters work.

## Consequences

- The service reads projects only through adapters: the graph, routes, interactions, table use,
  tests and test runs, screens, starting the app, and the Database tab. What still reads the app's
  files directly is Luke's Design tab (the screen writer and `fake.ts`) and the code panel.
- Each adapter is its own process, so a first read of a project takes a few seconds per adapter.
  At most three run at once.
- **Installing and starting run the project's own code on the person's machine.** The Approve says so.
- Adapters are part of the project: when code is added in a way an adapter doesn't read, the adapter
  has to be fixed. The Build agent has the `adapt` skill on an imported project for that.
- Open, for Luke and Urja: what the Design tab does on an imported app.
- Revisit if most adapters of real apps end `unavailable`.

---

**Parent:** [[Decisions]]
