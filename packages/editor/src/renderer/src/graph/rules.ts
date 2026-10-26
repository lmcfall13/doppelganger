import type { Connection, Edge } from '@xyflow/react'

import type { DataType, GraphEdge, IntentFlowNode, WireData } from './schema'
import { EXEC_IN } from './schema'
import { dataTypeColor, execColor } from './theme'

export type Pin = { wire: 'exec' } | { wire: 'data'; type: DataType }

/** Looks up the pin a handle id points at. Null if the node or pin does not exist. */
export function pinAt(nodes: IntentFlowNode[], nodeId: string, handleId: string | null | undefined): Pin | null {
  const node = nodes.find((n) => n.id === nodeId)
  if (!node || !handleId) return null
  const [side, pinId] = handleId.split(':')
  const { data } = node
  if (handleId === EXEC_IN) return data.execIn ? { wire: 'exec' } : null
  if (side === 'exec-out') return data.execOut.some((p) => p.id === pinId) ? { wire: 'exec' } : null
  const pins = side === 'in' ? data.inputs : side === 'out' ? data.outputs : []
  const pin = pins.find((p) => p.id === pinId)
  return pin ? { wire: 'data', type: pin.type } : null
}

const typesMatch = (a: DataType, b: DataType) => a === b || a === 'any' || b === 'any'

/** Exec connects only to exec, and data only to data of a matching type. */
export function canConnect(nodes: IntentFlowNode[], c: Connection | Edge): boolean {
  if (c.source === c.target) return false
  const from = pinAt(nodes, c.source, c.sourceHandle)
  const to = pinAt(nodes, c.target, c.targetHandle)
  if (!from || !to || from.wire !== to.wire) return false
  return from.wire === 'exec' || (to.wire === 'data' && typesMatch(from.type, to.type))
}

/** Builds a wire, styled from its pins. Assumes canConnect passed. */
export function wireFor(nodes: IntentFlowNode[], c: Connection): GraphEdge {
  const from = pinAt(nodes, c.source, c.sourceHandle)
  const data: WireData = from?.wire === 'data' ? { wire: 'data', type: from.type } : { wire: 'exec' }
  return {
    id: `${c.source}.${c.sourceHandle}->${c.target}.${c.targetHandle}`,
    source: c.source,
    sourceHandle: c.sourceHandle,
    target: c.target,
    targetHandle: c.targetHandle,
    data,
    style:
      data.wire === 'exec'
        ? { stroke: execColor, strokeWidth: 3.5 }
        : { stroke: dataTypeColor[data.type], strokeWidth: 2 },
  }
}

/**
 * Blueprints' fan-out rules: an exec output runs one thing next, and a data input reads one
 * value. Exec inputs and data outputs take any number of wires. A new wire replaces the old
 * one on a single-wire pin.
 */
export function withWire(edges: GraphEdge[], wire: GraphEdge): GraphEdge[] {
  const replaced = (e: GraphEdge) =>
    (wire.data?.wire === 'exec' && e.source === wire.source && e.sourceHandle === wire.sourceHandle) ||
    (wire.data?.wire === 'data' && e.target === wire.target && e.targetHandle === wire.targetHandle)
  return [...edges.filter((e) => !replaced(e)), wire]
}
