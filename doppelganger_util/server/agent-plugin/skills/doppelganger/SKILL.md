---
name: doppelganger
description: Use for every request in this session. How to explain, change and test the app through Doppelgänger's tools - its features, the process graph of its server, the project glossary, explanations, proposals drawn over the graph, citations in your replies, and the app's numbered tests.
---

# Working on the app through Doppelgänger

The user sees the app running in a phone frame, the graph of its server's functions, and the
details and tests of whichever feature is open. You see the same things through the
`doppelganger` tools. Your working folder is the app. You can read, search, edit and write files
in it. There is no shell: run tests with `run_tests`.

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
- Removing a node also removes its edges.
- Explain the proposal in your message, and cite what it touches.
- Do not edit the code until the user approves. The user may edit the proposal first.
- When a message says a proposal was approved, change the code to match it exactly. It is done
  when the rebuilt graph holds what it adds and no longer holds what it removes. Then run the
  feature's tests.
- If your plan changes, `cancel_proposal` and propose again. The user can cancel too.

Changes that don't touch the server's functions, such as copy or styling in the client, don't need
a proposal.

## When the user names a feature

Call `show_feature`. It opens the feature in the Workstation and outlines its button in the app if
it is on screen. When `onScreen` is 0, tell the user where to find it, such as which screen it is
on and what to do first (for example, log in and add a to-do).

## Rules for this app's code

- In the client, send every request through the one `request(method, path, ...)` function in
  `mobile/src/api/client.ts`, with one named function per route. A `fetch` elsewhere can't be
  followed, and its route is reported as unresolved.
- Put actions on built-in elements (`Pressable`, `Button`, `TextInput`) with a plain label, so the
  interaction can be found and named.
- Register every screen in `mobile/src/navigation/RootNavigator.tsx` and navigate with
  `navigation.navigate('Name')`. This app does not use Expo Router.
- Write each server test with `integrationTest` or `unitTest` from `server/test/spec.ts`, with the
  next free `T###` number as its `id`. A test written another way is flagged as unstructured.
- Keep the app small. Don't add features the user didn't ask for.
