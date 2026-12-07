import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PROJECT_LAYOUT, projectPaths, projectsDir, repoRoot } from './config';
import { extractWithFingerprints } from './extract';
import { toJson } from './serialize';

// Writes each project's graph, projects/<slug>/.doppelganger/graph.json, from its server.
// `npm run dg:graph` does every project; `npm run dg:graph -- todo-app` does the ones named.

const named = process.argv.slice(2);
const slugs = named.length
  ? named
  : readdirSync(projectsDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && existsSync(path.join(projectsDir, entry.name, PROJECT_LAYOUT.packages[0], 'tsconfig.json')))
      .map((entry) => entry.name)
      .sort();

const count = (edges: Record<string, string[]>) => Object.values(edges).reduce((n, t) => n + t.length, 0);
for (const slug of slugs) {
  const { root, graphFile } = projectPaths(slug);
  if (!existsSync(path.join(repoRoot, root))) throw new Error(`There is no project at ${root}`);
  const { graph, routes } = extractWithFingerprints({ repoRoot, root, packages: PROJECT_LAYOUT.packages });
  mkdirSync(path.dirname(graphFile), { recursive: true });
  writeFileSync(graphFile, toJson(graph, routes));
  console.log(
    `wrote ${path.relative(repoRoot, graphFile)}: ${Object.keys(graph.nodes).length} nodes, ` +
      `${count(graph.calls)} calls, ${count(graph.next)} next, ` +
      `${Object.values(graph.unresolved).flat().length} unresolved`,
  );
}
