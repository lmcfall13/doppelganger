import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const repoRoot = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));

// A local, uncommitted target overrides the toy server: doppelganger_util/target.local.json,
// for example { "root": "chart.js", "packages": ["."], "api": ["src/index.ts"] }. For a
// JavaScript library add "js": true, as for { "root": "grommet", "packages": ["."],
// "api": ["src/js/index.js"], "js": true }
// (vault/Decisions/0015 Library entries are what its API files export.md). Its graph goes to
// graph.local.json, so the committed graph.json stays the toy server's. Both files are gitignored.
const localFile = path.join(repoRoot, 'doppelganger_util', 'target.local.json');
const local: Target | undefined = existsSync(localFile) ? JSON.parse(readFileSync(localFile, 'utf8')) : undefined;

interface Target {
  root: string;
  packages: string[];
  api?: string[];
  js?: boolean;
}

export const graphFile = path.join(repoRoot, 'doppelganger_util', local ? 'graph.local.json' : 'graph.json');

// The app the graph is built from. Backend first, so only the server package
// (vault/Decisions/0010 Backend first, frontend and decode deferred.md).
export const target: Target = local ?? { root: 'examples/todo-app', packages: ['server'] };
