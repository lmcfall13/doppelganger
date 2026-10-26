import type { Layout } from './layout'
import { wireFor } from './rules'
import type { GraphEdge, GraphMode, GraphNode, IntentNodeData, ScreenNodeData } from './schema'

/*
 * The on-disk format. It keeps only what the graph means and where things sit: no colors,
 * no selection, no wire styling. Styling is derived again on load, so a palette change never
 * touches a file.
 */
export type GraphFile = {
  version: 1
  mode: GraphMode
  layout: Layout
  nodes: (
    | { id: string; type: 'intent'; position: { x: number; y: number }; data: IntentNodeData }
    | { id: string; type: 'screen'; position: { x: number; y: number }; data: ScreenNodeData }
  )[]
  edges: { source: string; sourceHandle: string; target: string; targetHandle: string }[]
}

export function toFile(mode: GraphMode, layout: Layout, nodes: GraphNode[], edges: GraphEdge[]): string {
  const file: GraphFile = {
    version: 1,
    mode,
    layout,
    nodes: nodes.map(({ id, type, position, data }) => ({ id, type, position, data }) as GraphFile['nodes'][number]),
    edges: edges.map((e) => ({
      source: e.source,
      sourceHandle: e.sourceHandle ?? '',
      target: e.target,
      targetHandle: e.targetHandle ?? '',
    })),
  }
  return JSON.stringify(file, null, 2) + '\n'
}

export function fromFile(file: GraphFile): { mode: GraphMode; layout: Layout; nodes: GraphNode[]; edges: GraphEdge[] } {
  if (file.version !== 1) throw new Error(`Unsupported graph version: ${String(file.version)}`)
  const nodes = file.nodes as GraphNode[]
  return { mode: file.mode, layout: file.layout, nodes, edges: file.edges.map((e) => wireFor(nodes, e)) }
}
