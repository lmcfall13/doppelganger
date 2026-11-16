import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));

export const graphFile = path.join(repoRoot, 'doppelganger_util', 'graph.json');

export const featuresFile = path.join(repoRoot, 'doppelganger_util', 'features.json');

// The app the graph is built from. Backend first, so only the server package
// (vault/Decisions/0010 Backend first, frontend and decode deferred.md).
export const target = { root: 'examples/todo-app', packages: ['server'] };

// The app Doppelganger runs and reads. Everything it owns stays in that app:
// its code, its tests and its database.
export const miniApp = {
  root: 'examples/todo-app',
  client: 'mobile',
  testPackages: ['server', 'shared'],
  serverPort: 3000,
  clientPort: 8081,
  /** Relative to root. */
  dbFile: 'server/todo.sqlite',
};

// Apps built inside Doppelganger, one folder each (apps/<slug>/), and the
// templates a new app and its screens start from.
export const appsRoot = 'apps';
export const templatesDir = path.join(repoRoot, 'doppelganger_util', 'templates');
