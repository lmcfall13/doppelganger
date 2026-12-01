import type { GraphNode } from '@doppelganger/extractor/schema';

/** What a person calls a process: its route for a handler, otherwise its name without the owner. */
export function processLabel(id: string, node: GraphNode, route?: string): string {
  const name = id.slice(id.indexOf('#') + 1);
  if (route) return route;
  if (name === '‹module›') return node.file.slice(node.file.lastIndexOf('/') + 1);
  if (node.owner && name.startsWith(`${node.owner}.`)) return name.slice(node.owner.length + 1);
  return name;
}

/** The second line of a card: the role, plus the phase when it is not a request. */
export function processDetail(id: string, node: GraphNode): string {
  const what = id.endsWith('#‹module›') ? 'module code' : node.role;
  return node.phase === 'request' ? what : `${what}, ${node.phase}`;
}
