import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));

export const graphFile = path.join(repoRoot, 'doppelganger_util', 'graph.json');

// The app the graph is built from. Backend first, so only the server package
// (vault/Decisions/0010 Backend first, frontend and decode deferred.md).
export const target = { root: 'examples/todo-app', packages: ['server'] };
