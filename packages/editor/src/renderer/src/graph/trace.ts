import { pinsFor } from './catalog'
import { pinAt } from './rules'
import type { GraphEdge, GraphNode } from './schema'

/** Where a trace starts: a whole node, or one pin, such as a button on a screen. */
export type TraceStart = { nodeId: string; handleId?: string }

/** One node on the path, the node it was reached from, and the branch taken to get there. */
export type TraceStep = { nodeId: string; from: string; branch?: string }

export type Trace = {
  start: TraceStart
  /** Nodes in the order the flow reaches them. */
  steps: TraceStep[]
  /** Everything to light up: the path plus the nodes that feed it data or take data from it. */
  nodes: Set<string>
  edges: Set<string>
}

/**
 * Follows a flow forward from where it starts, the way it runs: along exec wires, in order.
 * Starting from a data pin (a text field, say) follows that pin's wires first, then the flow.
 */
export function traceFrom(nodes: GraphNode[], edges: GraphEdge[], start: TraceStart): Trace {
  const isFlow = (e: GraphEdge) => e.data?.wire === 'exec'
  const queue = edges.filter(
    (e) => e.source === start.nodeId && (start.handleId ? e.sourceHandle === start.handleId : isFlow(e)),
  )
  const steps: TraceStep[] = []
  const reached = new Set([start.nodeId])
  const lit = new Set<string>()

  for (let e = queue.shift(); e; e = queue.shift()) {
    lit.add(e.id)
    if (reached.has(e.target)) continue
    reached.add(e.target)
    steps.push({ nodeId: e.target, from: e.source, branch: branchTaken(nodes, e) })
    queue.push(...edges.filter((next) => isFlow(next) && next.source === e.target))
  }

  const onPath = new Set(steps.map((s) => s.nodeId))
  const litNodes = new Set(reached)
  for (const e of edges) {
    if (isFlow(e) || !(onPath.has(e.source) || onPath.has(e.target))) continue
    lit.add(e.id)
    litNodes.add(e.source).add(e.target)
  }
  return { start, steps, nodes: litNodes, edges: lit }
}

/** The label of the branch an exec wire leaves from. A screen's button is not a branch. */
function branchTaken(nodes: GraphNode[], e: GraphEdge): string | undefined {
  const source = nodes.find((n) => n.id === e.source)
  if (source?.type !== 'intent' || pinsFor(source.data).execOut.length < 2) return undefined
  const pin = pinAt(nodes, e.source, e.sourceHandle)
  return pin?.wire === 'exec' ? pin.label : undefined
}

/** How a node should look while a trace is showing: on the path, feeding it, or out of it. */
export function traceLook(trace: Trace | null, nodeId: string): '' | 'is-lit' | 'is-context' | 'is-dim' {
  if (!trace) return ''
  if (trace.start.nodeId === nodeId || trace.steps.some((s) => s.nodeId === nodeId)) return 'is-lit'
  return trace.nodes.has(nodeId) ? 'is-context' : 'is-dim'
}
