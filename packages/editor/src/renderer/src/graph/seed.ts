import type { XYPosition } from '@xyflow/react'

import { createNode } from './catalog'
import type { GraphFile } from './file'
import type { IntentNodeData, NodeDefId, ScreenElement, ScreenNodeData } from './schema'

/*
 * The seed: adding a to-do, from pressing Add to the list updating, across App, Server and
 * Database. Every logic node is a catalog node. Named in plain intent language, never after
 * the toy app's code (decision 0005). No node has code under it yet; the "implemented"
 * statuses are there so both looks show.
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

const screen = (id: string, position: XYPosition, data: Omit<ScreenNodeData, 'section'>) =>
  ({ id, type: 'screen', position, data: { section: 'app', ...data } }) as const

const node = (id: string, def: NodeDefId, position: XYPosition, data: Partial<IntentNodeData>) => {
  const { type, data: d } = createNode(def, position, 'app', data, id)
  return { id, type, position, data: d }
}

// Time runs right; the call dips down a lane per hop and comes back up.
const nodes: GraphFile['nodes'] = [
  screen('my-todos', { x: 0, y: 70 }, { title: 'My todos', elements: myTodos(todos) }),
  node('send-to-server', 'request', { x: 340, y: 80 }, {
    title: 'Send to-do to server', intent: 'Post the new to-do', status: 'implemented', config: { method: 'POST' },
  }),
  node('receive-todo', 'route', { x: 660, y: 740 }, {
    title: 'Receive new to-do', intent: 'Accept a new to-do for this user', status: 'implemented', config: { method: 'POST' },
  }),
  node('todos-table', 'table', { x: 660, y: 1120 }, {
    title: 'To-dos', intent: 'Every user’s to-dos',
    fields: [
      { name: 'text', type: 'string' },
      { name: 'done', type: 'boolean' },
      { name: 'owner', type: 'string' },
    ],
  }),
  node('save-todo', 'query', { x: 990, y: 1120 }, {
    title: 'Save to-do', intent: 'Add a row for the new to-do', config: { operation: 'insert' },
  }),
  node('reply', 'reply', { x: 1320, y: 740 }, {
    title: 'Reply with saved to-do', intent: 'Send the saved to-do back', config: { status: '201' },
  }),
  node('wait-for-reply', 'await', { x: 1650, y: 80 }, {}),
  node('check-result', 'check-status', { x: 1980, y: 80 }, { title: 'Check result' }),
  node('add-to-list', 'add-to-list', { x: 2310, y: 40 }, { intent: 'Put the new to-do at the end of the list' }),
  node('show-error', 'show-message', { x: 2310, y: 330 }, {
    title: 'Show error', intent: 'Pop up an error', config: { message: 'Could not add the to-do' },
  }),
  screen('my-todos-updated', { x: 2640, y: 70 }, {
    title: 'My todos', state: 'updated', elements: myTodos([...todos, 'Book a CS 329M room']),
  }),
  screen('my-todos-error', { x: 2930, y: 70 }, {
    title: 'My todos', state: 'error', elements: myTodos(todos, [{ id: 'error', kind: 'dialog', label: 'Error' }]),
  }),
]

const edges: GraphFile['edges'] = [
  // Flow
  ['my-todos', 'exec-out:add', 'send-to-server', 'exec-in'],
  ['send-to-server', 'exec-out:sent', 'receive-todo', 'exec-in'],
  ['receive-todo', 'exec-out:then', 'save-todo', 'exec-in'],
  ['save-todo', 'exec-out:then', 'reply', 'exec-in'],
  ['reply', 'exec-out:sent', 'wait-for-reply', 'exec-in'],
  ['wait-for-reply', 'exec-out:then', 'check-result', 'exec-in'],
  ['check-result', 'exec-out:success', 'add-to-list', 'exec-in'],
  ['check-result', 'exec-out:not-found', 'show-error', 'exec-in'],
  ['check-result', 'exec-out:error', 'show-error', 'exec-in'],
  ['add-to-list', 'exec-out:then', 'my-todos-updated', 'exec-in'],
  ['show-error', 'exec-out:then', 'my-todos-error', 'exec-in'],
  // Data
  ['my-todos', 'out:new-todo', 'send-to-server', 'in:payload'],
  ['send-to-server', 'out:request', 'receive-todo', 'in:request'],
  ['receive-todo', 'out:payload', 'save-todo', 'in:record'],
  ['todos-table', 'out:table', 'save-todo', 'in:table'],
  ['save-todo', 'out:saved', 'reply', 'in:body'],
  ['reply', 'out:response', 'wait-for-reply', 'in:response'],
  ['reply', 'out:status', 'wait-for-reply', 'in:status'],
  ['wait-for-reply', 'out:status', 'check-result', 'in:status'],
  ['wait-for-reply', 'out:data', 'add-to-list', 'in:item'],
  ['my-todos', 'out:list', 'add-to-list', 'in:list'],
  ['add-to-list', 'out:list', 'my-todos-updated', 'in:list'],
].map(([source, sourceHandle, target, targetHandle]) => ({ source, sourceHandle, target, targetHandle }))

export const seedFile: GraphFile = { version: 2, mode: 'prototype', nodes, edges }
