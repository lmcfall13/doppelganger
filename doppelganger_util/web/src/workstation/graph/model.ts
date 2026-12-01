import type { Graph, GraphNode } from '@doppelganger/extractor/schema';
import { nodeLabel } from '../labels';
import { folderOf } from '../../collapse';
import type { Positions } from '../layout';
import type { EdgeKind } from '../../collapse';

export const edgeId = (kind: EdgeKind, source: string, target: string) => `${kind}:${source}>${target}`;

export const NODE_W = 202;
export const NODE_H = 52;

export interface CanvasNode {
  id: string;
  node: GraphNode;
  label: string;
  folder: string;
}

export interface CanvasEdge {
  id: string;
  kind: EdgeKind;
  source: string;
  target: string;
}

export interface Frame {
  id: string;
  label: string;
  kind: 'folder' | 'package' | 'stage' | 'database';
  outer: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What each function does to the database, as GET /api/tables/functions gives it. */
export type TableUseByFunction = Record<string, { changes: string[]; reads: string[] }>;

/** Table names match in any case, as they do in SQL. */
export const tableId = (name: string) => `table:${name.toLowerCase()}`;

/** A database table drawn beside the functions that use it. */
export interface TableNode {
  id: string;
  name: string;
  /** In the whole server, not only what is drawn: how many functions change it, and how many only read it. */
  changedBy: number;
  readBy: number;
}

/** A line from a function to a table it changes, or one it only reads. */
export interface TableEdge {
  id: string;
  source: string;
  target: string;
  kind: 'changes' | 'reads';
}

/** The tables the drawn functions use, and a line from each function to each of its tables. */
export function tableLayer(shown: readonly string[], use: TableUseByFunction): { tables: TableNode[]; edges: TableEdge[] } {
  const tables = new Map<string, TableNode>();
  const edges: TableEdge[] = [];
  for (const source of shown) {
    const mine = use[source];
    if (!mine) continue;
    for (const kind of ['changes', 'reads'] as const) {
      for (const name of mine[kind]) {
        const id = tableId(name);
        if (!tables.has(id)) tables.set(id, { id, name, changedBy: 0, readBy: 0 });
        edges.push({ id: `${kind}:${source}>${id}`, source, target: id, kind });
      }
    }
  }
  for (const mine of Object.values(use)) {
    for (const name of mine.changes) {
      const table = tables.get(tableId(name));
      if (table) table.changedBy += 1;
    }
    for (const name of mine.reads) {
      const table = tables.get(tableId(name));
      if (table) table.readBy += 1;
    }
  }
  return { tables: [...tables.values()].sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)), edges };
}

/** Every function that uses one table, whatever it does to it. */
export function tableFunctions(table: string, use: TableUseByFunction): string[] {
  return Object.entries(use)
    .filter(([, mine]) => [...mine.changes, ...mine.reads].some((name) => tableId(name) === table))
    .map(([id]) => id)
    .sort();
}

/** The Workstation shows the code a request runs through; setup and unreached code stay out. */
export function canvasNodes(graph: Graph): CanvasNode[] {
  return Object.entries(graph.nodes)
    .filter(([, n]) => n.phase === 'request')
    .map(([id, node]) => ({ id, node, label: nodeLabel(id, node), folder: folderOf(node) }));
}

export function canvasEdges(graph: Graph, shown: Set<string>): CanvasEdge[] {
  const out: CanvasEdge[] = [];
  for (const kind of ['calls', 'next'] as const) {
    for (const [source, targets] of Object.entries(graph[kind])) {
      if (!shown.has(source)) continue;
      for (const target of targets) {
        if (shown.has(target)) out.push({ id: edgeId(kind, source, target), kind, source, target });
      }
    }
  }
  return out;
}

/** A frame around each folder's nodes, and one around each package. */
export function framesFor(nodes: CanvasNode[], positions: Positions): Frame[] {
  const box = (ns: CanvasNode[]) => {
    const ps = ns.map(n => positions.get(n.id)).filter(p => !!p);
    return {
      x0: Math.min(...ps.map(p => p.x)),
      y0: Math.min(...ps.map(p => p.y)),
      x1: Math.max(...ps.map(p => p.x + NODE_W)),
      y1: Math.max(...ps.map(p => p.y + NODE_H)),
    };
  };
  const out: Frame[] = [];
  const packages = [...new Set(nodes.map(n => n.node.package))];
  for (const pkg of packages) {
    const inPkg = nodes.filter(n => n.node.package === pkg && positions.has(n.id));
    if (!inPkg.length) continue;
    const folders: Frame[] = [...new Set(inPkg.map(n => n.folder))].map(folder => {
      const b = box(inPkg.filter(n => n.folder === folder));
      return {
        id: `frame:${pkg}/${folder}`,
        label: folder,
        kind: 'folder',
        outer: false,
        x: b.x0 - 18,
        y: b.y0 - 40,
        w: b.x1 - b.x0 + 36,
        h: b.y1 - b.y0 + 58,
      };
    });
    const x0 = Math.min(...folders.map(f => f.x));
    const y0 = Math.min(...folders.map(f => f.y));
    const x1 = Math.max(...folders.map(f => f.x + f.w));
    const y1 = Math.max(...folders.map(f => f.y + f.h));
    out.push({ id: `frame:${pkg}`, label: pkg, kind: 'package', outer: true, x: x0 - 26, y: y0 - 46, w: x1 - x0 + 52, h: y1 - y0 + 72 });
    out.push(...folders);
  }
  return out;
}

/**
 * What the canvas shows: nothing until a feature is open, then only that feature's
 * subgraph, or every node (with the subgraph highlighted) when Show all is on.
 */
export function visibleGraph(
  nodes: CanvasNode[],
  edges: CanvasEdge[],
  feature: ReadonlySet<string> | undefined,
  showAll: boolean,
): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  if (!feature) return { nodes: [], edges: [] };
  if (showAll) return { nodes, edges };
  return {
    nodes: nodes.filter((node) => feature.has(node.id)),
    edges: edges.filter((edge) => feature.has(edge.source) && feature.has(edge.target)),
  };
}
