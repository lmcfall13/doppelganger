import type { Annotation, FeatureExplanation, GlossaryTerm, TermId } from '@doppelganger/extractor/schema';
import type { EdgeKind } from '../../collapse';
import type { CanvasEdge, CanvasNode } from './model';

// The three zooms of a feature's graph (vault/Decisions/0023). Code draws each
// function. Story draws one box per stage, and Parts one box per part inside its
// stage, from the annotations. Nothing is stored per zoom: the arrows between boxes
// are the graph's edges, merged.

export type Zoom = 'story' | 'parts' | 'code';

export const BOX_W = 248;
export const BOX_H = 82;

export interface ZoomBox {
  id: string;
  kind: 'stage' | 'part' | 'unexplained';
  /** The feature's own title, or the glossary name. */
  label: string;
  /** Under the label: the glossary name when a title is shown, or what the box sits in. */
  sub: string;
  /** The glossary explanation, on hover. */
  explanation: string;
  /** The functions it holds. */
  members: string[];
  /** How many of them are key in this feature. */
  keys: number;
  /** For a part: the stage box it sits in, used to frame parts by stage. */
  group?: string;
  /** For a part: that stage's title or name, shown on the frame. */
  groupLabel?: string;
}

export interface ZoomEdge {
  id: string;
  source: string;
  target: string;
  /** How many function edges it stands for. */
  count: number;
  kind: EdgeKind;
}

export interface ZoomView {
  boxes: ZoomBox[];
  edges: ZoomEdge[];
  /** Which box each function is in. */
  boxOf: Map<string, string>;
}

const UNEXPLAINED = 'unexplained';

/** The boxes and merged edges for Story or Parts. Stale annotations count as not explained. */
export function zoomView(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  explanation: FeatureExplanation | undefined,
  glossary: GlossaryTerm[],
  zoom: 'story' | 'parts',
): ZoomView {
  const terms = new Map<TermId, GlossaryTerm>(glossary.map((term) => [term.id, term]));
  const notes = new Map<string, Annotation>();
  for (const annotation of explanation?.annotations ?? []) if (annotation.status !== 'stale') notes.set(annotation.node, annotation);
  const stageTitles = explanation?.stageTitles ?? {};
  const partTitles = explanation?.partTitles ?? {};
  const nameOf = (id: TermId) => terms.get(id)?.name ?? id;

  const boxes = new Map<string, ZoomBox>();
  const boxOf = new Map<string, string>();

  for (const node of nodes) {
    const note = notes.get(node.id);
    let id: string;
    if (!note) {
      id = UNEXPLAINED;
      if (!boxes.has(id)) boxes.set(id, { id, kind: 'unexplained', label: 'Not explained yet', sub: '', explanation: 'Functions with no stage and part in this feature yet.', members: [], keys: 0 });
    } else if (zoom === 'story') {
      id = `stage:${note.stage}`;
      if (!boxes.has(id)) {
        const title = stageTitles[note.stage];
        boxes.set(id, { id, kind: 'stage', label: title || nameOf(note.stage), sub: title ? nameOf(note.stage) : 'Stage', explanation: terms.get(note.stage)?.explanation ?? '', members: [], keys: 0 });
      }
    } else {
      id = `part:${note.stage}/${note.part}`;
      if (!boxes.has(id)) {
        const title = partTitles[note.part];
        const stage = stageTitles[note.stage] || nameOf(note.stage);
        boxes.set(id, {
          id,
          kind: 'part',
          label: title || nameOf(note.part),
          sub: title ? `${nameOf(note.part)} · ${stage}` : stage,
          explanation: terms.get(note.part)?.explanation ?? '',
          members: [],
          keys: 0,
          group: `stage:${note.stage}`,
          groupLabel: stage,
        });
      }
    }
    const box = boxes.get(id)!;
    box.members.push(node.id);
    if (note?.key) box.keys += 1;
    boxOf.set(node.id, id);
  }

  const merged = new Map<string, ZoomEdge>();
  for (const edge of edges) {
    const source = boxOf.get(edge.source);
    const target = boxOf.get(edge.target);
    if (!source || !target || source === target) continue;
    const id = `${source}>${target}`;
    const existing = merged.get(id);
    if (existing) {
      existing.count += 1;
      if (edge.kind === 'calls') existing.kind = 'calls';
    } else {
      merged.set(id, { id, source, target, count: 1, kind: edge.kind });
    }
  }

  return { boxes: [...boxes.values()], edges: [...merged.values()], boxOf };
}

/** Lights up a box when any function in it is lit, and an edge when any edge it stands for is. */
export function zoomHighlight(view: ZoomView, edges: CanvasEdge[], highlight: { nodes: Set<string>; edges: Set<string> }): { nodes: Set<string>; edges: Set<string> } {
  const nodes = new Set<string>();
  for (const id of highlight.nodes) {
    const box = view.boxOf.get(id);
    if (box) nodes.add(box);
  }
  const lit = new Set<string>();
  for (const edge of edges) {
    if (!highlight.edges.has(edge.id)) continue;
    const source = view.boxOf.get(edge.source);
    const target = view.boxOf.get(edge.target);
    if (source && target && source !== target) lit.add(`${source}>${target}`);
  }
  return { nodes, edges: lit };
}
