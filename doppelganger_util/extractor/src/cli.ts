import { writeFileSync } from 'node:fs';
import path from 'node:path';
import { graphFile, repoRoot, target } from './config';
import { extract } from './extract';
import { toJson } from './serialize';

// Writes doppelganger_util/graph.json for the toy app's server.
const graph = extract({ repoRoot, ...target });
writeFileSync(graphFile, toJson(graph));

const count = (edges: Record<string, string[]>) => Object.values(edges).reduce((n, t) => n + t.length, 0);
console.log(
  `wrote ${path.relative(repoRoot, graphFile)}: ${Object.keys(graph.nodes).length} nodes, ` +
    `${count(graph.calls)} calls, ${count(graph.next)} next, ` +
    `${Object.values(graph.unresolved).flat().length} unresolved`,
);
