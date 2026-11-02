import type { Graph, GraphNode } from '@doppelganger/extractor/schema';
import { parseEntry } from '@doppelganger/extractor/queries';

/** What to call a node on screen: the route for handlers, otherwise the function name. */
export function nodeLabel(id: string, node: GraphNode | undefined): string {
  if (node?.entry) return node.entry;
  let name = id.slice(id.indexOf('#') + 1);
  if (node?.owner && name.startsWith(`${node.owner}.`)) name = name.slice(node.owner.length + 1);
  return name.replace(/›.*$/, '') || name;
}

export function fileRef(node: GraphNode): string {
  const [a, b] = node.lines;
  return b && b !== a ? `${node.file}:${a}–${b}` : `${node.file}:${a}`;
}

const METHOD_ORDER = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Handler nodes, grouped by path and then ordered GET, POST, PUT, PATCH, DELETE. */
export function entryNodes(graph: Graph): string[] {
  const key = (id: string) => {
    const { method, path } = parseEntry(graph.nodes[id].entry!);
    const base = path.replace(/\/:[^/]+/g, '');
    const rank = METHOD_ORDER.indexOf(method);
    return [base, rank < 0 ? METHOD_ORDER.length : rank, path] as const;
  };
  return Object.keys(graph.nodes)
    .filter(id => graph.nodes[id].entry)
    .sort((a, b) => {
      const [ab, am, ap] = key(a);
      const [bb, bm, bp] = key(b);
      return ab.localeCompare(bb) || am - bm || ap.localeCompare(bp);
    });
}
