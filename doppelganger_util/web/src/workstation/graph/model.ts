import type { ClientEdgeKind, ClientNodeKind, ClientPath, Graph, GraphNode } from '@doppelganger/extractor/schema';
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
  /** Set for code in the app itself (a feature's client path), not a server process. */
  client?: ClientNodeKind;
}

export interface CanvasEdge {
  id: string;
  kind: EdgeKind;
  source: string;
  target: string;
  /** Set for an edge of a feature's client path. */
  client?: ClientEdgeKind;
}

/** The frame a feature's client path is drawn in, beside the server's package frames. */
export const CLIENT_PACKAGE = 'app';

const CLIENT_FOLDER: Partial<Record<ClientNodeKind, string>> = { navigate: 'opens screen', request: 'calls the server' };

/**
 * A feature's client path as canvas nodes and edges. Each request also gets an edge to
 * the server handler that serves its route, so the path runs on into the server graph.
 */
export function clientCanvas(path: ClientPath, graph: Graph): { nodes: CanvasNode[]; edges: CanvasEdge[] } {
  const nodes: CanvasNode[] = Object.entries(path.nodes).map(([id, client]) => {
    const slash = client.file.lastIndexOf('/');
    return {
      id: `client:${id}`,
      client: client.kind,
      label: client.kind === 'navigate' ? `→ ${client.label}` : client.label,
      folder: CLIENT_FOLDER[client.kind] ?? (slash < 0 ? '' : client.file.slice(0, slash)),
      node: { package: CLIENT_PACKAGE, file: client.file, lines: client.lines, owner: null, role: 'plain', phase: 'request' },
    };
  });
  const edges: CanvasEdge[] = path.edges.map(edge => ({
    id: `client:${edge.kind}:${edge.from}>${edge.to}`,
    kind: 'calls',
    client: edge.kind,
    source: `client:${edge.from}`,
    target: `client:${edge.to}`,
  }));
  for (const [id, client] of Object.entries(path.nodes)) {
    if (client.kind !== 'request' || !client.route) continue;
    const handler = Object.keys(graph.nodes).find(node => graph.nodes[node].entry === client.route);
    if (handler) edges.push({ id: `client:serves:${id}>${handler}`, kind: 'calls', client: 'requests', source: `client:${id}`, target: handler });
  }
  return { nodes, edges };
}

export interface Frame {
  id: string;
  label: string;
  kind: 'folder' | 'package' | 'stage';
  outer: boolean;
  x: number;
  y: number;
  w: number;
  h: number;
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
