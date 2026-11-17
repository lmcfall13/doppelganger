import { describe, expect, it } from 'vitest';
import type { FeatureExplanation, GlossaryTerm, GraphNode } from '@doppelganger/extractor/schema';
import type { CanvasEdge, CanvasNode } from '../../src/workstation/graph/model';
import { zoomHighlight, zoomView } from '../../src/workstation/graph/zoom';

// The Delete a to-do example from vault/Decisions/0023, cut down.

const node = (id: string): CanvasNode => ({ id, label: id, folder: 'src', node: { package: 'server', file: 'a.ts', lines: [1, 1], owner: null, role: 'plain', phase: 'request' } as GraphNode });
const edge = (source: string, target: string, kind: 'calls' | 'next' = 'calls'): CanvasEdge => ({ id: `${kind}:${source}>${target}`, kind, source, target });

const glossary: GlossaryTerm[] = [
  { id: 't1', name: 'Identify', explanation: 'Working out who is asking', stages: [] },
  { id: 't2', name: 'Do', explanation: 'The action itself', stages: [] },
  { id: 't3', name: 'Read the credential', explanation: 'Takes the token', stages: ['t1'] },
  { id: 't4', name: 'Data access', explanation: 'Reads stored data', stages: ['t1', 't2'] },
  { id: 't5', name: 'Business rule', explanation: 'The rule itself', stages: ['t2'] },
];

const explanation: FeatureExplanation = {
  key: 'f',
  stageTitles: { t1: "Make sure you're logged in", t2: 'Delete it' },
  partTitles: { t5: 'Only your own' },
  annotations: [
    { node: 'auth', stage: 't1', part: 't3', key: true, note: '', status: 'ok' },
    { node: 'findUser', stage: 't1', part: 't4', key: false, note: '', status: 'ok' },
    { node: 'deleteTodo', stage: 't2', part: 't5', key: true, note: '', status: 'check' },
    { node: 'removeTodo', stage: 't2', part: 't4', key: true, note: '', status: 'ok' },
    { node: 'gone', stage: 't2', part: 't4', key: false, note: '', status: 'stale' },
  ],
  selections: [],
  proposals: [],
};

const nodes = ['auth', 'findUser', 'handler', 'deleteTodo', 'removeTodo'].map(node);
const edges = [edge('auth', 'findUser'), edge('auth', 'handler', 'next'), edge('handler', 'deleteTodo'), edge('deleteTodo', 'removeTodo')];

describe('the Story zoom', () => {
  it('draws one box per stage, titled for the feature, plus one for what is not explained', () => {
    const view = zoomView(nodes, edges, explanation, glossary, 'story');
    expect(view.boxes.map((box) => [box.id, box.label, box.sub, box.members.length, box.keys])).toEqual([
      ['stage:t1', "Make sure you're logged in", 'Identify', 2, 1],
      ['unexplained', 'Not explained yet', '', 1, 0],
      ['stage:t2', 'Delete it', 'Do', 2, 2],
    ]);
    expect(view.boxes[0].explanation).toBe('Working out who is asking');
  });

  it('merges the edges between boxes and drops the ones inside a box', () => {
    const view = zoomView(nodes, edges, explanation, glossary, 'story');
    expect(view.edges).toEqual([
      { id: 'stage:t1>unexplained', source: 'stage:t1', target: 'unexplained', count: 1, kind: 'next' },
      { id: 'unexplained>stage:t2', source: 'unexplained', target: 'stage:t2', count: 1, kind: 'calls' },
    ]);
  });
});

describe('the Parts zoom', () => {
  it('draws one box per part inside its stage, so a shared part appears under each stage', () => {
    const view = zoomView(nodes, edges, explanation, glossary, 'parts');
    expect(view.boxes.map((box) => [box.id, box.label, box.sub, box.group])).toEqual([
      ['part:t1/t3', 'Read the credential', "Make sure you're logged in", 'stage:t1'],
      ['part:t1/t4', 'Data access', "Make sure you're logged in", 'stage:t1'],
      ['unexplained', 'Not explained yet', '', undefined],
      ['part:t2/t5', 'Only your own', "Business rule · Delete it", 'stage:t2'],
      ['part:t2/t4', 'Data access', 'Delete it', 'stage:t2'],
    ]);
    expect(view.edges.map((e) => e.id)).toContain('part:t1/t3>part:t1/t4');
  });

  it('puts everything in "Not explained yet" when there is no explanation', () => {
    const view = zoomView(nodes, edges, undefined, glossary, 'parts');
    expect(view.boxes.map((box) => box.id)).toEqual(['unexplained']);
    expect(view.edges).toEqual([]);
  });
});

describe('highlighting a zoom', () => {
  it('lights the boxes holding lit functions and the merged edges of lit edges', () => {
    const view = zoomView(nodes, edges, explanation, glossary, 'story');
    const lit = zoomHighlight(view, edges, { nodes: new Set(['deleteTodo']), edges: new Set(['calls:handler>deleteTodo', 'calls:auth>findUser']) });
    expect([...lit.nodes]).toEqual(['stage:t2']);
    expect([...lit.edges]).toEqual(['unexplained>stage:t2']);
  });
});
