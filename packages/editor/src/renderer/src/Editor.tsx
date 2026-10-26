import {
  Background,
  BackgroundVariant,
  type Connection,
  Controls,
  type IsValidConnection,
  type OnConnectEnd,
  ReactFlow,
  useEdgesState,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useStore,
} from '@xyflow/react'
import { type DragEvent, useCallback, useContext, useEffect, useMemo, useState } from 'react'

import { Wire } from './edges/Wire'
import { catalog, createNode } from './graph/catalog'
import { ModeContext, TraceContext } from './graph/context'
import { fromFile, type GraphFile, toFile } from './graph/file'
import { boxesOf, intoLane, laneShapes, sectionAt, shapesBounds } from './graph/layout'
import { canConnect, pinAt, wireFor, withWire } from './graph/rules'
import { scaffoldFrom } from './graph/scaffold'
import type { GraphEdge, GraphMode, GraphNode, NodeDefId } from './graph/schema'
import { seedFile } from './graph/seed'
import { type TraceStart, traceFrom } from './graph/trace'
import { Lanes } from './Lanes'
import { IntentNode } from './nodes/IntentNode'
import { ScreenNode } from './nodes/ScreenNode'
import { Palette, PALETTE_MIME } from './Palette'
import { TracePanel } from './TracePanel'

const nodeTypes = { intent: IntentNode, screen: ScreenNode }
const edgeTypes = { wire: Wire }

const seed = fromFile(seedFile)

/** The graph canvas, with the node palette beside it. */
export function Editor({ onModeChange }: { onModeChange: (mode: GraphMode) => void }) {
  const [nodes, setNodes, onNodesChange] = useNodesState<GraphNode>(seed.nodes)
  const [edges, setEdges, onEdgesChange] = useEdgesState<GraphEdge>(seed.edges)
  const [filePath, setFilePath] = useState<string>()
  const [traceStart, setTraceStart] = useState<TraceStart | null>(null)
  const mode = useContext(ModeContext)
  const { getNodes, screenToFlowPosition, fitView, fitBounds, updateNodeData } = useReactFlow<GraphNode, GraphEdge>()

  // Frame every lane once the nodes are measured, and again whenever the canvas changes size.
  const measured = useNodesInitialized()
  const width = useStore((s) => s.width)
  const height = useStore((s) => s.height)
  useEffect(() => {
    if (measured && width && height) fitBounds(shapesBounds(laneShapes(boxesOf(getNodes()))), { padding: 0.04 })
  }, [measured, width, height, fitBounds, getNodes])

  // The lanes as they are drawn now, optionally leaving one node out (the one being moved).
  const shapesNow = useCallback(
    (without?: string) => laneShapes(boxesOf(getNodes().filter((n) => n.id !== without))),
    [getNodes],
  )

  const trace = useMemo(() => traceStart && traceFrom(nodes, edges, traceStart), [traceStart, nodes, edges])
  const traceValue = useMemo(() => ({ trace, startTrace: setTraceStart }), [trace])

  const isValidConnection: IsValidConnection<GraphEdge> = useCallback((c) => canConnect(getNodes(), c), [getNodes])

  const onConnect = useCallback(
    (c: Connection) => setEdges((eds) => withWire(eds, wireFor(getNodes(), c))),
    [getNodes, setEdges],
  )

  // Dropping a wire on empty canvas places a custom scaffold already wired to it.
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, state) => {
      if (state.isValid || !state.fromNode || !state.fromHandle) return
      if (!(event.target instanceof Element) || !event.target.classList.contains('react-flow__pane')) return
      const pin = pinAt(getNodes(), state.fromNode.id, state.fromHandle.id)
      if (!pin) return

      const { clientX, clientY } = 'changedTouches' in event ? event.changedTouches[0] : event
      const fromOutput = state.fromHandle.type === 'source'
      const shapes = shapesNow()
      const { node, handle } = scaffoldFrom(pin, fromOutput, screenToFlowPosition({ x: clientX, y: clientY }), (p) =>
        sectionAt(shapes, p),
      )
      const from = { node: state.fromNode.id, handle: state.fromHandle.id ?? null }
      const c: Connection = fromOutput
        ? { source: from.node, sourceHandle: from.handle, target: node.id, targetHandle: handle }
        : { source: node.id, sourceHandle: handle, target: from.node, targetHandle: from.handle }

      setNodes((ns) => [...ns, node])
      setEdges((eds) => withWire(eds, wireFor([...getNodes(), node], c)))
    },
    [getNodes, screenToFlowPosition, setNodes, setEdges, shapesNow],
  )

  // A catalog node belongs to one section, so it lands in that lane wherever it is dropped.
  const place = useCallback(
    (defId: NodeDefId, at: { x: number; y: number }) => {
      const shapes = shapesNow()
      const section = catalog[defId].section ?? sectionAt(shapes, at)
      setNodes((ns) => [...ns, createNode(defId, intoLane(shapes, section, at), section)])
    },
    [setNodes, shapesNow],
  )

  const onDrop = (event: DragEvent) => {
    const defId = event.dataTransfer.getData(PALETTE_MIME) as NodeDefId
    if (!catalog[defId]) return
    event.preventDefault()
    place(defId, screenToFlowPosition({ x: event.clientX, y: event.clientY }))
  }

  const addAtCenter = (defId: NodeDefId) => {
    const bounds = document.querySelector('.pane .react-flow')?.getBoundingClientRect()
    if (!bounds) return
    place(defId, screenToFlowPosition({ x: bounds.left + bounds.width / 2, y: bounds.top + bounds.height / 2 }))
  }

  // A custom node can live in any section, so its lane decides which.
  const onNodeDragStop = useCallback(
    (_: unknown, node: GraphNode) => {
      if (node.type !== 'intent' || catalog[node.data.def].section) return
      const center = {
        x: node.position.x + (node.measured?.width ?? 0) / 2,
        y: node.position.y + (node.measured?.height ?? 0) / 2,
      }
      // Leave the node out, or its own lane, which wraps it, would always win.
      const section = sectionAt(shapesNow(node.id), center)
      if (section !== node.data.section) updateNodeData(node.id, { section })
    },
    [updateNodeData, shapesNow],
  )

  const open = async () => {
    const opened = await window.api?.openGraph()
    if (!opened) return
    try {
      const graph = fromFile(JSON.parse(opened.json) as GraphFile)
      setNodes(graph.nodes)
      setEdges(graph.edges)
      setTraceStart(null)
      onModeChange(graph.mode)
      setFilePath(opened.path)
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
    <TraceContext.Provider value={traceValue}>
      <div className="workspace">
        <Palette onAdd={addAtCenter} />
        <section className="pane">
          <header className="pane__bar">
            <strong>Graph</strong>
            <span className="pane__file">{filePath ?? 'Add a to-do (seed)'}</span>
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
            edgeTypes={edgeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onConnectEnd={onConnectEnd}
            isValidConnection={isValidConnection}
            onNodeClick={(_, node) => node.type === 'intent' && setTraceStart({ nodeId: node.id })}
            onNodeDragStop={onNodeDragStop}
            onPaneClick={() => setTraceStart(null)}
            onDragOver={(e) => {
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
            }}
            onDrop={onDrop}
            deleteKeyCode={['Backspace', 'Delete']}
            colorMode="light"
            minZoom={0.1}
          >
            <Lanes />
            <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="#d4d4d0" />
            <Controls showInteractive={false} />
            {trace && (
              <TracePanel
                trace={trace}
                nodes={nodes}
                onFocus={(id) => fitView({ nodes: [{ id }], duration: 400, maxZoom: 1 })}
                onClose={() => setTraceStart(null)}
              />
            )}
          </ReactFlow>
        </section>
      </div>
    </TraceContext.Provider>
  )
}
