import type { GraphEdge, GraphMode, IntentFlowNode, IntentNodeData } from './schema'
import { wireFor } from './rules'

/*
 * The on-disk format. It keeps only what the graph means: no colors, no selection, no
 * wire styling. Styling is derived again on load, so a palette change never touches a file.
 */
export type GraphFile = {
  version: 0
  mode: GraphMode
  nodes: { id: string; position: { x: number; y: number }; data: IntentNodeData }[]
  edges: { source: string; sourceHandle: string; target: string; targetHandle: string }[]
}

export function toFile(mode: GraphMode, nodes: IntentFlowNode[], edges: GraphEdge[]): string {
  const file: GraphFile = {
    version: 0,
    mode,
    nodes: nodes.map(({ id, position, data }) => ({ id, position, data })),
    edges: edges.map((e) => ({
      source: e.source,
      sourceHandle: e.sourceHandle ?? '',
      target: e.target,
      targetHandle: e.targetHandle ?? '',
    })),
  }
  return JSON.stringify(file, null, 2) + '\n'
}

export function fromFile(file: GraphFile): { mode: GraphMode; nodes: IntentFlowNode[]; edges: GraphEdge[] } {
  if (file.version !== 0) throw new Error(`Unsupported graph version: ${String(file.version)}`)
  const nodes: IntentFlowNode[] = file.nodes.map((n) => ({ ...n, type: 'intent' }))
  const edges = file.edges.map((e) => wireFor(nodes, e))
  return { mode: file.mode, nodes, edges }
}
