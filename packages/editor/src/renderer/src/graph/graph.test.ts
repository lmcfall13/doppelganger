import { describe, expect, it } from 'vitest'

import { catalog, createNode, pinsFor } from './catalog'
import { fromFile, toFile } from './file'
import { type Box, boxesOf, intoLane, laneShapes, sectionAt } from './layout'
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

  it('drops wires to pins a setting removed', () => {
    const def: NodeDefId = 'request'
    const valid = handleIds(catalog[def].pins({ method: 'GET' }))
    expect(valid.has('in:payload')).toBe(false)
    expect(valid.has('in:query')).toBe(true)
  })
})

describe('lanes', () => {
  const box = (section: Box['section'], x: number, y: number): Box => ({ section, x, y, width: 270, height: 160 })
  const sliceAt = (shapes: ReturnType<typeof laneShapes>, section: Box['section'], x: number) =>
    shapes.find((s) => s.section === section)!.slices.find((s) => x >= s.x0 && x < s.x1)!

  it('wraps every seed node in its own lane', () => {
    const shapes = laneShapes(boxesOf(seed.nodes))
    for (const b of boxesOf(seed.nodes)) {
      expect(sectionAt(shapes, { x: b.x + b.width / 2, y: b.y + b.height / 2 })).toBe(b.section)
    }
  })

  it('cuts a bulge out of the lane below, and moves nothing else', () => {
    const plain = laneShapes([box('app', 0, 0), box('server', 2000, 750)])
    const shapes = laneShapes([box('app', 0, 0), box('app', 1000, 700), box('server', 2000, 750)])
    const bulge = sliceAt(shapes, 'app', 1100)
    const cut = sliceAt(shapes, 'server', 1100)
    expect(bulge.bottom).toBeGreaterThanOrEqual(700 + 160)
    // The server lane loses the top of that slice and keeps its bottom edge.
    expect(cut.top).toBeGreaterThan(bulge.bottom)
    expect(cut.bottom).toBe(sliceAt(plain, 'server', 1100).bottom)
    // Away from the bulge it is unchanged, and the database lane does not move at all.
    expect(sliceAt(shapes, 'server', 2100).top).toBe(sliceAt(plain, 'server', 2100).top)
    expect(shapes.find((s) => s.section === 'database')!.path).toBe(plain.find((s) => s.section === 'database')!.path)
  })

  it('splits a lane in two where a bulge cuts all the way through it', () => {
    const shapes = laneShapes([box('app', 0, 0), box('app', 1000, 900)])
    const server = shapes.find((s) => s.section === 'server')!
    expect(server.path.match(/M/g)).toHaveLength(2)
    expect(sectionAt(shapes, { x: 1100, y: 950 })).toBe('app')
  })

  it('cuts the lane above when a node reaches up into it', () => {
    const shapes = laneShapes([box('app', 0, 0), box('server', 1000, 400)])
    expect(sliceAt(shapes, 'app', 1100).bottom).toBeLessThan(sliceAt(shapes, 'server', 1100).top)
    expect(sliceAt(shapes, 'app', 1100).top).toBe(0)
  })

  it('pulls a node dropped outside its lane into it', () => {
    const shapes = laneShapes(boxesOf(seed.nodes))
    expect(sectionAt(shapes, intoLane(shapes, 'database', { x: 300, y: 100 }))).toBe('database')
    expect(intoLane(shapes, 'app', { x: 300, y: 100 })).toEqual({ x: 300, y: 100 })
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
