import type { XYPosition } from '@xyflow/react'

import type { GraphFile } from './file'
import type { Layout } from './layout'
import type { ScreenElement } from './schema'

/*
 * The seed: adding a to-do, from pressing Add to the list updating, across App, Server and
 * Database. Named in plain intent language, never after the toy app's code (decision 0005).
 * No node has code under it yet; the "implemented" statuses are there so both looks show.
 */

const todos = ['Buy oat milk', 'Read the SWE-bench paper', 'Send code-graph examples']

const myTodos = (items: string[], extra: ScreenElement[] = []): ScreenElement[] => [
  { id: 'heading', kind: 'heading', label: 'My todos' },
  { id: 'signed-in', kind: 'text', label: 'Logged in as luke' },
  { id: 'new-todo', kind: 'input', label: 'new to-do', placeholder: 'Book a CS 329M room' },
  { id: 'add', kind: 'button', label: 'Add' },
  { id: 'list', kind: 'list', label: 'to-dos', items },
  ...extra,
]

const nodes: Omit<GraphFile['nodes'][number], 'position'>[] = [
  { id: 'my-todos', type: 'screen', data: { section: 'app', title: 'My todos', elements: myTodos(todos) } },
  {
    id: 'send-to-server',
    type: 'intent',
    data: {
      kind: 'request', section: 'app', status: 'implemented',
      title: 'Send to-do to server', intent: 'Post the new to-do',
      execIn: { id: 'run' }, execOut: [{ id: 'then' }],
      inputs: [{ id: 'text', label: 'to-do text', type: 'string' }],
      outputs: [{ id: 'request', label: 'request', type: 'json' }],
    },
  },
  {
    id: 'receive-todo',
    type: 'intent',
    data: {
      kind: 'route', section: 'server', status: 'implemented',
      title: 'Receive new to-do', intent: 'Accept the to-do and check it is not empty',
      execIn: { id: 'run' }, execOut: [{ id: 'then' }],
      inputs: [{ id: 'request', label: 'request', type: 'json' }],
      outputs: [{ id: 'todo', label: 'to-do', type: 'json' }],
    },
  },
  {
    id: 'save-todo',
    type: 'intent',
    data: {
      kind: 'query', section: 'database', status: 'scaffold',
      title: 'Save to-do', intent: 'Add a row for the new to-do',
      execIn: { id: 'run' }, execOut: [{ id: 'then' }],
      inputs: [{ id: 'todo', label: 'to-do', type: 'json' }],
      outputs: [
        { id: 'row', label: 'row', type: 'json' },
        { id: 'saved', label: 'saved to-do', type: 'json' },
      ],
    },
  },
  {
    id: 'todos-table',
    type: 'intent',
    data: {
      kind: 'table', section: 'database', status: 'scaffold',
      title: 'To-dos', intent: 'Every user’s to-dos',
      execOut: [],
      inputs: [{ id: 'row', label: 'new row', type: 'json' }],
      outputs: [],
      fields: [
        { name: 'text', type: 'string' },
        { name: 'done', type: 'boolean' },
        { name: 'owner', type: 'string' },
      ],
    },
  },
  {
    id: 'reply',
    type: 'intent',
    data: {
      kind: 'reply', section: 'server', status: 'scaffold',
      title: 'Reply with saved to-do', intent: 'Send the saved to-do back to the app',
      execIn: { id: 'run' }, execOut: [{ id: 'then' }],
      inputs: [{ id: 'saved', label: 'saved to-do', type: 'json' }],
      outputs: [
        { id: 'reply', label: 'reply', type: 'json' },
        { id: 'status', label: 'status', type: 'number' },
      ],
    },
  },
  {
    id: 'wait-for-reply',
    type: 'intent',
    data: {
      kind: 'wait', section: 'app', status: 'scaffold',
      title: 'Wait for reply', intent: 'Until the server answers',
      execIn: { id: 'run' }, execOut: [{ id: 'then' }],
      inputs: [
        { id: 'reply', label: 'reply', type: 'json' },
        { id: 'status', label: 'status', type: 'number' },
      ],
      outputs: [
        { id: 'todo', label: 'saved to-do', type: 'json' },
        { id: 'status', label: 'status', type: 'number' },
      ],
    },
  },
  {
    id: 'check-result',
    type: 'intent',
    data: {
      kind: 'branch', section: 'app', status: 'scaffold',
      title: 'Check result', intent: 'Branch on the status code',
      execIn: { id: 'run' },
      execOut: [
        { id: 'ok', label: '200–299' },
        { id: 'not-found', label: '404' },
        { id: 'else', label: 'else' },
      ],
      inputs: [{ id: 'status', label: 'status', type: 'number' }],
      outputs: [],
    },
  },
  {
    id: 'add-to-list',
    type: 'intent',
    data: {
      kind: 'ui', section: 'app', status: 'scaffold',
      title: 'Add to list', intent: 'Put the new to-do at the end of the list',
      execIn: { id: 'run' }, execOut: [{ id: 'then' }],
      inputs: [
        { id: 'todo', label: 'to-do', type: 'json' },
        { id: 'list', label: 'current list', type: 'list' },
      ],
      outputs: [{ id: 'list', label: 'new list', type: 'list' }],
    },
  },
  {
    id: 'show-error',
    type: 'intent',
    data: {
      kind: 'ui', section: 'app', status: 'scaffold',
      title: 'Show error', intent: 'Pop up an error message',
      execIn: { id: 'run' }, execOut: [{ id: 'then' }],
      inputs: [], outputs: [],
    },
  },
  {
    id: 'my-todos-updated',
    type: 'screen',
    data: { section: 'app', title: 'My todos', state: 'updated', elements: myTodos([...todos, 'Book a CS 329M room']) },
  },
  {
    id: 'my-todos-error',
    type: 'screen',
    data: {
      section: 'app', title: 'My todos', state: 'error',
      elements: myTodos(todos, [{ id: 'error', kind: 'dialog', label: 'Error' }]),
    },
  },
]

const edges: GraphFile['edges'] = [
  // Flow
  ['my-todos', 'exec-out:add', 'send-to-server', 'exec-in'],
  ['send-to-server', 'exec-out:then', 'receive-todo', 'exec-in'],
  ['receive-todo', 'exec-out:then', 'save-todo', 'exec-in'],
  ['save-todo', 'exec-out:then', 'reply', 'exec-in'],
  ['reply', 'exec-out:then', 'wait-for-reply', 'exec-in'],
  ['wait-for-reply', 'exec-out:then', 'check-result', 'exec-in'],
  ['check-result', 'exec-out:ok', 'add-to-list', 'exec-in'],
  ['check-result', 'exec-out:not-found', 'show-error', 'exec-in'],
  ['check-result', 'exec-out:else', 'show-error', 'exec-in'],
  ['add-to-list', 'exec-out:then', 'my-todos-updated', 'exec-in'],
  ['show-error', 'exec-out:then', 'my-todos-error', 'exec-in'],
  // Data
  ['my-todos', 'out:new-todo', 'send-to-server', 'in:text'],
  ['send-to-server', 'out:request', 'receive-todo', 'in:request'],
  ['receive-todo', 'out:todo', 'save-todo', 'in:todo'],
  ['save-todo', 'out:row', 'todos-table', 'in:row'],
  ['save-todo', 'out:saved', 'reply', 'in:saved'],
  ['reply', 'out:reply', 'wait-for-reply', 'in:reply'],
  ['reply', 'out:status', 'wait-for-reply', 'in:status'],
  ['wait-for-reply', 'out:status', 'check-result', 'in:status'],
  ['wait-for-reply', 'out:todo', 'add-to-list', 'in:todo'],
  ['my-todos', 'out:list', 'add-to-list', 'in:list'],
  ['add-to-list', 'out:list', 'my-todos-updated', 'in:list'],
].map(([source, sourceHandle, target, targetHandle]) => ({ source, sourceHandle, target, targetHandle }))

const positions: Record<Layout, Record<string, XYPosition>> = {
  // Time runs right; the call dips down a lane per hop and comes back up.
  rows: {
    'my-todos': { x: 0, y: 70 },
    'send-to-server': { x: 330, y: 90 },
    'receive-todo': { x: 620, y: 740 },
    'save-todo': { x: 910, y: 1110 },
    'todos-table': { x: 1200, y: 1110 },
    reply: { x: 1200, y: 740 },
    'wait-for-reply': { x: 1490, y: 90 },
    'check-result': { x: 1780, y: 90 },
    'add-to-list': { x: 2070, y: 40 },
    'show-error': { x: 2070, y: 330 },
    'my-todos-updated': { x: 2370, y: 70 },
    'my-todos-error': { x: 2670, y: 70 },
  },
  // The call runs right along the top; the reply has to come back left into the App.
  columns: {
    'my-todos': { x: 0, y: 70 },
    'send-to-server': { x: 330, y: 90 },
    'receive-todo': { x: 1580, y: 90 },
    'save-todo': { x: 2060, y: 90 },
    'todos-table': { x: 2060, y: 420 },
    reply: { x: 1580, y: 420 },
    'wait-for-reply': { x: 330, y: 640 },
    'check-result': { x: 620, y: 640 },
    'add-to-list': { x: 910, y: 600 },
    'show-error': { x: 910, y: 890 },
    'my-todos-updated': { x: 1200, y: 560 },
    'my-todos-error': { x: 1200, y: 1030 },
  },
}

export function seedFile(layout: Layout): GraphFile {
  return {
    version: 1,
    mode: 'prototype',
    layout,
    nodes: nodes.map((n) => ({ ...n, position: positions[layout][n.id] }) as GraphFile['nodes'][number]),
    edges,
  }
}
