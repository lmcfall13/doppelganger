import type { Annotation, AnnotationStatus, FeatureKey, GlossaryTerm, Proposal, ProposalStatus, ProposedEdge, ProposedNode, Scope, Selection, TermId } from '@doppelganger/extractor/schema';
import { ensureFeature } from './features';
import { ensureProject, nextId, type Database } from './db';

// One project's explanation layer: the glossary, annotations, titles, selections and
// proposals. Plain reads and writes only; the rules live in ../knowledge. Every
// statement names the project, so two projects never see each other's rows.

/** An annotation as stored: which feature it belongs to, and the code's fingerprint when it was written. */
export interface AnnotationRow extends Annotation {
  feature: FeatureKey;
  /** Null for a ghost node, which has no code yet. */
  fingerprint: string | null;
}

export interface SelectionRow extends Selection {
  feature: FeatureKey;
}

export interface Titles {
  stageTitles: Record<TermId, string>;
  partTitles: Record<TermId, string>;
}

export type KnowledgeStore = ReturnType<typeof createKnowledgeStore>;

type Param = string | number | null;

export function createKnowledgeStore(db: Database, project: string) {
  ensureProject(db, project);
  const all = <T>(sql: string, ...params: Param[]) => db.prepare(sql).all(...params) as unknown as T[];
  const one = <T>(sql: string, ...params: Param[]) => db.prepare(sql).get(...params) as unknown as T | undefined;
  const run = (sql: string, ...params: Param[]) => db.prepare(sql).run(...params);

  const toTerm = (row: { id: string; stages: string; name: string; explanation: string }): GlossaryTerm => ({
    id: row.id,
    name: row.name,
    explanation: row.explanation,
    stages: JSON.parse(row.stages),
  });
  type AnnotationRecord = { feature_key: string; node_id: string; stage_id: string; part_id: string; is_key: number; note: string; status: AnnotationStatus; fingerprint: string | null };
  const toAnnotation = (row: AnnotationRecord): AnnotationRow => ({
    feature: row.feature_key,
    node: row.node_id,
    stage: row.stage_id,
    part: row.part_id,
    key: row.is_key === 1,
    note: row.note,
    status: row.status,
    fingerprint: row.fingerprint,
  });
  type SelectionRecord = { id: string; feature_key: string; name: string; text: string; nodes: string; edges: string; status: 'ok' | 'check' };
  const toSelection = (row: SelectionRecord): SelectionRow => ({
    id: row.id,
    feature: row.feature_key,
    name: row.name,
    text: row.text,
    nodes: JSON.parse(row.nodes),
    edges: JSON.parse(row.edges),
    status: row.status,
  });
  type ProposalRecord = { id: string; feature_key: string | null; scope_id: string | null; status: ProposalStatus; nodes: string; edges: string };
  const toProposal = (row: ProposalRecord): Proposal => ({
    id: row.id,
    feature: row.feature_key,
    scope: row.scope_id,
    status: row.status,
    nodes: JSON.parse(row.nodes),
    edges: JSON.parse(row.edges),
  });

  type ScopeRecord = { id: string; title: string; nodes: string; screen: string | null; feature_key: string | null; created: string };
  const toScope = (row: ScopeRecord): Scope => ({ id: row.id, title: row.title, nodes: JSON.parse(row.nodes), screen: row.screen, feature: row.feature_key, created: row.created });

  return {
    // The glossary, in the order terms were added.
    glossary: () => all<Parameters<typeof toTerm>[0]>('SELECT * FROM glossary WHERE project_id = ? ORDER BY rowid', project).map(toTerm),
    term(id: TermId): GlossaryTerm | undefined {
      const row = one<Parameters<typeof toTerm>[0]>('SELECT * FROM glossary WHERE project_id = ? AND id = ?', project, id);
      return row && toTerm(row);
    },
    addTerm(term: Omit<GlossaryTerm, 'id'>): GlossaryTerm {
      const id = nextId(db, project, 't');
      run('INSERT INTO glossary (project_id, id, stages, name, explanation) VALUES (?, ?, ?, ?, ?)', project, id, JSON.stringify(term.stages), term.name, term.explanation);
      return { id, ...term };
    },
    updateTerm(term: GlossaryTerm) {
      run('UPDATE glossary SET stages = ?, name = ?, explanation = ? WHERE project_id = ? AND id = ?', JSON.stringify(term.stages), term.name, term.explanation, project, term.id);
    },
    /** Deletes a term and any feature's title for it. */
    removeTerm(id: TermId) {
      for (const key of all<{ key: string }>('SELECT key FROM feature WHERE project_id = ?', project).map((row) => row.key)) {
        const titles = this.titles(key);
        if (id in titles.stageTitles || id in titles.partTitles) {
          delete titles.stageTitles[id];
          delete titles.partTitles[id];
          run('UPDATE feature SET stage_titles = ?, part_titles = ? WHERE project_id = ? AND key = ?', JSON.stringify(titles.stageTitles), JSON.stringify(titles.partTitles), project, key);
        }
      }
      run('DELETE FROM glossary WHERE project_id = ? AND id = ?', project, id);
    },

    titles(key: FeatureKey): Titles {
      const row = one<{ stage_titles: string; part_titles: string }>('SELECT stage_titles, part_titles FROM feature WHERE project_id = ? AND key = ?', project, key);
      return { stageTitles: row ? JSON.parse(row.stage_titles) : {}, partTitles: row ? JSON.parse(row.part_titles) : {} };
    },
    /** Sets a feature's label for a stage or part. An empty title removes it. */
    setTitle(key: FeatureKey, kind: 'stage' | 'part', term: TermId, title: string) {
      ensureFeature(db, project, key);
      const titles = this.titles(key);
      const map = kind === 'stage' ? titles.stageTitles : titles.partTitles;
      if (title) map[term] = title;
      else delete map[term];
      const column = kind === 'stage' ? 'stage_titles' : 'part_titles';
      run(`UPDATE feature SET ${column} = ? WHERE project_id = ? AND key = ?`, JSON.stringify(map), project, key);
    },

    /** Annotations, sorted by feature and node, for one feature or all of them. */
    annotations(key?: FeatureKey): AnnotationRow[] {
      return (key === undefined
        ? all<AnnotationRecord>('SELECT * FROM annotation WHERE project_id = ? ORDER BY feature_key, node_id', project)
        : all<AnnotationRecord>('SELECT * FROM annotation WHERE project_id = ? AND feature_key = ? ORDER BY node_id', project, key)
      ).map(toAnnotation);
    },
    putAnnotation(row: AnnotationRow) {
      ensureFeature(db, project, row.feature);
      run(
        `INSERT INTO annotation (project_id, feature_key, node_id, stage_id, part_id, is_key, note, status, fingerprint) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(project_id, feature_key, node_id) DO UPDATE SET stage_id = excluded.stage_id, part_id = excluded.part_id, is_key = excluded.is_key,
           note = excluded.note, status = excluded.status, fingerprint = excluded.fingerprint`,
        project, row.feature, row.node, row.stage, row.part, row.key ? 1 : 0, row.note, row.status, row.fingerprint,
      );
    },
    removeAnnotation(key: FeatureKey, node: string) {
      run('DELETE FROM annotation WHERE project_id = ? AND feature_key = ? AND node_id = ?', project, key, node);
    },

    selections(key?: FeatureKey): SelectionRow[] {
      return (key === undefined
        ? all<SelectionRecord>('SELECT * FROM selection WHERE project_id = ? ORDER BY rowid', project)
        : all<SelectionRecord>('SELECT * FROM selection WHERE project_id = ? AND feature_key = ? ORDER BY rowid', project, key)
      ).map(toSelection);
    },
    selection(id: string): SelectionRow | undefined {
      const row = one<SelectionRecord>('SELECT * FROM selection WHERE project_id = ? AND id = ?', project, id);
      return row && toSelection(row);
    },
    addSelection(key: FeatureKey, selection: Omit<Selection, 'id' | 'status'>): SelectionRow {
      ensureFeature(db, project, key);
      const id = nextId(db, project, 's');
      run('INSERT INTO selection (project_id, id, feature_key, name, text, nodes, edges) VALUES (?, ?, ?, ?, ?, ?, ?)', project, id, key, selection.name, selection.text, JSON.stringify(selection.nodes), JSON.stringify(selection.edges));
      return this.selection(id)!;
    },
    putSelection(row: SelectionRow) {
      run('UPDATE selection SET name = ?, text = ?, nodes = ?, edges = ?, status = ? WHERE project_id = ? AND id = ?', row.name, row.text, JSON.stringify(row.nodes), JSON.stringify(row.edges), row.status, project, row.id);
    },
    removeSelection(id: string) {
      run('DELETE FROM selection WHERE project_id = ? AND id = ?', project, id);
    },

    proposals(key?: FeatureKey): Proposal[] {
      return (key === undefined
        ? all<ProposalRecord>('SELECT * FROM proposal WHERE project_id = ? ORDER BY rowid', project)
        : all<ProposalRecord>('SELECT * FROM proposal WHERE project_id = ? AND feature_key = ? ORDER BY rowid', project, key)
      ).map(toProposal);
    },
    proposal(id: string): Proposal | undefined {
      const row = one<ProposalRecord>('SELECT * FROM proposal WHERE project_id = ? AND id = ?', project, id);
      return row && toProposal(row);
    },
    /** A proposal over a feature, or over a scope. */
    addProposal(on: { feature: FeatureKey } | { scope: string }, nodes: ProposedNode[], edges: ProposedEdge[]): Proposal {
      if ('feature' in on) ensureFeature(db, project, on.feature);
      const id = nextId(db, project, 'p');
      run(
        'INSERT INTO proposal (project_id, id, feature_key, scope_id, nodes, edges) VALUES (?, ?, ?, ?, ?, ?)',
        project, id, 'feature' in on ? on.feature : null, 'scope' in on ? on.scope : null, JSON.stringify(nodes), JSON.stringify(edges),
      );
      return this.proposal(id)!;
    },
    scopeProposals(scope: string): Proposal[] {
      return all<ProposalRecord>('SELECT * FROM proposal WHERE project_id = ? AND scope_id = ? ORDER BY rowid', project, scope).map(toProposal);
    },

    /** The scopes the agent set, oldest first. */
    scopes(): Scope[] {
      return all<ScopeRecord>('SELECT * FROM scope WHERE project_id = ? ORDER BY rowid', project).map(toScope);
    },
    scope(id: string): Scope | undefined {
      const row = one<ScopeRecord>('SELECT * FROM scope WHERE project_id = ? AND id = ?', project, id);
      return row && toScope(row);
    },
    setScopeFeature(id: string, feature: FeatureKey | null) {
      run('UPDATE scope SET feature_key = ? WHERE project_id = ? AND id = ?', feature, project, id);
    },
    addScope(scope: Omit<Scope, 'id' | 'created'>): Scope {
      const id = nextId(db, project, 'sc');
      run('INSERT INTO scope (project_id, id, title, nodes, screen, feature_key, created) VALUES (?, ?, ?, ?, ?, ?, ?)', project, id, scope.title, JSON.stringify(scope.nodes), scope.screen, scope.feature, new Date().toISOString());
      return this.scope(id)!;
    },
    putProposal(proposal: Proposal) {
      run('UPDATE proposal SET status = ?, nodes = ?, edges = ? WHERE project_id = ? AND id = ?', proposal.status, JSON.stringify(proposal.nodes), JSON.stringify(proposal.edges), project, proposal.id);
    },
  };
}
