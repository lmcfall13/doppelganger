import { Background, BackgroundVariant, Controls, ReactFlow, useNodesState, useReactFlow, useStore } from '@xyflow/react'
import { useEffect } from 'react'

import { createNode } from './graph/catalog'
import { laneBounds, lanes } from './graph/layout'
import type { GraphNode, NodeDefId, Section } from './graph/schema'
import { Lanes } from './Lanes'
import { IntentNode } from './nodes/IntentNode'

const nodeTypes = { intent: IntentNode }

/** Every definition, and each setting that changes its pins, laid out by section. */
const shelf: Record<Section, [NodeDefId, Record<string, string>?][]> = {
  app: [
    ['request', { method: 'POST' }],
    ['request', { method: 'GET' }],
    ['await'],
    ['check-status'],
    ['if'],
    ['add-to-list'],
    ['show-message'],
    ['custom'],
  ],
  server: [['route', { method: 'POST' }], ['route', { method: 'GET' }], ['validate'], ['reply', { status: '201' }], ['reply', { status: '404' }]],
  database: [
    ['query', { operation: 'insert' }],
    ['query', { operation: 'find' }],
    ['query', { operation: 'update' }],
    ['query', { operation: 'delete' }],
    ['table'],
  ],
}

const libraryNodes: GraphNode[] = lanes.flatMap((lane) =>
  shelf[lane.section].map(([def, config], i) =>
    createNode(def, { x: i * 320, y: lane.y + 60 }, lane.section, {
      status: 'implemented',
      config,
      ...(def === 'table' && { fields: [{ name: 'name', type: 'string' }, { name: 'created', type: 'string' }] }),
    }),
  ),
)

/**
 * The node library: one of every node, for designing them. Settings still work here, so
 * switching a method shows how its pins change.
 */
export function Library() {
  const [nodes, , onNodesChange] = useNodesState<GraphNode>(libraryNodes)
  const { fitBounds } = useReactFlow()
  const width = useStore((s) => s.width)
  useEffect(() => {
    if (width) fitBounds({ ...laneBounds(), width: 2700 }, { padding: 0.04 })
  }, [width, fitBounds])

  return (
    <section className="pane">
      <header className="pane__bar">
        <strong>Node library</strong>
        <span className="pane__file">Every node in the catalog. Change a badge to see its pins change.</span>
      </header>
      <ReactFlow nodes={nodes} edges={[]} nodeTypes={nodeTypes} onNodesChange={onNodesChange} nodesConnectable={false} minZoom={0.1}>
        <Lanes />
        <Background variant={BackgroundVariant.Dots} gap={20} size={1.4} color="#d4d4d0" />
        <Controls showInteractive={false} />
      </ReactFlow>
    </section>
  )
}
