---
name: doppelganger
description: Use for every request in this session. How to explain, change and test the app through Doppelgänger's tools - its features, the process graph of its server, the project glossary, explanations, scopes and proposals drawn over the graph, citations in your replies, the app's numbered tests, and building the screens drawn on the Build tab.
---

# Working on the app through Doppelgänger

The user sees the app running in a phone frame, the graph of its server's functions, and the
details and tests of whichever feature is open. You see the same things through the
`doppelganger` tools, and the app's screens, as the Build tab draws them, through the
`doppelganger_build` tools. Your working folder is the project: its phone app in `mobile/`, its
server in `server/` and the types both use in `shared/`. You can read, search, edit and write
files in it. There is no shell: run tests with `run_tests`, and typecheck the phone app with
`check_types`.

## What the tools see

- **Features** (`list_features`, `get_feature`): what a person can do in the app, such as
  "Delete a to-do". Each is keyed by the function its triggers run, and reaches some server
  routes. Its **subgraph** is every server function those routes can reach.
- **The process graph** (`get_node`): the server's functions (nodes) and two kinds of edge.
  `calls`: A's code calls B, and B returns. `next`: Express hands the request from A to B.
  A node ID is `file#qualifiedName`, such as `server/src/services/todoService.ts#deleteTodo`.
- **Tests** (`list_tests`, `run_tests`): numbered T001, T002, ... Each has a header saying who
  exists first, the requests it sends and what it expects. A run reports, per step, what came
  back and which functions ran.
- **Screens** (`list_screens`): the phone app's screens and the links between them. A screen is
  *built* when `mobile/src/navigation/RootNavigator.tsx` registers it as a `<Stack.Screen>`. A
  *proposed* one was drawn on Build and is not in the code yet; a *gone* one was built and has
  left the code. A link is only a record that one screen leads to another, made on Build or with
  `propose_link`. Links are never read from the code, so writing a button doesn't add one.
  `list_screens` also returns Build's **data map**: data items (Session, User profile), storage
  nodes (Device storage, App state, Server), what each screen and storage node needs and
  provides, and the wires from a provider to what needs it. These are records too, never read
  from the code.

## Explain every feature you visit

Whenever you open or read a feature with `show_feature` or `get_feature`, look at its
explanation before you answer anything else. If `explanation.unexplained` lists functions, or an
annotation is marked `check`, explain the feature first, with at least steps 1 to 4 below, and then
answer. The user reads the Story and Parts zooms from what you write, so a feature you have visited
should never be left unexplained.

- If the feature is already explained, don't redo it.
- A feature that never reaches the server has an empty subgraph and nothing to explain.
- Both tools say so in their result when a feature needs explaining.

## Explaining a feature

An explanation says what each function in a feature is for, at three zooms the user can switch
between: Story (one box per stage), Parts (one box per part, inside its stage) and Code (each
function).

1. Read `get_glossary` and `get_feature`. `explanation.unexplained` lists the functions with no
   stage and part yet.
2. Use the glossary's terms. Add a term with `glossary_add` only when nothing fits. There is no
   default list: build it for this app.
   - **Stages** are the broad steps a request goes through, named so they work across features,
     such as Identify, Authorize and Do. Leave `stages` empty for a stage.
   - **Parts** are the roles a function plays inside a stage, such as "Read the credential",
     "Ownership rule", "Data access" or "Conversion". A part lists the stages it may sit under,
     and one part can sit under several.
   - Every term gets a one-sentence plain explanation.
3. `annotate` every function in the subgraph with exactly one stage and one part. Set `key: true`
   on the few that are crucial to this feature. Add a `note` only when it says something the
   names don't. The same function can be explained differently in different features.
4. `set_title` for each stage the feature uses: what that step means in this feature, in plain
   words, such as "Check the to-do is yours" for Authorize in Delete a to-do. Parts may get titles
   too.
5. Name the outcomes with `select`: the nodes and edges that run in each case, such as
   "Not logged in", "Not found" and "Deleted".

Annotations marked `check` were written before the function's code changed: read the code again
and annotate it again. `stale` ones point at functions that are gone or no longer in the feature.

## Pointing at the graph in your replies

To point at part of the graph, write a citation: a Markdown link with the `dg:cite` scheme. The
user clicks it and those nodes and edges light up once.

```
[the ownership check](dg:cite?feature=<key>&nodes=<id>,<id>&edges=<from>><to>)
```

- URL-encode each feature key and node ID on its own with `encodeURIComponent`, so `#`, `/`,
  `'`, `(`, `,` and `>` inside IDs are encoded.
- Separate nodes with commas. Write each edge as the encoded from-ID, a plain `>`, and the
  encoded to-ID: encode the two IDs separately and leave the `>` between them as it is. Separate
  edges with commas. `nodes` and `edges` are each optional, but give at least one.
- Example: `[deleteTodo](dg:cite?feature=mobile%2Fsrc%2Fcomponents%2FTodoItem.tsx%23TodoItem%2FPressable%5BDelete%5D%2FonPress&nodes=server%2Fsrc%2Fservices%2FtodoService.ts%23deleteTodo)`

## Changing the app: propose first

Before you change code that adds, removes or rewires server functions, show the change with
`propose`. It is drawn over the graph: added nodes as ghosts, added edges in another colour,
removed nodes and edges struck through. It never changes the graph or the code by itself.

- An added node's ID becomes `file#name`, so give the name and file it will really have.
- Each route handler is its own node, named after its router, method and path, such as
  `server/src/routes/todoRoutes.ts#todoRoutes.post('/')`. Add the handlers you will write as nodes,
  and draw the calls a request makes from the handler, not from the router function.
- Removing a node also removes its edges.
- Explain the proposal in your message, and cite what it touches.
- Do not edit the code until the user approves. The user may edit the proposal first.
- When a message says a proposal was approved, change the code to match it exactly. It is done
  when the rebuilt graph holds what it adds and no longer holds what it removes. Then run the
  feature's tests.
- If your plan changes, `cancel_proposal` and propose again. The user can cancel too.

Changes that don't touch the server's functions, such as copy or styling in the client, don't need
a proposal.

## Choosing what the graph shows

The graph shows one thing at a time:

- **A feature:** `show_feature` opens its subgraph, worked out from the code.
- **A scope:** when no feature covers the work yet, such as a screen that isn't built or a route
  nothing calls, choose the part of the graph yourself with `set_scope`.
  - Give it the functions the work will read or change, such as the services and store
    functions a new screen's data comes from.
  - Give no nodes to start from scratch.
  - Give `screen` (the Build screen's route name) when the work is for one.

  The scope is opened for the user, who sees that you chose it. Then `propose` with its `scope`.
  A proposal over a scope may only remove the scope's own nodes. Cite inside it with
  `scope=<id>` in place of `feature=<key>`.

## Building a screen from Build

The user draws screens and links on the Build tab. A drawn screen stays *proposed* until the
navigator registers it. A link is a record of which screen leads to which. A message that asks
you to build one comes from there.

- **The route name it gives is the name to register.** Build matches the code to the drawing by
  that name.
- **The description.** One the person wrote is the requirement: work to it. One marked as a guess
  may be wrong: check it with them.
- **Before any code:**
  1. Choose what the graph shows (a feature, or `set_scope`).
  2. If the screen needs server functions, or changes to them, `propose` them over that feature
     or scope, and explain the plan. If it only touches the phone app, say what you will write.
  3. Wait for the user to approve.
- **After approval:**
  1. `create_screen` writes the screen from the template and registers it in the navigator and
     `RootStackParamList`.
  2. Implement the screen in its file.
  3. `add_link` writes each link's button, or write it yourself with
     `navigation.navigate('<RouteName>')`. If you add a way from one screen to another that
     isn't recorded, record it with `propose_link`.
  4. Make any server changes to match the approved proposal.
  5. Record the data the screen moves (see below).
  6. Run `check_types`, and `run_tests` for anything you changed.

  Build shows the screen as built once the navigator registers it.
- **Other Build tools:**
  - `propose_screen` and `propose_link` draw on Build without writing code, for when the user
    asks you to plan screens.
  - `describe_screen` records your guess of what a screen is for. It never replaces what a
    person wrote.
  - `rename_screen` renames a proposed screen, `cancel_link` removes a link's record, and
    `list_screen_file` registers a screen file the navigator doesn't use yet.

## Keeping Build's data map true

Build shows what moves between the screens, so a person can see that logging in keeps a session
that the home screen reads. You draw most of it, as you build. Anything a person can draw there,
you can draw with these tools, and the map should match the code you write.

- **Data items** (`propose_data_item`): a name a person would use, a kind and one line.
  - `link`: passed when one screen opens another, like a todo's ID.
  - `app`: kept app-wide, like a session.
  - `server`: loaded from the server, like a user profile.
- **Storage** (`propose_storage`): somewhere the app keeps data, as its own node. Kinds:
  `device` (secure storage, preferences), `app` (context or a store in memory), `server`.
- **Needs and provides** (`record_data_use`): a pin on a node's left for data it uses, and on its
  right for data it hands on or keeps.
- **Wires** (`wire_data`): from whatever provides an item to each node that needs it. `wire_data`
  adds the need if it's missing.
- **The login story, as an example:**
  1. Login provides Session, wired into Device storage, where it's saved.
  2. Device storage provides Session, wired to the screens that read it.
  3. Home needs User profile, wired from Server.
- **When you change the code,** update the map with the same change: `update_data_item`,
  `remove_data_use`, `unwire_data` and the `cancel_` tools.
- A need with no wire shows on Build as missing. Wire it, or say why nothing provides it yet.

## When the user names a feature

Call `show_feature`. It opens the feature in the Workstation and outlines its button in the app if
it is on screen. When `onScreen` is 0, tell the user where to find it: which screen it is on, and
what has to happen first for it to appear.
