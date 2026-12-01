import type { AddressInfo } from 'node:net';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Graph, GraphNode, InteractionRoutes, Proposal } from '@doppelganger/extractor/schema';
import { createApi } from '../src/api';
import { createFeatureService } from '../src/featureView';
import { createGraphService } from '../src/graphService';
import { createHttpServer } from '../src/http';
import { reconcile, type ReconcileInput } from '../src/knowledge/reconcile';
import { createKnowledgeService, KnowledgeError } from '../src/knowledge/service';
import { openDatabase } from '../src/store/db';
import { createSqliteFeatureStore } from '../src/store/features';
import type { AnnotationRow, SelectionRow } from '../src/store/knowledge';

// The explanation layer: vault/Decisions/0023 and vault/Specs/Agent Tools and Storage Spec.md.

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length > 0) cleanup.pop()!();
});

const node = (entry?: string): GraphNode => ({ package: 'server', file: 'server/a.ts', lines: [1, 2], owner: null, role: entry ? 'handler' : 'plain', phase: 'request', ...(entry ? { entry } : {}) });

/** A feature that deletes a to-do: handler → service → store → conversion. `other` is outside it. */
function makeGraph(nodes = ['h', 'svc', 'store', 'conv', 'other']): Graph {
  const graph: Graph = { root: 'app', packages: ['server'], nodes: {}, calls: {}, next: {}, unresolved: {} };
  for (const id of nodes) graph.nodes[id] = node(id === 'h' ? 'DELETE /todos/:id' : undefined);
  const calls: [string, string][] = [['h', 'svc'], ['svc', 'store'], ['store', 'conv'], ['svc', 'renamedStore'], ['renamedStore', 'conv']];
  for (const [from, to] of calls) if (from in graph.nodes && to in graph.nodes) (graph.calls[from] ??= []).push(to);
  return graph;
}

const FEATURE = 'm/Row.tsx#Row/Pressable[Delete]/onPress';
const interaction: InteractionRoutes = {
  handler: null, routes: ['DELETE /todos/:id'], unresolved: [], key: FEATURE, file: 'm/Row.tsx', line: 1,
  component: 'Row', element: 'Pressable', name: 'Delete', nameFrom: 'label', event: 'onPress', data: [],
};

function setup() {
  const db = openDatabase(':memory:');
  const state = { graph: makeGraph(), fingerprints: { h: 'f-h', svc: 'f-svc', store: 'f-store', conv: 'f-conv', other: 'f-other' } as Record<string, string> };
  const features = createFeatureService({ interactions: () => [interaction], store: createSqliteFeatureStore(db, 'todo-app') });
  const knowledge = createKnowledgeService({ db, project: 'todo-app', graph: () => state.graph, fingerprints: () => state.fingerprints, features });
  const identify = knowledge.addTerm({ name: 'Identify', explanation: 'Working out who is asking' });
  const doIt = knowledge.addTerm({ name: 'Do', explanation: 'The action itself' });
  const access = knowledge.addTerm({ name: 'Data access', explanation: 'Reads and writes stored data', stages: [identify.id, doIt.id] });
  const rule = knowledge.addTerm({ name: 'Business rule', stages: [doIt.id] });
  return { db, state, features, knowledge, identify, doIt, access, rule };
}

const rejects = (work: () => unknown, status: number) => {
  try {
    work();
  } catch (error) {
    expect(error).toBeInstanceOf(KnowledgeError);
    expect((error as KnowledgeError).status).toBe(status);
    return;
  }
  throw new Error(`expected a ${status}`);
};

describe('the glossary', () => {
  it('gives terms permanent IDs and keeps stages and parts apart', () => {
    const { knowledge, identify, access } = setup();
    expect(identify.id).toBe('t1');
    expect(access).toMatchObject({ id: 't3', stages: ['t1', 't2'] });
    rejects(() => knowledge.addTerm({ name: 'Nested', stages: [access.id] }), 400);
    rejects(() => knowledge.addTerm({ name: 'identify' }), 409);
    expect(knowledge.addTerm({ name: 'Identify', stages: [identify.id] }).stages).toEqual(['t1']);
    rejects(() => knowledge.updateTerm(identify.id, { stages: [identify.id] }), 400);
  });

  it('refuses to remove a term in use, or a stage with parts under it, and reports usage', () => {
    const { knowledge, doIt, access, rule } = setup();
    knowledge.annotate(FEATURE, 'store', { stage: doIt.id, part: access.id });
    rejects(() => knowledge.removeTerm(access.id), 409);
    rejects(() => knowledge.removeTerm(doIt.id), 409);
    expect(knowledge.glossary().find((term) => term.id === access.id)?.uses).toEqual({ features: [FEATURE], functions: 1 });
    expect(knowledge.glossary().find((term) => term.id === rule.id)?.uses.functions).toBe(0);
    knowledge.removeTerm(rule.id);
    expect(knowledge.glossary().map((term) => term.id)).not.toContain(rule.id);
  });

  it('refuses to take a stage away from a part that functions use under it', () => {
    const { knowledge, identify, doIt, access } = setup();
    knowledge.annotate(FEATURE, 'store', { stage: doIt.id, part: access.id });
    rejects(() => knowledge.updateTerm(access.id, { stages: [identify.id] }), 409);
    expect(knowledge.updateTerm(access.id, { stages: [doIt.id], explanation: 'Stored data' }).stages).toEqual([doIt.id]);
  });
});

describe('annotations', () => {
  it('take only glossary terms, with the part under the stage, on nodes in the feature', () => {
    const { knowledge, identify, doIt, access, rule } = setup();
    expect(knowledge.annotate(FEATURE, 'svc', { stage: doIt.id, part: rule.id, key: true, note: 'Checks ownership' })).toEqual({
      node: 'svc', stage: doIt.id, part: rule.id, key: true, note: 'Checks ownership', status: 'ok',
    });
    rejects(() => knowledge.annotate(FEATURE, 'svc', { stage: identify.id, part: rule.id }), 400);
    rejects(() => knowledge.annotate(FEATURE, 'svc', { stage: access.id, part: access.id }), 400);
    rejects(() => knowledge.annotate(FEATURE, 'other', { stage: doIt.id, part: rule.id }), 400);
    rejects(() => knowledge.annotate('nope', 'svc', { stage: doIt.id, part: rule.id }), 404);
  });

  it('list what in the subgraph is not explained yet', () => {
    const { knowledge, doIt, rule } = setup();
    knowledge.annotate(FEATURE, 'svc', { stage: doIt.id, part: rule.id });
    expect(knowledge.feature(FEATURE).unexplained).toEqual(['conv', 'h', 'store']);
  });

  it('keep stage and part titles per feature, and drop a title when its term goes', () => {
    const { knowledge, doIt, rule } = setup();
    knowledge.setTitle(FEATURE, doIt.id, 'Delete it');
    knowledge.setTitle(FEATURE, rule.id, 'Only your own');
    expect(knowledge.feature(FEATURE)).toMatchObject({ stageTitles: { [doIt.id]: 'Delete it' }, partTitles: { [rule.id]: 'Only your own' } });
    knowledge.removeTerm(rule.id);
    expect(knowledge.feature(FEATURE).partTitles).toEqual({});
    knowledge.setTitle(FEATURE, doIt.id, '');
    expect(knowledge.feature(FEATURE).stageTitles).toEqual({});
  });
});

describe('when the code changes', () => {
  it('marks an edited function check, and clears it when it is annotated again', () => {
    const { knowledge, state, doIt, access } = setup();
    knowledge.annotate(FEATURE, 'store', { stage: doIt.id, part: access.id });
    state.fingerprints = { ...state.fingerprints, store: 'f-store-edited' };
    knowledge.reconcile();
    expect(knowledge.feature(FEATURE).annotations[0].status).toBe('check');
    knowledge.annotate(FEATURE, 'store', { stage: doIt.id, part: access.id });
    expect(knowledge.feature(FEATURE).annotations[0].status).toBe('ok');
  });

  it('moves annotations and selections to a renamed function with the same code', () => {
    const { knowledge, state, doIt, access } = setup();
    knowledge.annotate(FEATURE, 'store', { stage: doIt.id, part: access.id, key: true });
    knowledge.addSelection(FEATURE, { name: 'Deleted', nodes: ['h', 'store'], edges: [{ from: 'svc', to: 'store' }] });
    state.graph = makeGraph(['h', 'svc', 'renamedStore', 'conv', 'other']);
    state.fingerprints = { h: 'f-h', svc: 'f-svc', renamedStore: 'f-store', conv: 'f-conv', other: 'f-other' };
    knowledge.reconcile();
    const feature = knowledge.feature(FEATURE);
    expect(feature.annotations).toEqual([{ node: 'renamedStore', stage: doIt.id, part: access.id, key: true, note: '', status: 'ok' }]);
    expect(feature.selections[0]).toMatchObject({ nodes: ['h', 'renamedStore'], edges: [{ from: 'svc', to: 'renamedStore' }], status: 'ok' });
  });

  it('marks a removed function stale and a selection that lost it check', () => {
    const { knowledge, state, doIt, access } = setup();
    knowledge.annotate(FEATURE, 'store', { stage: doIt.id, part: access.id });
    knowledge.addSelection(FEATURE, { name: 'Deleted', nodes: ['store'] });
    state.graph = makeGraph(['h', 'svc', 'conv', 'other']);
    knowledge.reconcile();
    const feature = knowledge.feature(FEATURE);
    expect(feature.annotations[0].status).toBe('stale');
    expect(feature.selections[0].status).toBe('check');
  });
});

describe('the reconcile rules', () => {
  const row = (node: string, fingerprint: string | null, status: AnnotationRow['status'] = 'ok'): AnnotationRow => ({ feature: 'f', node, stage: 't1', part: 't2', key: false, note: '', status, fingerprint });
  const input = (over: Partial<ReconcileInput>): ReconcileInput => ({
    annotations: [], selections: [], proposals: [], graph: makeGraph(), fingerprints: { h: 'f-h', svc: 'f-svc', store: 'f-store', conv: 'f-conv' },
    subgraphs: new Map([['f', new Set(['h', 'svc', 'store', 'conv'])]]), ...over,
  });

  it('is quiet when nothing changed, so running it again changes nothing', () => {
    expect(reconcile(input({ annotations: [row('store', 'f-store')] }))).toEqual({ annotations: [], selections: [], proposals: [] });
  });

  it('does not move an annotation when two functions share the fingerprint', () => {
    const result = reconcile(input({
      annotations: [row('gone', 'f-same')],
      fingerprints: { h: 'f-h', svc: 'f-same', store: 'f-same', conv: 'f-conv' },
    }));
    expect(result.annotations).toEqual([{ from: 'gone', row: row('gone', 'f-same', 'stale') }]);
  });

  it('marks stale a function that left the feature but still exists', () => {
    const result = reconcile(input({ annotations: [row('store', 'f-store')], subgraphs: new Map([['f', new Set(['h'])]]) }));
    expect(result.annotations[0].row.status).toBe('stale');
  });

  it('brings back a function that returns with the same code', () => {
    const result = reconcile(input({ annotations: [row('store', 'f-store', 'stale')] }));
    expect(result.annotations[0].row.status).toBe('ok');
  });

  it('leaves annotations on a live proposal\'s ghost nodes alone, and finishes an approved proposal the graph now matches', () => {
    const proposal: Proposal = { id: 'p1', feature: 'f', scope: null, status: 'approved', nodes: [{ id: 'server/a.ts#validate', name: 'validate', file: 'server/a.ts', change: 'add' }], edges: [] };
    const ghost = reconcile(input({ annotations: [row('server/a.ts#validate', null)], proposals: [proposal] }));
    expect(ghost).toEqual({ annotations: [], selections: [], proposals: [] });

    const graph = makeGraph();
    graph.nodes['server/a.ts#validate'] = node();
    const done = reconcile(input({ proposals: [proposal], graph }));
    expect(done.proposals).toEqual([{ ...proposal, status: 'done' }]);
  });

  it('marks a selection check when an edge end is gone', () => {
    const selection: SelectionRow = { id: 's1', feature: 'f', name: 'x', text: '', nodes: [], edges: [{ from: 'h', to: 'gone' }], status: 'ok' };
    expect(reconcile(input({ selections: [selection] })).selections).toEqual([{ ...selection, status: 'check' }]);
  });
});

describe('proposals', () => {
  it('add ghosts by their future ID, remove existing nodes with their edges, and can be annotated', () => {
    const { knowledge, doIt, rule } = setup();
    const proposal = knowledge.propose(FEATURE, {
      nodes: [{ change: 'add', name: 'validate', file: 'server/a.ts' }, { change: 'remove', id: 'conv' }],
      edges: [{ from: 'svc', to: 'server/a.ts#validate', kind: 'calls', change: 'add' }],
    });
    expect(proposal).toMatchObject({ id: 'p1', status: 'open' });
    expect(proposal.nodes.map((n) => [n.id, n.change])).toEqual([['server/a.ts#validate', 'add'], ['conv', 'remove']]);
    expect(proposal.edges).toContainEqual({ from: 'store', to: 'conv', kind: 'calls', change: 'remove' });
    knowledge.annotate(FEATURE, 'server/a.ts#validate', { stage: doIt.id, part: rule.id });
    expect(knowledge.feature(FEATURE).annotations.map((a) => a.node)).toEqual(['server/a.ts#validate']);
  });

  it('refuse bad edges and nodes', () => {
    const { knowledge } = setup();
    rejects(() => knowledge.propose(FEATURE, {}), 400);
    rejects(() => knowledge.propose(FEATURE, { nodes: [{ change: 'remove', id: 'nope' }] }), 400);
    rejects(() => knowledge.propose(FEATURE, { nodes: [{ change: 'remove', id: 'other' }] }), 400);
    rejects(() => knowledge.propose(FEATURE, { edges: [{ from: 'h', to: 'svc', kind: 'calls', change: 'add' }] }), 400);
    rejects(() => knowledge.propose(FEATURE, { edges: [{ from: 'h', to: 'conv', kind: 'calls', change: 'remove' }] }), 400);
  });

  it('can be revised while open, approved, cancelled by either side, and finish when the code matches', () => {
    const { knowledge, state, doIt, rule } = setup();
    const add = { change: 'add' as const, name: 'validate', file: 'server/a.ts' };
    const first = knowledge.propose(FEATURE, { nodes: [add] });
    knowledge.annotate(FEATURE, 'server/a.ts#validate', { stage: doIt.id, part: rule.id });
    knowledge.cancelProposal(first.id);
    expect(knowledge.feature(FEATURE).annotations).toEqual([]);
    rejects(() => knowledge.approveProposal(first.id), 409);

    const second = knowledge.propose(FEATURE, { nodes: [add] });
    const revised = knowledge.reviseProposal(second.id, { nodes: [{ change: 'add', name: 'check', file: 'server/a.ts' }] });
    expect(revised.nodes[0].id).toBe('server/a.ts#check');
    expect(knowledge.approveProposal(second.id).status).toBe('approved');
    rejects(() => knowledge.reviseProposal(second.id, { nodes: [add] }), 409);

    state.graph = { ...makeGraph(), nodes: { ...makeGraph().nodes, 'server/a.ts#check': node() } };
    knowledge.reconcile();
    expect(knowledge.feature(FEATURE).proposals.find((p) => p.id === second.id)?.status).toBe('done');
  });
});

describe('scopes: the part of the graph the agent chose to show', () => {
  it('are saved with their nodes, which must be in the graph, and sent to the page', () => {
    const { knowledge } = setup();
    const scope = knowledge.setScope({ title: 'Build the Stats screen', nodes: ['svc', 'store', 'svc'], screen: 'Stats' });
    expect(scope).toMatchObject({ id: 'sc1', title: 'Build the Stats screen', nodes: ['svc', 'store'], screen: 'Stats' });
    expect(knowledge.setScope({ title: 'From scratch' })).toMatchObject({ id: 'sc2', nodes: [], screen: null });
    expect(Object.keys(knowledge.explanations().scopes)).toEqual(['sc1', 'sc2']);
    rejects(() => knowledge.setScope({ title: 'Bad', nodes: ['nope'] }), 400);
    rejects(() => knowledge.setScope({ title: '  ' }), 400);
  });

  it('can belong to a feature, whose explanation then covers their nodes too', () => {
    const { knowledge, doIt, rule } = setup();
    // `other` is outside the feature's own subgraph: it can't be explained under it.
    rejects(() => knowledge.annotate(FEATURE, 'other', { stage: doIt.id, part: rule.id }), 400);
    const scope = knowledge.setScope({ title: 'What else changes the same rows', nodes: ['h', 'other'], feature: FEATURE });
    expect(scope).toMatchObject({ id: 'sc1', nodes: ['h', 'other'], feature: FEATURE, screen: null });
    expect(knowledge.explanations().scopes.sc1.feature).toBe(FEATURE);
    // Now it can, and a check of the graph leaves it as it is.
    expect(knowledge.annotate(FEATURE, 'other', { stage: doIt.id, part: rule.id })).toMatchObject({ node: 'other', status: 'ok' });
    knowledge.reconcile();
    expect(knowledge.explanations().features[FEATURE].annotations.find((a) => a.node === 'other')?.status).toBe('ok');
    // A scope with no feature stands alone, and a feature that doesn't exist is refused.
    expect(knowledge.setScope({ title: 'Alone', nodes: ['other'] }).feature).toBeNull();
    rejects(() => knowledge.setScope({ title: 'Bad', nodes: ['other'], feature: 'no/such#feature' }), 404);
  });

  it('say which of their nodes their feature has not explained, and can be given a feature afterwards', () => {
    const { knowledge, doIt, rule } = setup();
    const alone = knowledge.setScope({ title: 'Same rows', nodes: ['h', 'svc', 'other'] });
    expect(knowledge.scope(alone.id).unexplained).toBeUndefined();
    // Given the feature that was open, it lists what that feature has not explained of it.
    expect(knowledge.linkScope(alone.id, FEATURE)).toMatchObject({ id: alone.id, feature: FEATURE, unexplained: ['h', 'svc', 'other'] });
    knowledge.annotate(FEATURE, 'other', { stage: doIt.id, part: rule.id });
    knowledge.annotate(FEATURE, 'h', { stage: doIt.id, part: rule.id });
    expect(knowledge.scope(alone.id).unexplained).toEqual(['svc']);
    expect(knowledge.explanations().scopes[alone.id].unexplained).toEqual(['svc']);
    // And it can be taken out of the feature again.
    expect(knowledge.linkScope(alone.id, null).feature).toBeNull();
    rejects(() => knowledge.linkScope(alone.id, 'no/such#feature'), 404);
    rejects(() => knowledge.linkScope('sc99', FEATURE), 404);
  });

  it('take proposals over them: added ghosts, and removals only of their own nodes', () => {
    const { knowledge, state } = setup();
    const scope = knowledge.setScope({ title: 'Stats', nodes: ['svc', 'store'] });
    const proposal = knowledge.proposeOnScope(scope.id, {
      nodes: [{ change: 'add', name: 'countTodos', file: 'server/a.ts' }],
      edges: [{ from: 'svc', to: 'server/a.ts#countTodos', kind: 'calls', change: 'add' }],
    });
    expect(proposal).toMatchObject({ feature: null, scope: 'sc1', status: 'open' });
    expect(knowledge.scope(scope.id).proposals.map((p) => p.id)).toEqual([proposal.id]);
    expect(knowledge.explanations().scopes.sc1.proposals.map((p) => p.id)).toEqual([proposal.id]);
    rejects(() => knowledge.proposeOnScope(scope.id, { nodes: [{ change: 'remove', id: 'conv' }] }), 400);
    rejects(() => knowledge.proposeOnScope('sc9', { nodes: [{ change: 'add', name: 'x', file: 'server/a.ts' }] }), 404);

    // Approved, it is done once the graph has what it adds, as a feature's proposal is.
    knowledge.approveProposal(proposal.id);
    state.graph = { ...makeGraph(), nodes: { ...makeGraph().nodes, 'server/a.ts#countTodos': node() }, calls: { ...makeGraph().calls, svc: ['store', 'server/a.ts#countTodos'] } };
    knowledge.reconcile();
    expect(knowledge.scope(scope.id).proposals[0].status).toBe('done');
  });
});

describe('the explanation API', () => {
  async function start() {
    const { knowledge, features } = setup();
    const outFile = path.join(mkdtempSync(path.join(tmpdir(), 'dg-k-')), 'graph.json');
    const service = createGraphService({ build: () => '{}\n', outFile, log: () => {} });
    const tests = { list: () => ({ tests: [], unnumbered: [], duplicates: [], unstructured: [] }), run: async () => [] };
    const handle = createApi({ features, knowledge, tests, database: () => ({ file: 'x', missing: true, tables: [] }) });
    const server = createHttpServer(service, path.dirname(outFile), {
      handle,
      streams: [
        { event: 'features', current: features.current, subscribe: features.subscribe },
        { event: 'explanations', current: knowledge.current, subscribe: knowledge.subscribe },
      ],
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    cleanup.push(() => {
      server.closeAllConnections();
      server.close();
    });
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }
  const json = { 'content-type': 'application/json' };
  const key = encodeURIComponent(FEATURE);

  it('writes and reads an explanation, with rule errors as their status', async () => {
    const base = await start();
    const put = (node: string, body: object) => fetch(`${base}/api/features/${key}/annotations/${encodeURIComponent(node)}`, { method: 'PUT', headers: json, body: JSON.stringify(body) });
    expect((await put('svc', { stage: 't2', part: 't4', key: true })).status).toBe(200);
    expect((await put('svc', { stage: 't1', part: 't4' })).status).toBe(400);
    expect((await put('svc', { stage: 't2' })).status).toBe(400);
    expect((await fetch(`${base}/api/glossary/t4`, { method: 'DELETE' })).status).toBe(409);
    expect((await fetch(`${base}/api/glossary/t4`, { method: 'DELETE', headers: { origin: 'https://evil.example' } })).status).toBe(403);

    const explanation = await (await fetch(`${base}/api/features/${key}/explanation`)).json();
    expect(explanation.annotations).toEqual([{ node: 'svc', stage: 't2', part: 't4', key: true, note: '', status: 'ok' }]);
    expect(explanation.unexplained).toEqual(['conv', 'h', 'store']);
  });

  it('runs a proposal through approve and cancel', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/features/${key}/proposals`, { method: 'POST', headers: json, body: JSON.stringify({ nodes: [{ change: 'add', name: 'validate', file: 'server/a.ts' }] }) });
    expect(res.status).toBe(201);
    const { id } = await res.json();
    expect((await (await fetch(`${base}/api/proposals/${id}/approve`, { method: 'POST' })).json()).status).toBe('approved');
    expect((await (await fetch(`${base}/api/proposals/${id}/cancel`, { method: 'POST' })).json()).status).toBe('cancelled');
    expect((await fetch(`${base}/api/proposals/${id}/cancel`, { method: 'POST' })).status).toBe(409);
  });

  it('sends explanations after the features over server-sent events, and again on a change', async () => {
    const base = await start();
    const controller = new AbortController();
    cleanup.push(() => controller.abort());
    const reader = (await fetch(`${base}/events`, { signal: controller.signal })).body!.getReader();
    const decoder = new TextDecoder();
    let text = '';
    const until = async (needle: string, count = 1) => {
      while (text.split(needle).length - 1 < count) text += decoder.decode((await reader.read()).value, { stream: true });
    };
    await until('event: explanations');
    expect(text.indexOf('event: features')).toBeLessThan(text.indexOf('event: explanations'));
    await fetch(`${base}/api/glossary`, { method: 'POST', headers: json, body: JSON.stringify({ name: 'Authorize' }) });
    await until('event: explanations', 2);
    expect(text).toContain('Authorize');
  });
});
