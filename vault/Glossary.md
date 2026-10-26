---
type: note
status: active
updated: 2026-10-26
---

# Glossary

**One meaning per term.** Four people's agents will drift to four meanings unless this note
pins each term down. Add terms as they come up. To change a definition, record the reason in
[[Decisions]].

| Term | Meaning |
|---|---|
| **Shared engineering state** | The one typed graph that both the human and the agent read and edit. It holds program structure and engineering context together |
| **Node** | A thing in the graph. *Program* nodes: repository, module, file, function, test. *Engineering* nodes: objective, constraint, hypothesis, proposed change, comment, verification result |
| **Edge** | A typed relation between nodes. There are four families: structural (`contains`), dependency (`calls`), verification (`verified-by`), and engineering (`modifies`) |
| **Provenance** | Where a node or edge came from: *extracted* from code, an *agent* hypothesis, or a *human* judgment |
| **Encode** | Code → graph. An extractor reads source and emits the graph. Also said as "code to graph". *Working definition, 2026-10-10* |
| **Decode** | Graph → code. The agent reads the graph and writes code. Also said as "graph to code". *Working definition, 2026-10-10* |
| **Abstraction level** | How far a view of the graph is from the code. The bottom levels sit closest to code (files, functions, calls) and are extracted. The top levels are human-designed, for example front end / back end / services / database. **For decode, Level 1 = app states (screens), Level 2 = transition logic between two states** ([[0006 Level 1 is app states and Level 2 is transition logic]]) |
| **Exec pin** | A pin that carries control flow: what runs next. Drawn larger, as an arrow, in a node's top rows (from Unreal Engine Blueprints). An exec output runs one thing next. An exec input can be reached from many places |
| **Data pin** | A pin that carries one typed value. Its color is its type. A data input reads one wire, and a data output can feed many |
| **Section** | Where a node's code runs: App, Server or Database. Each is a lane on the canvas, and a node's lane is its section ([[0009 The graph is split into App Server and Database sections]]) |
| **Trace** | The path a flow takes from where it starts, such as a button on a screen, through every node it runs, in order |
| **Node catalog** | The fixed set of node kinds a user can place (Call server, Query, Reply and more). Each one sets its pins, its settings and its color ([[0010 Nodes come from a catalog with fixed pins]]) |
| **Scaffold node** | A node the user has placed but that has no code under it yet. Shown dashed. Who fills it depends on the mode |
| **Prototype mode / Production mode** | Who writes the code under scaffold nodes. In prototype mode the agent does, so the user can move fast. In production mode the user does, with the agent assisting |
| **Serialization** | How the graph is written down: on disk (JSON in git), or in the agent's context (JSON, outline, or Mermaid, still to be tested). This is separate from encode and decode |
| **Round trip** | Decode a graph G into code, then encode that code back into G′. The G vs. G′ diff measures graph–code fidelity |
| **Toy app** | The multi-user todo app in `examples/todo-app/` (Expo client + Express server) that the first graph is built from. It is a test fixture, not the product |
| **Reference graph** | A hand-drawn graph for a task, treated as ground truth |
| **Project inception** | An eval setting: build a small web app starting from an empty graph. First priority |
| **Scoped extension** | An eval setting: add one component to an existing small app and change nothing else. Only if time permits |
| **B1 / B2 / D** | The eval conditions. **B1** is chat only. **B2** is chat plus a graph extracted from code. **D** is the full system, starting from the reference graph |

---

**Parent:** [[Doppelganger]]
