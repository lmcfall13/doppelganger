import { describe, expect, it } from 'vitest';
import type { Graph, GraphNode } from '../src/schema';
import { toJson } from '../src/serialize';

const node = (more: Partial<GraphNode> = {}): GraphNode => ({ package: 'server', file: 'server/src/a.ts', lines: [1, 2], owner: null, role: 'plain', phase: 'request', ...more });
const graphOf = (nodes: Record<string, GraphNode>): Graph => ({ root: 'projects/x', packages: ['server'], nodes, calls: {}, next: {}, unresolved: {} });

describe('toJson', () => {
  it('writes a handler\'s routes after its entry, whatever order the node holds them in', () => {
    const handler = { entries: ['PUT /a/:id', 'PATCH /a/:id'], entry: 'PUT /a/:id', ...node({ role: 'handler' }) };
    const json = toJson(graphOf({ 'a#f': handler }));
    expect(json).toContain('    "a#f": {"package":"server","file":"server/src/a.ts","lines":[1,2],"owner":null,"role":"handler","phase":"request","entry":"PUT /a/:id","entries":["PUT /a/:id","PATCH /a/:id"]}\n');
  });

  it('leaves entry and entries out of a node that has none', () => {
    const json = toJson(graphOf({ 'a#g': node(), 'a#h': node({ role: 'handler', entry: 'GET /a' }) }));
    expect(json).toContain('"a#g": {"package":"server","file":"server/src/a.ts","lines":[1,2],"owner":null,"role":"plain","phase":"request"}');
    expect(json).toContain('"phase":"request","entry":"GET /a"}');
    expect(json).not.toContain('entries');
  });

  it('reads back as the same graph', () => {
    const graph = graphOf({ 'a#f': node({ role: 'handler', entry: 'PUT /a/:id', entries: ['PUT /a/:id', 'PATCH /a/:id'] }), 'a#g': node() });
    graph.calls = { 'a#f': ['a#g'] };
    graph.unresolved = { 'a#g': [{ line: 2, code: 'x()', why: 'the callee has no known signature' }] };
    expect(JSON.parse(toJson(graph))).toEqual(graph);
  });
});
