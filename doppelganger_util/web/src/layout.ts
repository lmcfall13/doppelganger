import ELK, { type ElkExtendedEdge, type ElkNode, type ElkPoint } from 'elkjs/lib/elk.bundled.js';
import { ROOT, type View } from './collapse';

export interface Placed {
  /** Relative to the frame the unit sits in, as React Flow expects. */
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Layout {
  placed: Map<string, Placed>;
  /** Each edge's route around the boxes, in absolute coordinates. */
  routes: Map<string, ElkPoint[]>;
}

export const SIZES = {
  process: { width: 220, height: 58 },
  box: { width: 236, height: 92 },
};

const elk = new ELK();
const CANVAS = '‹canvas›';

// Layered left to right, so a request reads entry → middleware → handler →
// service → store. Children and edges go in sorted, so the same view always
// gets the same picture. Edges are routed by ELK too, so none crosses a box.
export async function layout(view: View): Promise<Layout> {
  const frames = new Set(view.frames);
  const boxes = new Set(view.boxes);
  const children = new Map<string, string[]>();
  for (const [unit, frame] of view.parentOf) children.set(frame, [...(children.get(frame) ?? []), unit]);

  // Spacing is read per frame, so every frame gets it, not only the root.
  const spacing = {
    'elk.padding': '[top=52,left=24,bottom=24,right=24]',
    'elk.spacing.nodeNode': '32',
    'elk.spacing.edgeNode': '20',
    'elk.spacing.edgeEdge': '14',
    'elk.layered.spacing.nodeNodeBetweenLayers': '88',
    'elk.layered.spacing.edgeNodeBetweenLayers': '28',
    'elk.layered.spacing.edgeEdgeBetweenLayers': '14',
  };
  const build = (id: string): ElkNode => {
    if (!frames.has(id)) return { id, ...(boxes.has(id) ? SIZES.box : SIZES.process) };
    return { id, layoutOptions: spacing, children: (children.get(id) ?? []).sort().map(build) };
  };

  // The app is a frame, or one box when the lever is at "app". Either sits on a bare canvas.
  const root: ElkNode = { id: CANVAS, children: [build(ROOT)] };
  root.layoutOptions = {
    ...spacing,
    'elk.padding': '[top=0,left=0,bottom=0,right=0]',
    'elk.algorithm': 'layered',
    'elk.direction': 'RIGHT',
    'elk.hierarchyHandling': 'INCLUDE_CHILDREN',
    'elk.edgeRouting': 'ORTHOGONAL',
    'elk.json.edgeCoords': 'ROOT',
    'elk.layered.considerModelOrder.strategy': 'NODES_AND_EDGES',
  };
  root.edges = view.edges.map((e) => ({ id: e.id, sources: [e.from], targets: [e.to] }));

  const result = await elk.layout(root);
  const placed = new Map<string, Placed>();
  const collect = (node: ElkNode) => {
    if (node.id !== CANVAS) {
      placed.set(node.id, { x: node.x ?? 0, y: node.y ?? 0, width: node.width ?? 0, height: node.height ?? 0 });
    }
    for (const child of node.children ?? []) collect(child);
  };
  collect(result);

  const routes = new Map<string, ElkPoint[]>();
  for (const edge of (result.edges ?? []) as ElkExtendedEdge[]) {
    const section = edge.sections?.[0];
    if (section) routes.set(edge.id, [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]);
  }
  return { placed, routes };
}
