import type { Edge, Node } from '@xyflow/react'

/*
 * Graph schema v1 for the decode editor. It lives here until the team settles the shared
 * schema (open decision 3 in vault/Project State.md); then it moves to packages/schema.
 */

/** Where code runs. Each section is a lane on the canvas, and decode writes code for it there. */
export type Section = 'app' | 'server' | 'database'

/** What a data pin carries. A pin's color comes from this (theme.ts). */
export type DataType = 'string' | 'number' | 'boolean' | 'json' | 'list' | 'any'

/** What a logic node does, in app-development terms. Its icon and color come from this. */
export type NodeKind =
  | 'logic' // a step of plain logic
  | 'request' // the app calls the server
  | 'route' // the server receives a call
  | 'reply' // the server answers the app
  | 'branch' // choose a path
  | 'wait' // wait for something to finish
  | 'ui' // change what a screen shows
  | 'query' // read or write the database
  | 'table' // a database table

/**
 * Whether code exists under a node. Users place scaffold nodes before any code exists.
 * Who fills a scaffold depends on the graph's mode.
 */
export type NodeStatus = 'scaffold' | 'implemented'

/** Prototype: the agent writes the code under scaffolds. Production: the user does. */
export type GraphMode = 'prototype' | 'production'

/** Control flow: what runs next. Drawn larger, at the top of a node. */
export type ExecPin = { id: string; label?: string }

/** Data flow: a typed value passed between nodes. */
export type DataPin = { id: string; label: string; type: DataType }

export type IntentNodeData = {
  kind: NodeKind
  section: Section
  title: string
  /** What the node should do, in plain language. The agent builds from this. */
  intent: string
  status: NodeStatus
  /** Absent on nodes nothing runs into, such as a table. */
  execIn?: ExecPin
  /** A branch has several. */
  execOut: ExecPin[]
  inputs: DataPin[]
  outputs: DataPin[]
  /** A table's columns. */
  fields?: { name: string; type: DataType }[]
}

/** One thing the user sees on a screen. Interactive elements get pins (see pinsOf). */
export type ScreenElement = {
  id: string
  kind: 'heading' | 'text' | 'input' | 'button' | 'list' | 'dialog'
  label: string
  placeholder?: string
  items?: string[]
}

/** A screen in one state: Level 1 (decision 0006). Flows start at its buttons and end at it. */
export type ScreenNodeData = {
  section: 'app'
  title: string
  /** Which state of the screen this is, for example "error". */
  state?: string
  elements: ScreenElement[]
}

export type IntentFlowNode = Node<IntentNodeData, 'intent'>
export type ScreenFlowNode = Node<ScreenNodeData, 'screen'>
export type GraphNode = IntentFlowNode | ScreenFlowNode

/** Exec wires carry no data; data wires carry their pin's type. */
export type WireData = { wire: 'exec' } | { wire: 'data'; type: DataType }

export type GraphEdge = Edge<WireData, 'wire'>

/*
 * Handle ids encode which pin a wire attaches to, so a connection can be checked from its
 * ids alone. A node has one exec input, so it needs no pin id.
 */
export const EXEC_IN = 'exec-in'
export const execOutHandle = (pinId: string) => `exec-out:${pinId}`
export const dataInHandle = (pinId: string) => `in:${pinId}`
export const dataOutHandle = (pinId: string) => `out:${pinId}`
