import type { XYPosition } from '@xyflow/react'

import type { DataPin, ExecPin, IntentFlowNode, IntentNodeData, NodeDefId, Pins, Section } from './schema'

/*
 * The node catalog: every kind of node a user can place, each with a fixed set of pins.
 * A Call server node always has its method and its payload; nothing about it is arbitrary.
 * The pins can depend on the node's settings: a GET sends a query, a POST sends a payload.
 */

/** Families group definitions by what they do. A node's color comes from its family. */
export type Family = 'network' | 'wait' | 'control' | 'screen' | 'data' | 'custom'

export type IconName =
  | 'request' | 'await' | 'branch' | 'if' | 'list-add' | 'message'
  | 'route' | 'validate' | 'reply' | 'query' | 'table' | 'custom' | 'screen'

/** A setting. With options it is drawn as a badge (POST, insert, 201); without, a text field. */
export type ConfigField = { key: string; label: string; options?: string[]; default: string }

export type NodeDef = {
  id: NodeDefId
  /** What the node is, shown above its title: "Call server". */
  name: string
  family: Family
  icon: IconName
  /** The lane this kind of node lives in. Absent means any lane. */
  section?: Section
  /** One line for the palette. */
  description: string
  config: ConfigField[]
  pins: (config: Record<string, string>) => Pins
  /** What a freshly placed node says before the user edits it. */
  title: string
  intent: string
}

const run = true
const then: ExecPin[] = [{ id: 'then' }]
const data = (id: string, type: DataPin['type'], label = id): DataPin => ({ id, label, type })

const bodyMethods = ['POST', 'PUT', 'PATCH']

const defs: NodeDef[] = [
  // App
  {
    id: 'request',
    name: 'Call server',
    family: 'network',
    icon: 'request',
    section: 'app',
    description: 'Send a request to a server route',
    config: [{ key: 'method', label: 'Method', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], default: 'POST' }],
    pins: (c) => ({
      execIn: run,
      execOut: [{ id: 'sent' }],
      inputs: [bodyMethods.includes(c.method) ? data('payload', 'json') : data('query', 'json')],
      outputs: [data('request', 'json')],
    }),
    title: 'Call server',
    intent: 'Send this to the server',
  },
  {
    id: 'await',
    name: 'Wait for reply',
    family: 'wait',
    icon: 'await',
    section: 'app',
    description: 'Pause until the server answers',
    config: [],
    pins: () => ({
      execIn: run,
      execOut: then,
      inputs: [data('response', 'json'), data('status', 'number')],
      outputs: [data('data', 'json'), data('status', 'number')],
    }),
    title: 'Wait for reply',
    intent: 'Until the server answers',
  },
  {
    id: 'check-status',
    name: 'Check status',
    family: 'control',
    icon: 'branch',
    description: 'Branch on a reply’s status code',
    config: [],
    pins: () => ({
      execIn: run,
      execOut: [
        { id: 'success', label: 'success · 2xx' },
        { id: 'not-found', label: 'not found · 404' },
        { id: 'error', label: 'any other' },
      ],
      inputs: [data('status', 'number')],
      outputs: [],
    }),
    title: 'Check status',
    intent: 'Did the call work?',
  },
  {
    id: 'if',
    name: 'If',
    family: 'control',
    icon: 'if',
    description: 'Branch on a yes-or-no condition',
    config: [],
    pins: () => ({
      execIn: run,
      execOut: [
        { id: 'true', label: 'true' },
        { id: 'false', label: 'false' },
      ],
      inputs: [data('condition', 'boolean')],
      outputs: [],
    }),
    title: 'If',
    intent: 'Which way to go',
  },
  {
    id: 'add-to-list',
    name: 'Add to list',
    family: 'screen',
    icon: 'list-add',
    section: 'app',
    description: 'Put an item into a list on screen',
    config: [],
    pins: () => ({
      execIn: run,
      execOut: then,
      inputs: [data('item', 'json'), data('list', 'list')],
      outputs: [data('list', 'list', 'new list')],
    }),
    title: 'Add to list',
    intent: 'Put the item at the end of the list',
  },
  {
    id: 'show-message',
    name: 'Show message',
    family: 'screen',
    icon: 'message',
    section: 'app',
    description: 'Pop up a message for the user',
    config: [{ key: 'message', label: 'Says', default: 'Something went wrong' }],
    pins: () => ({ execIn: run, execOut: then, inputs: [], outputs: [] }),
    title: 'Show message',
    intent: 'Tell the user what happened',
  },
  // Server
  {
    id: 'route',
    name: 'Server route',
    family: 'network',
    icon: 'route',
    section: 'server',
    description: 'Receive a request from the app',
    config: [{ key: 'method', label: 'Method', options: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'], default: 'POST' }],
    pins: (c) => ({
      execIn: run,
      execOut: then,
      inputs: [data('request', 'json')],
      outputs: [bodyMethods.includes(c.method) ? data('payload', 'json') : data('query', 'json'), data('user', 'string')],
    }),
    title: 'Server route',
    intent: 'Handle a request from the app',
  },
  {
    id: 'validate',
    name: 'Validate',
    family: 'control',
    icon: 'validate',
    section: 'server',
    description: 'Check a value follows a rule',
    config: [{ key: 'rule', label: 'Rule', default: 'is not empty' }],
    pins: () => ({
      execIn: run,
      execOut: [
        { id: 'valid', label: 'valid' },
        { id: 'invalid', label: 'invalid' },
      ],
      inputs: [data('value', 'json')],
      outputs: [data('value', 'json')],
    }),
    title: 'Validate',
    intent: 'Reject bad input',
  },
  {
    id: 'reply',
    name: 'Reply',
    family: 'network',
    icon: 'reply',
    section: 'server',
    description: 'Answer the app with a status and a body',
    config: [{ key: 'status', label: 'Status', options: ['200', '201', '400', '404', '500'], default: '200' }],
    pins: () => ({
      execIn: run,
      execOut: [{ id: 'sent' }],
      inputs: [data('body', 'json')],
      outputs: [data('response', 'json'), data('status', 'number')],
    }),
    title: 'Reply',
    intent: 'Send the result back to the app',
  },
  // Database
  {
    id: 'query',
    name: 'Query',
    family: 'data',
    icon: 'query',
    section: 'database',
    description: 'Read or write rows in a table',
    config: [{ key: 'operation', label: 'Operation', options: ['insert', 'find', 'update', 'delete'], default: 'find' }],
    pins: (c) => {
      const table = data('table', 'table')
      const byOperation: Record<string, [DataPin[], DataPin[]]> = {
        insert: [[table, data('record', 'json')], [data('saved', 'json', 'saved row')]],
        find: [[table, data('filter', 'json')], [data('rows', 'list')]],
        update: [[table, data('filter', 'json'), data('changes', 'json')], [data('updated', 'json', 'updated row')]],
        delete: [[table, data('filter', 'json')], [data('deleted', 'number', 'rows deleted')]],
      }
      const [inputs, outputs] = byOperation[c.operation] ?? byOperation.find
      return { execIn: run, execOut: then, inputs, outputs }
    },
    title: 'Query',
    intent: 'Work with the table',
  },
  {
    id: 'table',
    name: 'Table',
    family: 'data',
    icon: 'table',
    section: 'database',
    description: 'A table and its columns',
    config: [],
    pins: () => ({ execIn: false, execOut: [], inputs: [], outputs: [data('table', 'table')] }),
    title: 'Table',
    intent: 'What it stores',
  },
  // Anywhere
  {
    id: 'custom',
    name: 'Custom',
    family: 'custom',
    icon: 'custom',
    description: 'Anything else, described in your own words',
    config: [],
    pins: () => ({ execIn: run, execOut: then, inputs: [], outputs: [] }),
    title: 'New step',
    intent: '',
  },
]

export const catalog = Object.fromEntries(defs.map((d) => [d.id, d])) as Record<NodeDefId, NodeDef>

/** Definitions grouped for the palette: each section's own, then the ones that fit anywhere. */
export const paletteGroups: { section: Section | null; defs: NodeDef[] }[] = [
  { section: 'app', defs: defs.filter((d) => d.section === 'app') },
  { section: 'server', defs: defs.filter((d) => d.section === 'server') },
  { section: 'database', defs: defs.filter((d) => d.section === 'database') },
  { section: null, defs: defs.filter((d) => !d.section) },
]

/** A node's pins: its own if it is custom, otherwise its definition's for its settings. */
export function pinsFor(data: IntentNodeData): Pins {
  return data.pins ?? catalog[data.def].pins(data.config)
}

/** A new node of a definition, as a scaffold: placed, with no code under it yet. */
export function createNode(
  defId: NodeDefId,
  position: XYPosition,
  section: Section,
  overrides: Partial<IntentNodeData> = {},
  id: string = crypto.randomUUID(),
): IntentFlowNode {
  const def = catalog[defId]
  const config = Object.fromEntries(def.config.map((f) => [f.key, f.default]))
  const data: IntentNodeData = {
    def: defId,
    section: def.section ?? section,
    title: def.title,
    intent: def.intent,
    status: 'scaffold',
    ...overrides,
    config: { ...config, ...overrides.config },
  }
  if (defId === 'custom' && !data.pins) data.pins = def.pins(data.config)
  return { id, type: 'intent', position, data }
}
