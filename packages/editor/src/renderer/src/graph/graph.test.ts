import { describe, expect, it } from 'vitest'

import { catalog, createNode, pinsFor } from './catalog'
import { fromFile, toFile } from './file'
import { intoLane, sectionAt } from './layout'
import { canConnect, handleIds, wireFor, withWire } from './rules'
import type { NodeDefId } from './schema'
import { seedFile } from './seed'
import { traceFrom } from './trace'

const seed = fromFile(seedFile)
const title = (id: string) => seed.nodes.find((n) => n.id === id)?.data.title
const c = (source: string, sourceHandle: string, target: string, targetHandle: string) => ({
  source, sourceHandle, target, targetHandle,
})

describe('catalog', () => {
  it('gives every node kind pins with unique ids, for every setting', () => {
    for (const def of Object.values(catalog)) {
      const settings = def.config.find((f) => f.options)?.options ?? [undefined]
      for (const option of settings) {
        const node = createNode(def.id, { x: 0, y: 0 }, 'app', option ? { config: { [def.config[0].key]: option } } : {})
        const pins = pinsFor(node.data)
        const ids = [...pins.execOut, ...pins.inputs].map((p) => p.id)
        expect(new Set(ids).size, `${def.id} ${option ?? ''}`).toBe(ids.length)
      }
    }
  })

  it('sends a payload with POST and a query with GET', () => {
    const post = createNode('request', { x: 0, y: 0 }, 'app', { config: { method: 'POST' } })
    const get = createNode('request', { x: 0, y: 0 }, 'app', { config: { method: 'GET' } })
    expect(pinsFor(post.data).inputs.map((p) => p.id)).toEqual(['payload'])
    expect(pinsFor(get.data).inputs.map((p) => p.id)).toEqual(['query'])
  })

  it('keeps a section-bound node in its own section, whatever lane it is placed from', () => {
    expect(createNode('route', { x: 0, y: 0 }, 'app').data.section).toBe('server')
    expect(createNode('custom', { x: 0, y: 0 }, 'database').data.section).toBe('database')
  })

  it('pulls a node dropped outside its lane into it', () => {
    expect(sectionAt(intoLane('database', { x: 300, y: 100 }))).toBe('database')
    expect(intoLane('app', { x: 300, y: 100 })).toEqual({ x: 300, y: 100 })
  })

  it('drops wires to pins a setting removed', () => {
    const def: NodeDefId = 'request'
    const valid = handleIds(catalog[def].pins({ method: 'GET' }))
    expect(valid.has('in:payload')).toBe(false)
    expect(valid.has('in:query')).toBe(true)
  })
})

describe('wiring', () => {
  it('connects a screen button to a flow input', () => {
    expect(canConnect(seed.nodes, c('my-todos', 'exec-out:add', 'show-error', 'exec-in'))).toBe(true)
  })

  it('lets a JSON input take any value but a table', () => {
    expect(canConnect(seed.nodes, c('my-todos', 'out:new-todo', 'send-to-server', 'in:payload'))).toBe(true)
    expect(canConnect(seed.nodes, c('todos-table', 'out:table', 'reply', 'in:body'))).toBe(false)
  })

  it('refuses exec to data, and a table pin to anything but a table', () => {
    expect(canConnect(seed.nodes, c('my-todos', 'exec-out:add', 'send-to-server', 'in:payload'))).toBe(false)
    expect(canConnect(seed.nodes, c('my-todos', 'out:list', 'save-todo', 'in:table'))).toBe(false)
  })

  it('replaces the wire on a data input that already has one', () => {
    const wire = wireFor(seed.nodes, c('receive-todo', 'out:payload', 'add-to-list', 'in:item'))
    const into = withWire(seed.edges, wire).filter((e) => e.target === 'add-to-list' && e.targetHandle === 'in:item')
    expect(into.map((e) => e.source)).toEqual(['receive-todo'])
  })

  it('has no seed wire to a pin that does not exist', () => {
    for (const e of seed.edges) expect(canConnect(seed.nodes, e), e.id).toBe(true)
  })
})

describe('tracing', () => {
  it('follows the Add button through every section, in order', () => {
    const trace = traceFrom(seed.nodes, seed.edges, { nodeId: 'my-todos', handleId: 'exec-out:add' })
    expect(trace.steps.map((s) => title(s.nodeId))).toEqual([
      'Send to-do to server',
      'Receive new to-do',
      'Save to-do',
      'Reply with saved to-do',
      'Wait for reply',
      'Check result',
      'Add to list',
      'Show error',
      'My todos',
      'My todos',
    ])
    expect(trace.steps[0].branch).toBeUndefined()
    expect(trace.steps.find((s) => s.nodeId === 'add-to-list')?.branch).toBe('success · 2xx')
    // The table feeds the query on the path, so it lights up as context.
    expect(trace.nodes.has('todos-table')).toBe(true)
  })
})

describe('file format', () => {
  it('round-trips without losing nodes or wires', () => {
    const again = fromFile(JSON.parse(toFile(seed.mode, seed.nodes, seed.edges)))
    expect(again.nodes).toEqual(seed.nodes)
    expect(again.edges.map((e) => e.id)).toEqual(seed.edges.map((e) => e.id))
  })
})
