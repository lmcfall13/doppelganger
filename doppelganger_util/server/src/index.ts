import path from 'node:path';
import { ports, projectsDir, repoRoot, storeFile, templatesDir } from '@doppelganger/extractor';
import { createChatService } from './agent/chat';
import { createApi } from './api';
import { chatRoutes } from './api/chat';
import { pageRoutes } from './api/page';
import { adapterRoutes } from './api/adapters';
import { adaptationRoutes } from './api/adaptation';
import { createImportGuard } from './adaptation';
import { readImportRecord } from './importProject';
import { projectRoutes } from './api/projects';
import { screenRoutes } from './api/screens';
import { createAppProxy } from './appProxy';
import { createAppRunner } from './appRunner';
import { createHttpServer } from './http';
import { createPageChannel } from './pageChannel';
import { createProjects } from './projects';
import { openDatabase } from './store/db';
import { createSwitchable, openWorkspace } from './workspace';

const port = Number(process.env.PORT ?? 4000);
const webDir = path.join(repoRoot, 'doppelganger_util', 'web', 'dist');

// Doppelgänger's one database, for every project. DG_STORE points at another, such as a
// scratch one for a test run.
const db = openDatabase(process.env.DG_STORE ? path.resolve(process.env.DG_STORE) : storeFile);

// Every project is a folder in projects/, and one is open at a time.
const projects = createProjects({ repoRoot, projectsDir, templateDir: path.join(templatesDir, 'project'), db });

// One-off messages and commands to the open Workstation pages.
const channel = createPageChannel();

// The agent panel: Claude Code in the open project's folder, with the skill and both MCP servers.
const chatFor = (projectRoot: string) =>
  createChatService({
    appRoot: projectRoot,
    // An imported project: the agent also has the adapt skill, and may change only adapters and tests.
    ...(readImportRecord(projectRoot) ? { skills: ['doppelganger:doppelganger', 'doppelganger:adapt'], mayEdit: createImportGuard(projectRoot) } : {}),
    pluginDir: path.join(repoRoot, 'doppelganger_util', 'server', 'agent-plugin'),
    mcpEntry: path.join(repoRoot, 'doppelganger_util', 'mcp', 'src', 'index.ts'),
    buildMcpEntry: path.join(repoRoot, 'doppelganger_util', 'mcp-build', 'src', 'index.ts'),
    apiUrl: `http://127.0.0.1:${port}`,
    emit: (event) => channel.send('chat', event),
  });

// The project read first: DG_PROJECT=<folder>, else the one opened last, else the to-do app.
const all = projects.list();
const lastOpened = [...all].filter((project) => project.opened).sort((a, b) => (b.opened ?? '').localeCompare(a.opened ?? ''))[0];
const first = projects.get(process.env.DG_PROJECT ?? lastOpened?.slug ?? 'todo-app');
console.log(`reading ${first.name}'s graph and interactions...`);
const open = createSwitchable(await openWorkspace(first, repoRoot, chatFor, db));
open.graph.subscribe(() => console.log(`${open.project().name}'s graph changed`));

const runner = createAppRunner({
  repoRoot,
  ports,
  async onStart(project) {
    if (project.slug === open.project().slug) return;
    open.switchTo(await openWorkspace(project, repoRoot, chatFor, db));
  },
});

const api = createApi({
  features: open.features,
  knowledge: open.knowledge,
  tests: open.tests,
  database: open.database,
  routes: [
    pageRoutes({ channel, features: open.features, graph: open.currentGraph, repoRoot }),
    chatRoutes(open.chat),
    projectRoutes({ projects, runner, open }),
    adapterRoutes(open.adapters),
    adaptationRoutes({ projects, projectsDir, projectDir: () => path.join(repoRoot, open.project().root), runAdapter: () => open.adapters.run('run', []), runTests: () => open.adapters.run('test-results', ['--all']), facts: () => open.adapters.facts(), onFinished: () => runner.restart(open.project()), onKeysChanged: () => runner.restart(open.project()) }),
    screenRoutes({ screens: open.screens, projectDir: () => path.join(repoRoot, open.project().root), projectName: () => open.project().name, repoRoot }),
  ],
  pagePorts: [4001],
});

// The open project's phone app is served from this port too, under /app/, so the page can look inside it.
const app = createAppProxy({ port: ports.client });

// Local only: the page and the graph are for this machine.
createHttpServer(open.graph, webDir, {
  handle: api,
  streams: [
    { event: 'features', current: () => open.features.current(), subscribe: (listener) => open.features.subscribe(listener) },
    { event: 'explanations', current: () => open.knowledge.current(), subscribe: (listener) => open.knowledge.subscribe(listener) },
    { event: 'screens', current: () => open.screens.current(), subscribe: (listener) => open.screens.subscribe(listener) },
    { event: 'tests', current: () => open.tests.current(), subscribe: (listener) => open.tests.subscribe(listener) },
  ],
  messages: channel,
  fallback: app.handle,
  upgrade: app.upgrade,
}).listen(port, '127.0.0.1', () => {
  console.log(`Doppelganger on http://localhost:${port}, with the open project at http://localhost:${port}/app/`);
});

if (process.env.DG_NO_APP) {
  console.log('DG_NO_APP is set, so the open project was not started');
} else {
  await runner.open(first, true);
  projects.opened(first.slug);
}
