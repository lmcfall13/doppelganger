import type { Graph, GraphNode, RouteEntry } from './schema';

// One node, or one edge source, per line, with keys sorted by code point, so
// the same graph always gives the same bytes and git diffs read line by line.
export function toJson(graph: Graph, routes?: RouteEntry[]): string {
  const out = [
    '{',
    `  "root": ${JSON.stringify(graph.root)},`,
    `  "packages": ${JSON.stringify(graph.packages)},`,
    ...section('nodes', graph.nodes, (node) => JSON.stringify(ordered(node))),
    ',',
    ...section('calls', graph.calls, (targets) => JSON.stringify(targets)),
    ',',
    ...section('next', graph.next, (targets) => JSON.stringify(targets)),
    ',',
    ...section('unresolved', graph.unresolved, (items) => JSON.stringify(items)),
    ...(routes ? [',', `  "routes": [${routes.map((route) => `\n    ${JSON.stringify(route)}`).join(',')}${routes.length ? '\n  ' : ''}]`] : []),
    '}',
  ];
  // Section closers and their commas share a line.
  return out.join('\n').replace(/\n,/g, ',') + '\n';
}

function section<T>(name: string, record: Record<string, T>, render: (value: T) => string): string[] {
  const keys = Object.keys(record).sort();
  if (keys.length === 0) return [`  ${JSON.stringify(name)}: {}`];
  return [
    `  ${JSON.stringify(name)}: {`,
    keys.map((key) => `    ${JSON.stringify(key)}: ${render(record[key])}`).join(',\n'),
    '  }',
  ];
}

function ordered(node: GraphNode): GraphNode {
  const { package: pkg, file, lines, owner, role, phase } = node;
  return { package: pkg, file, lines, owner, role, phase };
}
