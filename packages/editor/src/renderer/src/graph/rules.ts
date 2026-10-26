import { type Connection, type Edge, MarkerType } from '@xyflow/react'

import { pinsFor } from './catalog'
import type { DataType, GraphEdge, GraphNode, Pins, WireData } from './schema'
import { dataInHandle, dataOutHandle, EXEC_IN, execOutHandle } from './schema'
import { flowColor } from './theme'

/**
 * Every pin a node has. A screen's pins come from its elements: a button starts a flow, an
 * input gives its text, and a list can be read and set. The screen itself is where a flow
 * ends up, so it takes an exec input.
 */
export function pinsOf(node: GraphNode): Pins {
  if (node.type === 'intent') return pinsFor(node.data)
  const pins: Pins = { execIn: true, execOut: [], inputs: [], outputs: [] }
  for (const el of node.data.elements) {
    if (el.kind === 'button') pins.execOut.push({ id: el.id, label: el.label })
    if (el.kind === 'input') pins.outputs.push({ id: el.id, label: el.label, type: 'string' })
    if (el.kind === 'list') {
      pins.inputs.push({ id: el.id, label: el.label, type: 'list' })
      pins.outputs.push({ id: el.id, label: el.label, type: 'list' })
    }
  }
  return pins
}

export type Pin = { wire: 'exec'; label?: string } | { wire: 'data'; type: DataType }

/** Looks up the pin a handle id points at. Null if the node or pin does not exist. */
export function pinAt(nodes: GraphNode[], nodeId: string, handleId: string | null | undefined): Pin | null {
  const node = nodes.find((n) => n.id === nodeId)
  if (!node || !handleId) return null
  const pins = pinsOf(node)
  if (handleId === EXEC_IN) return pins.execIn ? { wire: 'exec' } : null
  const [side, pinId] = handleId.split(':')
  if (side === 'exec-out') {
    const pin = pins.execOut.find((p) => p.id === pinId)
    return pin ? { wire: 'exec', label: pin.label } : null
  }
  const pin = (side === 'in' ? pins.inputs : side === 'out' ? pins.outputs : []).find((p) => p.id === pinId)
  return pin ? { wire: 'data', type: pin.type } : null
}

/** Same type, or either side is any. A JSON input takes any value but a table. */
const typesMatch = (from: DataType, to: DataType) =>
  from === to || from === 'any' || to === 'any' || (to === 'json' && from !== 'table')

/** Exec connects only to exec, and data only to data of a matching type. */
export function canConnect(nodes: GraphNode[], c: Connection | Edge): boolean {
  if (c.source === c.target) return false
  const from = pinAt(nodes, c.source, c.sourceHandle)
  const to = pinAt(nodes, c.target, c.targetHandle)
  if (!from || !to || from.wire !== to.wire) return false
  return from.wire === 'exec' || (to.wire === 'data' && typesMatch(from.type, to.type))
}

/** Builds a wire from its pins. Assumes canConnect passed. Its look is drawn in edges/Wire.tsx. */
export function wireFor(nodes: GraphNode[], c: Connection): GraphEdge {
  const from = pinAt(nodes, c.source, c.sourceHandle)
  const data: WireData = from?.wire === 'data' ? { wire: 'data', type: from.type } : { wire: 'exec' }
  return {
    id: `${c.source}.${c.sourceHandle}->${c.target}.${c.targetHandle}`,
    type: 'wire',
    source: c.source,
    sourceHandle: c.sourceHandle,
    target: c.target,
    targetHandle: c.targetHandle,
    data,
    markerEnd: data.wire === 'exec' ? { type: MarkerType.ArrowClosed, color: flowColor, width: 16, height: 16 } : undefined,
  }
}

/**
 * Fan-out rules: an exec output runs one thing next, and a data input reads one value. Exec
 * inputs and data outputs take any number of wires. A new wire replaces the old one on a
 * single-wire pin.
 */
export function withWire(edges: GraphEdge[], wire: GraphEdge): GraphEdge[] {
  const replaced = (e: GraphEdge) =>
    (wire.data?.wire === 'exec' && e.source === wire.source && e.sourceHandle === wire.sourceHandle) ||
    (wire.data?.wire === 'data' && e.target === wire.target && e.targetHandle === wire.targetHandle)
  return [...edges.filter((e) => !replaced(e)), wire]
}

/** Every handle id a node's pins give it, for dropping wires whose pin went away. */
export function handleIds(pins: Pins): Set<string> {
  return new Set([
    ...(pins.execIn ? [EXEC_IN] : []),
    ...pins.execOut.map((p) => execOutHandle(p.id)),
    ...pins.inputs.map((p) => dataInHandle(p.id)),
    ...pins.outputs.map((p) => dataOutHandle(p.id)),
  ])
}
