import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import type { Need, RunOutput, StartStep } from '../contracts';
import type { StockAdapter } from '../runner';
import { where } from './where';

// How a project laid out like the to-do app starts: its server with `tsx watch src/index.ts`
// and its phone app with Expo, the ports left for Doppelgänger to fill in. The same two commands
// the app runner has always used, now written down as an adapter's output.

/** The Expo CLI the project uses: the nearest node_modules above its folder, as Node would find it. */
function expoCli(dir: string, fallback: string): string {
  for (let at = dir; ; at = path.dirname(at)) {
    const cli = path.join(at, 'node_modules', 'expo', 'bin', 'cli');
    if (existsSync(cli)) return cli;
    if (path.dirname(at) === at) return path.join(fallback, 'expo', 'bin', 'cli');
  }
}

/** What Doppelgänger itself sets, so the project doesn't need it from the person. */
const PROVIDED = new Set(['PORT', 'EXPO_PUBLIC_API_URL', 'BROWSER']);

function sourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const file = path.join(dir, name);
    if (name === 'node_modules' || /^(__tests__|tests?)$/.test(name)) return [];
    if (statSync(file).isDirectory()) return sourceFiles(file);
    return /\.(ts|tsx)$/.test(name) && !/\.(test|spec)\./.test(name) ? [file] : [];
  });
}

/** Environment variables the code reads by name, and whether each has a fallback right there. */
function envReads(projectDir: string, dirs: string[]): { needs: Need[]; problems: string[] } {
  const found = new Map<string, Need>();
  const problems: string[] = [];
  for (const dir of dirs) {
    for (const file of sourceFiles(path.join(projectDir, dir))) {
      const text = readFileSync(file, 'utf8');
      const rel = path.relative(projectDir, file).split(path.sep).join('/');
      for (const match of text.matchAll(/process\.env(?:\.([A-Za-z_][A-Za-z0-9_]*)|\[\s*['"]([A-Za-z0-9_]+)['"]\s*\])(\s*(?:\?\?|\|\|))?/g)) {
        const name = match[1] ?? match[2];
        if (PROVIDED.has(name)) continue;
        const have = found.get(name);
        const fallback = match[3] !== undefined;
        // One read without a fallback makes it required, so that read is where to point.
        if (!have || (have.fallback && !fallback)) found.set(name, { name, why: `read in ${rel}`, where: rel, fallback });
      }
      if (/process\.env\[(?!\s*['"])/.test(text)) problems.push(`${rel} reads the environment by a computed name, so its variables can't all be listed`);
    }
  }
  return { needs: [...found.values()].sort((a, b) => a.name.localeCompare(b.name)), problems };
}

export const run: StockAdapter = (context): RunOutput => {
  const { projectDir } = context;
  const { repoRoot, layout } = where(context);
  const modules = path.join(repoRoot, 'node_modules');
  const start: StartStep[] = [];
  const problems = ["It has no install steps of its own: its packages come from the repo's root install (npm workspaces)"];

  const server = layout.packages[0];
  if (existsSync(path.join(projectDir, server, 'src', 'index.ts'))) {
    const tsx = path.join(modules, 'tsx', 'dist', 'cli.mjs');
    if (!existsSync(tsx)) problems.push(`tsx is not installed at ${tsx}, so the server can't be started`);
    start.push({ name: 'server', cwd: server, argv: [process.execPath, tsx, 'watch', 'src/index.ts'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } });
  }
  const client = layout.client;
  if (existsSync(path.join(projectDir, client, 'package.json'))) {
    start.push({
      name: 'mobile',
      cwd: client,
      // The phone app reaches the server through EXPO_PUBLIC_API_URL.
      argv: [process.execPath, expoCli(path.join(projectDir, client), modules), 'start', '--port', '{clientPort}', '--offline'],
      env: { BROWSER: 'none', ...(start.length ? { EXPO_PUBLIC_API_URL: 'http://localhost:{serverPort}' } : {}) },
      ready: { port: '{clientPort}' },
    });
  }

  const read = envReads(projectDir, [server, client]);
  return { install: [], start, web: start.some((step) => step.name === 'mobile') ? { url: 'http://localhost:{clientPort}' } : null, needs: read.needs, problems: [...problems, ...read.problems] };
};
