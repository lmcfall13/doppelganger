import type { Annotation, AnnotationStatus, FeatureKey, GlossaryTerm, Proposal, ProposalStatus, ProposedEdge, ProposedNode, Selection, TermId } from '@doppelganger/extractor/schema';
import { ensureFeature } from './features';
import { nextId, type Database } from './db';

// The explanation layer's rows: the glossary, annotations, titles, selections and
// proposals. Plain reads and writes only; the rules live in ../knowledge.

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

export function createKnowledgeStore(db: Database) {
  const all = <T>(sql: string, ...params: (string | number | null)[]) => db.prepare(sql).all(...params) as unknown as T[];
  const one = <T>(sql: string, ...params: (string | number | null)[]) => db.prepare(sql).get(...params) as unknown as T | undefined;
  const run = (sql: string, ...params: (string | number | null)[]) => db.prepare(sql).run(...params);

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
  type ProposalRecord = { id: string; feature_key: string; status: ProposalStatus; nodes: string; edges: string };
  const toProposal = (row: ProposalRecord): Proposal => ({
    id: row.id,
    feature: row.feature_key,
    status: row.status,
    nodes: JSON.parse(row.nodes),
    edges: JSON.parse(row.edges),
  });

  return {
    // The glossary, in the order terms were added.
    glossary: () => all<Parameters<typeof toTerm>[0]>('SELECT * FROM glossary ORDER BY rowid').map(toTerm),
    term(id: TermId): GlossaryTerm | undefined {
      const row = one<Parameters<typeof toTerm>[0]>('SELECT * FROM glossary WHERE id = ?', id);
      return row && toTerm(row);
    },
    addTerm(term: Omit<GlossaryTerm, 'id'>): GlossaryTerm {
      const id = nextId(db, 't');
      run('INSERT INTO glossary (id, stages, name, explanation) VALUES (?, ?, ?, ?)', id, JSON.stringify(term.stages), term.name, term.explanation);
      return { id, ...term };
    },
    updateTerm(term: GlossaryTerm) {
      run('UPDATE glossary SET stages = ?, name = ?, explanation = ? WHERE id = ?', JSON.stringify(term.stages), term.name, term.explanation, term.id);
    },
    /** Deletes a term and any feature's title for it. */
    removeTerm(id: TermId) {
      for (const key of all<{ key: string }>('SELECT key FROM feature').map((row) => row.key)) {
        const titles = this.titles(key);
        if (id in titles.stageTitles || id in titles.partTitles) {
          delete titles.stageTitles[id];
          delete titles.partTitles[id];
          run('UPDATE feature SET stage_titles = ?, part_titles = ? WHERE key = ?', JSON.stringify(titles.stageTitles), JSON.stringify(titles.partTitles), key);
        }
      }
      run('DELETE FROM glossary WHERE id = ?', id);
    },

    titles(key: FeatureKey): Titles {
      const row = one<{ stage_titles: string; part_titles: string }>('SELECT stage_titles, part_titles FROM feature WHERE key = ?', key);
      return { stageTitles: row ? JSON.parse(row.stage_titles) : {}, partTitles: row ? JSON.parse(row.part_titles) : {} };
    },
    /** Sets a feature's label for a stage or part. An empty title removes it. */
    setTitle(key: FeatureKey, kind: 'stage' | 'part', term: TermId, title: string) {
      ensureFeature(db, key);
      const titles = this.titles(key);
      const map = kind === 'stage' ? titles.stageTitles : titles.partTitles;
      if (title) map[term] = title;
      else delete map[term];
      const column = kind === 'stage' ? 'stage_titles' : 'part_titles';
      run(`UPDATE feature SET ${column} = ? WHERE key = ?`, JSON.stringify(map), key);
    },

    /** Annotations, sorted by feature and node, for one feature or all of them. */
    annotations(key?: FeatureKey): AnnotationRow[] {
      return (key === undefined
        ? all<AnnotationRecord>('SELECT * FROM annotation ORDER BY feature_key, node_id')
        : all<AnnotationRecord>('SELECT * FROM annotation WHERE feature_key = ? ORDER BY node_id', key)
      ).map(toAnnotation);
    },
    putAnnotation(row: AnnotationRow) {
      ensureFeature(db, row.feature);
      run(
        `INSERT INTO annotation (feature_key, node_id, stage_id, part_id, is_key, note, status, fingerprint) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(feature_key, node_id) DO UPDATE SET stage_id = excluded.stage_id, part_id = excluded.part_id, is_key = excluded.is_key,
           note = excluded.note, status = excluded.status, fingerprint = excluded.fingerprint`,
        row.feature, row.node, row.stage, row.part, row.key ? 1 : 0, row.note, row.status, row.fingerprint,
      );
    },
    removeAnnotation(key: FeatureKey, node: string) {
      run('DELETE FROM annotation WHERE feature_key = ? AND node_id = ?', key, node);
    },

    selections(key?: FeatureKey): SelectionRow[] {
      return (key === undefined
        ? all<SelectionRecord>('SELECT * FROM selection ORDER BY rowid')
        : all<SelectionRecord>('SELECT * FROM selection WHERE feature_key = ? ORDER BY rowid', key)
      ).map(toSelection);
    },
    selection(id: string): SelectionRow | undefined {
      const row = one<SelectionRecord>('SELECT * FROM selection WHERE id = ?', id);
      return row && toSelection(row);
    },
    addSelection(key: FeatureKey, selection: Omit<Selection, 'id' | 'status'>): SelectionRow {
      ensureFeature(db, key);
      const id = nextId(db, 's');
      run('INSERT INTO selection (id, feature_key, name, text, nodes, edges) VALUES (?, ?, ?, ?, ?, ?)', id, key, selection.name, selection.text, JSON.stringify(selection.nodes), JSON.stringify(selection.edges));
      return this.selection(id)!;
    },
    putSelection(row: SelectionRow) {
      run('UPDATE selection SET name = ?, text = ?, nodes = ?, edges = ?, status = ? WHERE id = ?', row.name, row.text, JSON.stringify(row.nodes), JSON.stringify(row.edges), row.status, row.id);
    },
    removeSelection(id: string) {
      run('DELETE FROM selection WHERE id = ?', id);
    },

    proposals(key?: FeatureKey): Proposal[] {
      return (key === undefined
        ? all<ProposalRecord>('SELECT * FROM proposal ORDER BY rowid')
        : all<ProposalRecord>('SELECT * FROM proposal WHERE feature_key = ? ORDER BY rowid', key)
      ).map(toProposal);
    },
    proposal(id: string): Proposal | undefined {
      const row = one<ProposalRecord>('SELECT * FROM proposal WHERE id = ?', id);
      return row && toProposal(row);
    },
    addProposal(key: FeatureKey, nodes: ProposedNode[], edges: ProposedEdge[]): Proposal {
      ensureFeature(db, key);
      const id = nextId(db, 'p');
      run('INSERT INTO proposal (id, feature_key, nodes, edges) VALUES (?, ?, ?, ?)', id, key, JSON.stringify(nodes), JSON.stringify(edges));
      return this.proposal(id)!;
    },
    putProposal(proposal: Proposal) {
      run('UPDATE proposal SET status = ?, nodes = ?, edges = ? WHERE id = ?', proposal.status, JSON.stringify(proposal.nodes), JSON.stringify(proposal.edges), proposal.id);
    },
  };
}
