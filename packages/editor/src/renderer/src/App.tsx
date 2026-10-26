import {
  Background,
  BackgroundVariant,
  type Connection,
  Controls,
  type IsValidConnection,
  type OnConnectEnd,
  Panel,
  ReactFlow,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react'
import { useCallback, useState } from 'react'

import seedFile from './graph/add-todo.graph.json'
import { fromFile, type GraphFile, toFile } from './graph/file'
import { ModeContext } from './graph/mode'
import { canConnect, pinAt, wireFor, withWire } from './graph/rules'
import { blankScaffold, scaffoldFrom } from './graph/scaffold'
import type { DataType, GraphEdge, GraphMode, IntentFlowNode } from './graph/schema'
import { dataTypeColor } from './graph/theme'
import { IntentNode } from './nodes/IntentNode'

// The seed is the Level 2 graph for adding a to-do. No node has code under it yet; the
// "implemented" statuses are there so both looks show.
const seed = fromFile(seedFile as GraphFile)

const nodeTypes = { intent: IntentNode }

export function App() {
  const [nodes, setNodes, onNodesChange] = useNodesState<IntentFlowNode>(seed.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<GraphEdge>(seed.edges)
  const [mode, setMode] = useState<GraphMode>(seed.mode)
  const [filePath, setFilePath] = useState<string>()
  const { getNodes, screenToFlowPosition, fitView } = useReactFlow<IntentFlowNode, GraphEdge>()

  const isValidConnection: IsValidConnection<GraphEdge> = useCallback((c) => canConnect(getNodes(), c), [getNodes])

  const onConnect = useCallback(
    (c: Connection) => setEdges((eds) => withWire(eds, wireFor(getNodes(), c))),
    [getNodes, setEdges],
  )

  // Dropping a wire on empty canvas places a scaffold node already wired to it.
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, state) => {
      if (state.isValid || !state.fromNode || !state.fromHandle) return
      if (!(event.target instanceof Element) || !event.target.classList.contains('react-flow__pane')) return
      const pin = pinAt(getNodes(), state.fromNode.id, state.fromHandle.id)
      if (!pin) return

      const { clientX, clientY } = 'changedTouches' in event ? event.changedTouches[0] : event
      const fromOutput = state.fromHandle.type === 'source'
      const { node, handle } = scaffoldFrom(pin, fromOutput, screenToFlowPosition({ x: clientX, y: clientY }))
      const from = { node: state.fromNode.id, handle: state.fromHandle.id ?? null }
      const c: Connection = fromOutput
        ? { source: from.node, sourceHandle: from.handle, target: node.id, targetHandle: handle }
        : { source: node.id, sourceHandle: handle, target: from.node, targetHandle: from.handle }

      setNodes((ns) => [...ns, node])
      setEdges((eds) => withWire(eds, wireFor([...getNodes(), node], c)))
    },
    [getNodes, screenToFlowPosition, setNodes, setEdges],
  )

  const addNode = () => {
    const center = screenToFlowPosition({ x: window.innerWidth / 2, y: window.innerHeight / 2 })
    setNodes((ns) => [...ns, blankScaffold(center)])
  }

  const open = async () => {
    const opened = await window.api?.openGraph()
    if (!opened) return
    try {
      const graph = fromFile(JSON.parse(opened.json) as GraphFile)
      setNodes(graph.nodes)
      setEdges(graph.edges)
      setMode(graph.mode)
      setFilePath(opened.path)
      requestAnimationFrame(() => fitView())
    } catch (err) {
      window.alert(`Could not open ${opened.path}: ${String(err)}`)
    }
  }

  const save = async () => {
    const saved = await window.api?.saveGraph(toFile(mode, nodes, edges), filePath)
    if (saved) setFilePath(saved)
  }

  const noDisk = window.api ? undefined : 'Saving and opening need the Electron app'

  return (
    <ModeContext.Provider value={mode}>
      <div className="editor">
        <header className="toolbar">
          <strong className="toolbar__name">Doppelgänger</strong>
          <span className="toolbar__file">{filePath ?? 'Add a to-do (seed)'}</span>
          <div className="toolbar__mode" role="radiogroup" aria-label="Mode">
            {(['prototype', 'production'] as const).map((m) => (
              <button key={m} role="radio" aria-checked={mode === m} onClick={() => setMode(m)}>
                {m === 'prototype' ? 'Prototype' : 'Production'}
              </button>
            ))}
          </div>
          <button onClick={addNode}>Add node</button>
          <button onClick={open} disabled={!window.api} title={noDisk}>
            Open
          </button>
          <button onClick={save} disabled={!window.api} title={noDisk}>
            Save
          </button>
        </header>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onConnectEnd={onConnectEnd}
          isValidConnection={isValidConnection}
          deleteKeyCode={['Backspace', 'Delete']}
          colorMode="dark"
          fitView
        >
          <Background variant={BackgroundVariant.Lines} gap={24} color="#2a2c30" />
          <Controls />
          <Panel position="bottom-right" className="legend">
            {(Object.entries(dataTypeColor) as [DataType, string][]).map(([type, color]) => (
              <span key={type}>
                <i style={{ background: color }} />
                {type}
              </span>
            ))}
          </Panel>
        </ReactFlow>
      </div>
    </ModeContext.Provider>
  )
}
