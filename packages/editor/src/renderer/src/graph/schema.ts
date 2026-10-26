import type { Edge, Node } from '@xyflow/react'

/*
 * Graph schema v0 for the decode editor. It lives here until the team settles the shared
 * schema (open decision 3 in vault/Project State.md); then it moves to packages/schema.
 */

/** What a data pin carries. A pin's color comes from this (theme.ts). */
export type DataType = 'string' | 'number' | 'boolean' | 'json' | 'list' | 'any'

/** What a node is. A node's header color comes from this (theme.ts). */
export type NodeKind = 'event' | 'action' | 'flow' | 'async' | 'element'

/**
 * Whether code exists under a node. Users place scaffold nodes before any code exists.
 * Who fills a scaffold depends on the graph's mode.
 */
export type NodeStatus = 'scaffold' | 'implemented'

/** Prototype: the agent writes the code under scaffolds. Production: the user does. */
export type GraphMode = 'prototype' | 'production'

/** Control flow: what runs next. Drawn larger, in the node's top rows (Blueprints style). */
export type ExecPin = { id: string; label?: string }

/** Data flow: a typed value passed between nodes. */
export type DataPin = { id: string; label: string; type: DataType }

export type IntentNodeData = {
  kind: NodeKind
  title: string
  /** What the node should do, in plain language. The agent builds from this. */
  intent: string
  status: NodeStatus
  /** Event and element nodes start a flow, so they have no exec input. */
  execIn?: ExecPin
  /** A branch has several. */
  execOut: ExecPin[]
  inputs: DataPin[]
  outputs: DataPin[]
}

export type IntentFlowNode = Node<IntentNodeData, 'intent'>

/** Exec wires carry no data; data wires carry their pin's type. */
export type WireData = { wire: 'exec' } | { wire: 'data'; type: DataType }

export type GraphEdge = Edge<WireData>

/*
 * Handle ids encode which pin a wire attaches to, so a connection can be checked from its
 * ids alone. A node has one exec input, so it needs no pin id.
 */
export const EXEC_IN = 'exec-in'
export const execOutHandle = (pinId: string) => `exec-out:${pinId}`
export const dataInHandle = (pinId: string) => `in:${pinId}`
export const dataOutHandle = (pinId: string) => `out:${pinId}`
