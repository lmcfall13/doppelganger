import { describe, expect, it } from 'vitest'

import { fromFile, toFile } from './file'
import { sectionAt } from './layout'
import { canConnect, wireFor, withWire } from './rules'
import { seedFile } from './seed'
import { traceFrom } from './trace'

const seed = fromFile(seedFile('rows'))
const title = (id: string) => seed.nodes.find((n) => n.id === id)?.data.title

describe('sections', () => {
  it('puts a point in the lane it falls in', () => {
    expect(sectionAt('rows', { x: 500, y: 300 })).toBe('app')
    expect(sectionAt('rows', { x: 500, y: 800 })).toBe('server')
    expect(sectionAt('columns', { x: 2100, y: 300 })).toBe('database')
  })

  it('picks the nearest lane for a point outside every lane', () => {
    expect(sectionAt('rows', { x: 500, y: 5000 })).toBe('database')
  })
})

describe('wiring', () => {
  const c = (source: string, sourceHandle: string, target: string, targetHandle: string) => ({
    source, sourceHandle, target, targetHandle,
  })

  it('connects a screen button to a flow input', () => {
    expect(canConnect(seed.nodes, c('my-todos', 'exec-out:add', 'show-error', 'exec-in'))).toBe(true)
  })

  it('refuses exec to data, and data of another type', () => {
    expect(canConnect(seed.nodes, c('my-todos', 'exec-out:add', 'send-to-server', 'in:text'))).toBe(false)
    expect(canConnect(seed.nodes, c('my-todos', 'out:new-todo', 'receive-todo', 'in:request'))).toBe(false)
  })

  it('replaces the wire on a data input that already has one', () => {
    const wire = wireFor(seed.nodes, c('receive-todo', 'out:todo', 'add-to-list', 'in:todo'))
    const into = withWire(seed.edges, wire).filter((e) => e.target === 'add-to-list' && e.targetHandle === 'in:todo')
    expect(into.map((e) => e.source)).toEqual(['receive-todo'])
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
    expect(trace.steps.find((s) => s.nodeId === 'add-to-list')?.branch).toBe('200–299')
    // The table is written to on the path, so it lights up as context.
    expect(trace.nodes.has('todos-table')).toBe(true)
  })
})

describe('file format', () => {
  it('round-trips without losing nodes or wires', () => {
    const again = fromFile(JSON.parse(toFile(seed.mode, seed.layout, seed.nodes, seed.edges)))
    expect(again.nodes).toEqual(seed.nodes)
    expect(again.edges.map((e) => e.id)).toEqual(seed.edges.map((e) => e.id))
  })
})
