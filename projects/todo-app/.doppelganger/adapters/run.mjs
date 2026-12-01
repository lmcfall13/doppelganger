// Run adapter: how to install and start the server (tsx) and the phone app (Expo, for the web).
// The packages are found where Node would find them: in the project's own node_modules, or in one above it.
import { existsSync } from 'node:fs';
import path from 'node:path';

const projectDir = process.env.DG_PROJECT_DIR ?? process.cwd();

function findUp(from, ...parts) {
  for (let at = from; ; at = path.dirname(at)) {
    const file = path.join(at, 'node_modules', ...parts);
    if (existsSync(file)) return file;
    if (path.dirname(at) === at) return null;
  }
}

const tsx = findUp(path.join(projectDir, 'server'), 'tsx', 'dist', 'cli.mjs');
const expo = findUp(path.join(projectDir, 'mobile'), 'expo', 'bin', 'cli');
const problems = [];
if (!tsx) problems.push('tsx is not installed yet, so the server cannot be started: run the install step first');
if (!expo) problems.push('expo is not installed yet, so the phone app cannot be started: run the install step first');

process.stdout.write(
  JSON.stringify({
    contract: 'run@1',
    // One install, here: the project's package.json lists server/, mobile/ and shared/ as its workspaces, and nothing is shared with any other project.
    install: [{ cwd: '.', argv: ['npm', 'install'] }],
    start: [
      { name: 'server', cwd: 'server', argv: [process.execPath, tsx ?? 'tsx', 'watch', 'src/index.ts'], env: { PORT: '{serverPort}' }, ready: { port: '{serverPort}' } },
      // The phone app reaches the server through EXPO_PUBLIC_API_URL.
      { name: 'mobile', cwd: 'mobile', argv: [process.execPath, expo ?? 'expo', 'start', '--port', '{clientPort}', '--offline'], env: { BROWSER: 'none', EXPO_PUBLIC_API_URL: 'http://localhost:{serverPort}' }, ready: { port: '{clientPort}' } },
    ],
    web: { url: 'http://localhost:{clientPort}' },
    needs: [
      { name: 'DB_FILE', why: 'Where the server keeps its SQLite database; defaults to a file in server/', where: 'server/src/index.ts', fallback: true },
    ],
    ...(problems.length ? { problems } : {}),
  }),
);
