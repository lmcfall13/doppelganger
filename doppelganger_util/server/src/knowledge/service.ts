import { featureSubgraph } from '@doppelganger/extractor/queries';
import type {
  Annotation,
  EdgeRef,
  Explanations,
  FeatureExplanation,
  FeatureKey,
  GlossaryTerm,
  Graph,
  Proposal,
  ProposedEdge,
  ProposedNode,
  Scope,
  ScopeView,
  Selection,
  TermId,
} from '@doppelganger/extractor/schema';
import type { FeatureService } from '../featureView';
import { transaction, type Database } from '../store/db';
import { createKnowledgeStore, type AnnotationRow } from '../store/knowledge';
import { ghostsByFeature, reconcile } from './reconcile';

// The rules of the explanation layer, on top of the store. Every write comes through
// here, from the page or from the agent's tools via the API, and every change is
// published to the page. What the rules are: vault/Decisions/0023 and
// vault/Specs/Agent Tools and Storage Spec.md.

/** A rule was broken. `status` is the HTTP status the API answers with. */
export class KnowledgeError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface TermUse {
  features: FeatureKey[];
  functions: number;
}

export interface KnowledgeService {
  explanations(): Explanations;
  /** The view as the text sent to the page. */
  current(): string;
  subscribe(listener: (json: string) => void): () => void;
  /** One feature's explanation, plus the functions in its subgraph that have none yet. */
  feature(key: FeatureKey): FeatureExplanation & { unexplained: string[] };
  /** The glossary, with what uses each term. */
  glossary(): (GlossaryTerm & { uses: TermUse })[];
  addTerm(input: { name: string; explanation?: string; stages?: TermId[] }): GlossaryTerm;
  updateTerm(id: TermId, patch: { name?: string; explanation?: string; stages?: TermId[] }): GlossaryTerm;
  removeTerm(id: TermId): void;
  annotate(key: FeatureKey, node: string, input: { stage: TermId; part: TermId; key?: boolean; note?: string }): Annotation;
  unannotate(key: FeatureKey, node: string): void;
  setTitle(key: FeatureKey, term: TermId, title: string): void;
  addSelection(key: FeatureKey, input: { name: string; text?: string; nodes?: string[]; edges?: EdgeRef[] }): Selection;
  updateSelection(id: string, patch: { name?: string; text?: string; nodes?: string[]; edges?: EdgeRef[] }): Selection;
  removeSelection(id: string): void;
  propose(key: FeatureKey, input: { nodes?: ProposalNodeInput[]; edges?: ProposedEdge[] }): Proposal;
  /** Saves the part of the graph the agent chose to show (decision 0034). Every node must be in the graph. */
  setScope(input: { title: string; nodes?: string[]; screen?: string | null; feature?: FeatureKey | null }): Scope;
  scope(id: string): ScopeView;
  /** Makes a scope belong to a feature (or to none): the feature then stays open with the scope's nodes as its graph. */
  linkScope(id: string, feature: FeatureKey | null): ScopeView;
  /** A proposal drawn over a scope instead of a feature. A node it removes must be in the scope. */
  proposeOnScope(scope: string, input: { nodes?: ProposalNodeInput[]; edges?: ProposedEdge[] }): Proposal;
  /** The user's edits to an open proposal: the whole new list of nodes and edges. */
  reviseProposal(id: string, input: { nodes?: ProposalNodeInput[]; edges?: ProposedEdge[] }): Proposal;
  approveProposal(id: string): Proposal;
  cancelProposal(id: string): Proposal;
  /** Re-applies the rules after the code changed. Publishes only when something changed. */
  reconcile(): void;
}

/** A node to add gives its name and file; a node to remove gives its ID. */
export type ProposalNodeInput = { change: 'add'; name: string; file: string } | { change: 'remove'; id: string };

export function createKnowledgeService(options: {
  db: Database;
  /** The project these explanations belong to. */
  project: string;
  graph: () => Graph;
  fingerprints: () => Record<string, string>;
  features: FeatureService;
}): KnowledgeService {
  const { db } = options;
  const store = createKnowledgeStore(db, options.project);
  const listeners = new Set<(json: string) => void>();
  let text = '';

  function fail(status: number, message: string): never {
    throw new KnowledgeError(status, message);
  }

  function subgraphs(): Map<FeatureKey, Set<string>> {
    const graph = options.graph();
    return new Map(options.features.view().map((feature) => [feature.key, featureSubgraph(graph, feature.routes)]));
  }

  function requireFeature(key: FeatureKey) {
    if (!options.features.has(key)) fail(404, `No feature with the key ${key}`);
  }

  function liveProposals(key: FeatureKey): Proposal[] {
    return store.proposals(key).filter((proposal) => proposal.status === 'open' || proposal.status === 'approved');
  }

  /**
   * What each feature's explanation covers: its subgraph, and the nodes of the scopes that belong to it. A scope
   * shows a feature through other nodes (another route that uses the same data, say), and those can be explained
   * under the feature too.
   */
  function explainable(): Map<FeatureKey, Set<string>> {
    const out = subgraphs();
    const graph = options.graph();
    for (const scope of store.scopes()) {
      if (!scope.feature || !out.has(scope.feature)) continue;
      const nodes = new Set(out.get(scope.feature));
      for (const node of scope.nodes) if (node in graph.nodes) nodes.add(node);
      out.set(scope.feature, nodes);
    }
    return out;
  }

  /** Nodes a feature's explanation may point at: its subgraph and its scopes' nodes, plus the ghosts its proposals add. */
  function pointable(key: FeatureKey): Set<string> {
    const nodes = new Set(explainable().get(key) ?? []);
    for (const ghost of ghostsByFeature(liveProposals(key)).get(key) ?? []) nodes.add(ghost);
    return nodes;
  }

  function hasEdge(key: FeatureKey, edge: EdgeRef): boolean {
    const graph = options.graph();
    if (graph.calls[edge.from]?.includes(edge.to) || graph.next[edge.from]?.includes(edge.to)) return true;
    return liveProposals(key).some((proposal) => proposal.edges.some((e) => e.change === 'add' && e.from === edge.from && e.to === edge.to));
  }

  function explanationOf(key: FeatureKey): FeatureExplanation {
    const strip = ({ feature: _feature, fingerprint: _fingerprint, ...annotation }: AnnotationRow): Annotation => annotation;
    return {
      key,
      ...store.titles(key),
      annotations: store.annotations(key).map(strip),
      selections: store.selections(key).map(({ feature: _feature, ...selection }) => selection),
      proposals: store.proposals(key),
    };
  }

  function explanations(): Explanations {
    const keys = new Set<FeatureKey>();
    for (const row of store.annotations()) keys.add(row.feature);
    for (const row of store.selections()) keys.add(row.feature);
    for (const row of store.proposals()) if (row.feature) keys.add(row.feature);
    for (const key of options.features.view().map((feature) => feature.key)) {
      const titles = store.titles(key);
      if (Object.keys(titles.stageTitles).length || Object.keys(titles.partTitles).length) keys.add(key);
    }
    const features: Explanations['features'] = {};
    for (const key of [...keys].sort()) features[key] = explanationOf(key);
    const scopes: Explanations['scopes'] = {};
    for (const scope of store.scopes()) scopes[scope.id] = scopeView(scope);
    return { glossary: store.glossary(), features, scopes };
  }

  function publish() {
    const next = JSON.stringify(explanations());
    if (next === text) return;
    text = next;
    for (const listener of listeners) listener(next);
  }

  /** Runs a write, then re-applies the rules, which tells the page. */
  function write<T>(work: () => T): T {
    const result = transaction(db, work);
    service.reconcile();
    return result;
  }

  function uses(id: TermId): TermUse {
    const rows = store.annotations().filter((row) => row.stage === id || row.part === id);
    return { features: [...new Set(rows.map((row) => row.feature))].sort(), functions: rows.length };
  }

  function checkStages(stages: TermId[]) {
    for (const stage of stages) {
      const term = store.term(stage);
      if (!term) fail(400, `No glossary term ${stage}`);
      if (term.stages.length > 0) fail(400, `${term.name} (${stage}) is a part, not a stage`);
    }
  }

  function checkUniqueName(name: string, isStage: boolean, except?: TermId) {
    const clash = store.glossary().find((term) => term.id !== except && term.name.toLowerCase() === name.toLowerCase() && (term.stages.length === 0) === isStage);
    if (clash) fail(409, `The glossary already has a ${isStage ? 'stage' : 'part'} called ${clash.name} (${clash.id})`);
  }

  function checkNodes(key: FeatureKey, nodes: string[]) {
    const allowed = pointable(key);
    for (const node of nodes) if (!allowed.has(node)) fail(400, `${node} is not in this feature's subgraph, or in a scope that belongs to it`);
  }

  function checkEdges(key: FeatureKey, edges: EdgeRef[]) {
    for (const edge of edges) if (!hasEdge(key, edge)) fail(400, `There is no edge from ${edge.from} to ${edge.to}`);
  }

  /** What a proposal is drawn over: the nodes it may remove, and how to say so. */
  function targetOf(on: { feature: FeatureKey | null; scope: string | null }): { removable: Set<string>; what: string } {
    if (on.scope) return { removable: new Set(requireScope(on.scope).nodes), what: 'scope' };
    return { removable: subgraphs().get(on.feature!) ?? new Set<string>(), what: "feature's subgraph" };
  }

  function requireScope(id: string): Scope {
    const scope = store.scope(id);
    if (!scope) fail(404, `No scope ${id}`);
    return scope;
  }

  function buildProposal(
    on: { feature: FeatureKey | null; scope: string | null },
    input: { nodes?: ProposalNodeInput[]; edges?: ProposedEdge[] },
  ): { nodes: ProposedNode[]; edges: ProposedEdge[] } {
    const graph = options.graph();
    const { removable: subgraph, what } = targetOf(on);
    const nodes: ProposedNode[] = (input.nodes ?? []).map((node) => {
      if (node.change === 'add') {
        const id = `${node.file}#${node.name}`;
        if (id in graph.nodes) fail(400, `${id} already exists`);
        return { id, name: node.name, file: node.file, change: 'add' };
      }
      const existing = graph.nodes[node.id];
      if (!existing) fail(400, `There is no node ${node.id} to remove`);
      if (!subgraph.has(node.id)) fail(400, `${node.id} is not in this ${what}`);
      return { id: node.id, name: node.id.slice(node.id.indexOf('#') + 1), file: existing.file, change: 'remove' };
    });
    if (nodes.length !== new Set(nodes.map((node) => node.id)).size) fail(400, 'A node appears twice in the proposal');

    const added = new Set(nodes.filter((node) => node.change === 'add').map((node) => node.id));
    const known = (id: string) => id in graph.nodes || added.has(id);
    const edges = (input.edges ?? []).map((edge): ProposedEdge => {
      if (edge.kind !== 'calls' && edge.kind !== 'next') fail(400, 'An edge kind is calls or next');
      if (!known(edge.from) || !known(edge.to)) fail(400, `An edge from ${edge.from} to ${edge.to} needs both nodes to exist or be added`);
      const present = graph[edge.kind][edge.from]?.includes(edge.to) ?? false;
      if (edge.change === 'add' && present) fail(400, `The ${edge.kind} edge from ${edge.from} to ${edge.to} already exists`);
      if (edge.change === 'remove' && !present) fail(400, `There is no ${edge.kind} edge from ${edge.from} to ${edge.to} to remove`);
      return { from: edge.from, to: edge.to, kind: edge.kind, change: edge.change };
    });
    // Removing a node removes its edges too.
    for (const node of nodes.filter((n) => n.change === 'remove')) {
      for (const kind of ['calls', 'next'] as const) {
        for (const [from, tos] of Object.entries(graph[kind])) {
          for (const to of tos) {
            if ((from === node.id || to === node.id) && !edges.some((e) => e.from === from && e.to === to && e.kind === kind)) {
              edges.push({ from, to, kind, change: 'remove' });
            }
          }
        }
      }
    }
    if (nodes.length === 0 && edges.length === 0) fail(400, 'A proposal needs at least one node or edge');
    return { nodes, edges };
  }

  function requireProposal(id: string, status?: Proposal['status']): Proposal {
    const proposal = store.proposal(id);
    if (!proposal) fail(404, `No proposal ${id}`);
    if (status && proposal.status !== status) fail(409, `Proposal ${id} is ${proposal.status}, not ${status}`);
    return proposal;
  }

  /** Annotations on a cancelled proposal's ghost nodes have nothing left to point at. Only a feature's proposals have them. */
  function dropGhostAnnotations(proposal: Proposal) {
    if (!proposal.feature) return;
    const feature = proposal.feature;
    const stillGhost = ghostsByFeature(liveProposals(feature).filter((p) => p.id !== proposal.id)).get(feature) ?? new Set();
    const graph = options.graph();
    for (const node of proposal.nodes) {
      if (node.change === 'add' && !(node.id in graph.nodes) && !stillGhost.has(node.id)) store.removeAnnotation(feature, node.id);
    }
  }

  /** A scope with its proposals and, when it belongs to a feature, its nodes that feature has not explained yet. */
  function scopeView(scope: Scope): ScopeView {
    const view: ScopeView = { ...scope, proposals: store.scopeProposals(scope.id) };
    if (!scope.feature || !options.features.has(scope.feature)) return view;
    const graph = options.graph();
    const explained = new Set(store.annotations(scope.feature).filter((annotation) => annotation.status !== 'stale').map((annotation) => annotation.node));
    return { ...view, unexplained: scope.nodes.filter((node) => node in graph.nodes && !explained.has(node)) };
  }

  const service: KnowledgeService = {
    explanations,
    current: () => text,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    feature(key) {
      requireFeature(key);
      const explanation = explanationOf(key);
      const explained = new Set(explanation.annotations.filter((a) => a.status !== 'stale').map((a) => a.node));
      const unexplained = [...(subgraphs().get(key) ?? [])].filter((node) => !explained.has(node)).sort();
      return { ...explanation, unexplained };
    },

    glossary: () => store.glossary().map((term) => ({ ...term, uses: uses(term.id) })),

    addTerm(input) {
      const name = input.name?.trim();
      if (!name) fail(400, 'A term needs a name');
      const stages = input.stages ?? [];
      checkStages(stages);
      checkUniqueName(name, stages.length === 0);
      return write(() => store.addTerm({ name, explanation: input.explanation?.trim() ?? '', stages }));
    },

    updateTerm(id, patch) {
      const term = store.term(id);
      if (!term) fail(404, `No glossary term ${id}`);
      const next: GlossaryTerm = { ...term };
      if (patch.name !== undefined) {
        next.name = patch.name.trim();
        if (!next.name) fail(400, 'A term needs a name');
      }
      if (patch.explanation !== undefined) next.explanation = patch.explanation.trim();
      if (patch.stages !== undefined) {
        if ((term.stages.length === 0) !== (patch.stages.length === 0)) fail(400, 'A stage stays a stage and a part stays a part');
        checkStages(patch.stages);
        const dropped = term.stages.filter((stage) => !patch.stages!.includes(stage));
        const stranded = store.annotations().filter((row) => row.part === id && dropped.includes(row.stage));
        if (stranded.length) fail(409, `${stranded.length} functions use ${term.name} under a stage being taken away`);
        next.stages = patch.stages;
      }
      checkUniqueName(next.name, next.stages.length === 0, id);
      write(() => store.updateTerm(next));
      return next;
    },

    removeTerm(id) {
      const term = store.term(id);
      if (!term) fail(404, `No glossary term ${id}`);
      const use = uses(id);
      if (use.functions) fail(409, `${term.name} is used by ${use.functions} functions in ${use.features.length} features`);
      const parts = store.glossary().filter((other) => other.stages.includes(id));
      if (parts.length) fail(409, `Parts sit under ${term.name}: ${parts.map((part) => part.name).join(', ')}`);
      write(() => store.removeTerm(id));
    },

    annotate(key, node, input) {
      requireFeature(key);
      checkNodes(key, [node]);
      const stage = store.term(input.stage);
      if (!stage) fail(400, `No glossary term ${input.stage}`);
      if (stage.stages.length > 0) fail(400, `${stage.name} (${stage.id}) is a part, not a stage`);
      const part = store.term(input.part);
      if (!part) fail(400, `No glossary term ${input.part}`);
      if (!part.stages.includes(stage.id)) fail(400, `${part.name} (${part.id}) is not a part of ${stage.name} (${stage.id}) in the glossary`);
      const previous = store.annotations(key).find((row) => row.node === node);
      const row: AnnotationRow = {
        feature: key,
        node,
        stage: stage.id,
        part: part.id,
        key: input.key ?? previous?.key ?? false,
        note: input.note ?? previous?.note ?? '',
        status: 'ok',
        fingerprint: options.fingerprints()[node] ?? null,
      };
      write(() => store.putAnnotation(row));
      return store.annotations(key).map(({ feature: _f, fingerprint: _p, ...annotation }) => annotation).find((a) => a.node === node)!;
    },

    unannotate(key, node) {
      requireFeature(key);
      write(() => store.removeAnnotation(key, node));
    },

    setTitle(key, termId, title) {
      requireFeature(key);
      const term = store.term(termId);
      if (!term) fail(400, `No glossary term ${termId}`);
      write(() => store.setTitle(key, term.stages.length === 0 ? 'stage' : 'part', termId, title.trim()));
    },

    addSelection(key, input) {
      requireFeature(key);
      const name = input.name?.trim();
      if (!name) fail(400, 'A selection needs a name');
      const nodes = input.nodes ?? [];
      const edges = input.edges ?? [];
      checkNodes(key, nodes);
      checkEdges(key, edges);
      const { feature: _feature, ...selection } = write(() => store.addSelection(key, { name, text: input.text?.trim() ?? '', nodes, edges }));
      return selection;
    },

    updateSelection(id, patch) {
      const current = store.selection(id);
      if (!current) fail(404, `No selection ${id}`);
      const next = { ...current };
      if (patch.name !== undefined) {
        next.name = patch.name.trim();
        if (!next.name) fail(400, 'A selection needs a name');
      }
      if (patch.text !== undefined) next.text = patch.text.trim();
      if (patch.nodes !== undefined) {
        checkNodes(current.feature, patch.nodes);
        next.nodes = patch.nodes;
      }
      if (patch.edges !== undefined) {
        checkEdges(current.feature, patch.edges);
        next.edges = patch.edges;
      }
      write(() => store.putSelection({ ...next, status: 'ok' }));
      const { feature: _feature, ...selection } = store.selection(id)!;
      return selection;
    },

    removeSelection(id) {
      if (!store.selection(id)) fail(404, `No selection ${id}`);
      write(() => store.removeSelection(id));
    },

    propose(key, input) {
      requireFeature(key);
      const { nodes, edges } = buildProposal({ feature: key, scope: null }, input);
      return write(() => store.addProposal({ feature: key }, nodes, edges));
    },

    setScope(input) {
      const title = input.title.trim();
      if (!title) fail(400, 'Give the scope a title, such as the screen or change it is for');
      const graph = options.graph();
      const nodes = [...new Set(input.nodes ?? [])];
      const missing = nodes.filter((node) => !(node in graph.nodes));
      if (missing.length) fail(400, `Not in the graph: ${missing.join(', ')}. Use node IDs from get_node or a feature.`);
      const feature = input.feature?.trim() || null;
      if (feature) requireFeature(feature);
      return write(() => store.addScope({ title, nodes, screen: input.screen?.trim() || null, feature }));
    },

    scope(id) {
      return scopeView(requireScope(id));
    },

    linkScope(id, feature) {
      requireScope(id);
      const key = feature?.trim() || null;
      if (key) requireFeature(key);
      write(() => store.setScopeFeature(id, key));
      return scopeView(requireScope(id));
    },

    proposeOnScope(scope, input) {
      requireScope(scope);
      const { nodes, edges } = buildProposal({ feature: null, scope }, input);
      return write(() => store.addProposal({ scope }, nodes, edges));
    },

    reviseProposal(id, input) {
      const proposal = requireProposal(id, 'open');
      const { nodes, edges } = buildProposal(proposal, input);
      const next: Proposal = { ...proposal, nodes, edges };
      write(() => {
        store.putProposal(next);
        dropGhostAnnotations({ ...proposal, nodes: proposal.nodes.filter((n) => !nodes.some((m) => m.id === n.id)) });
      });
      return next;
    },

    approveProposal(id) {
      const proposal = requireProposal(id, 'open');
      write(() => store.putProposal({ ...proposal, status: 'approved' }));
      return store.proposal(id)!;
    },

    cancelProposal(id) {
      const proposal = store.proposal(id);
      if (!proposal) fail(404, `No proposal ${id}`);
      if (proposal.status !== 'open' && proposal.status !== 'approved') fail(409, `Proposal ${id} is already ${proposal.status}`);
      write(() => {
        store.putProposal({ ...proposal, status: 'cancelled' });
        dropGhostAnnotations(proposal);
      });
      return store.proposal(id)!;
    },

    reconcile() {
      const result = reconcile({
        annotations: store.annotations(),
        selections: store.selections(),
        proposals: store.proposals(),
        graph: options.graph(),
        fingerprints: options.fingerprints(),
        subgraphs: explainable(),
      });
      if (result.annotations.length || result.selections.length || result.proposals.length) {
        transaction(db, () => {
          for (const { from, row } of result.annotations) {
            if (from !== row.node) store.removeAnnotation(row.feature, from);
            store.putAnnotation(row);
          }
          for (const selection of result.selections) store.putSelection(selection);
          for (const proposal of result.proposals) store.putProposal(proposal);
        });
      }
      publish();
    },
  };

  service.reconcile();
  return service;
}
