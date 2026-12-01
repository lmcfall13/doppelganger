import path from 'node:path';
import { ports, projectsDir, repoRoot, storeFile, templatesDir } from '@doppelganger/extractor';
import { createChatService } from './agent/chat';
import { agentSetups, AGENT_ROLES, type AgentRole } from './agent/roles';
import { createApi } from './api';
import { chatRoutes } from './api/chat';
import { pageRoutes } from './api/page';
import { adapterRoutes } from './api/adapters';
import { adaptationRoutes } from './api/adaptation';
import { createImportGuard } from './adaptation';
import { importRunning } from './adaptationFinish';
import { readImportRecord } from './importProject';
import { keysDir } from './projectEnv';
import { projectRoutes } from './api/projects';
import { annotationRoutes } from './api/annotations';
import { briefRoutes } from './api/briefs';
import { dataRoutes } from './api/data';
import { screenRoutes } from './api/screens';
import { createAppProxy } from './appProxy';
import { createAppRunner } from './appRunner';
import { createHttpServer } from './http';
import { createPageChannel } from './pageChannel';
import { createProjects } from './projects';
import { openDatabase } from './store/db';
import { createSwitchable, openWorkspace, type ChatsFor } from './workspace';

const port = Number(process.env.PORT ?? 4000);
const webDir = path.join(repoRoot, 'doppelganger_util', 'web', 'dist');

// Doppelgänger's one database, for every project. DG_STORE points at another, such as a
// scratch one for a test run.
const db = openDatabase(process.env.DG_STORE ? path.resolve(process.env.DG_STORE) : storeFile);

// Every project is a folder in projects/, and one is open at a time.
const projects = createProjects({ repoRoot, projectsDir, templateDir: path.join(templatesDir, 'project'), db });

// One-off messages and commands to the open Workstation pages.
const channel = createPageChannel();

// The three agents (vault/Decisions/0040): Claude Code in the open project's folder, each with its
// own skills and permissions (agent/roles.ts) and both MCP servers. Each streams to its own panel.
const serverDir = path.join(repoRoot, 'doppelganger_util', 'server');
const setups = agentSetups(serverDir);
const CHAT_EVENT: Record<AgentRole, string> = { design: 'design-chat', build: 'chat', test: 'test-chat' };
const chatsFor: ChatsFor = (projectRoot, records) => {
  // While a project is being imported, every agent may change only adapters and tests. Once the
  // import is finished the limits lift, and the project is worked on like any other.
  const importGuard = createImportGuard(projectRoot);
  const mayEdit = (file: string) => (importRunning(projectRoot) ? importGuard(file) : null);
  return Object.fromEntries(
    AGENT_ROLES.map((role) => [
      role,
      createChatService({
        appRoot: projectRoot,
        pluginDir: path.join(serverDir, 'agent-plugin'),
        setup: setups[role],
        mayEdit,
        // The agents' file tools stay out of the folder the person's keys are kept in.
        keptFrom: [keysDir()],
        // An imported project's adapters were written for it, so the Build agent keeps the skill for writing and fixing them.
        ...(role === 'build' && readImportRecord(projectRoot) ? { skills: [...setups.build.skills, 'doppelganger:adapt'] } : {}),
        owns: (session) => records.owns(role, session),
        onSession: (session) => records.remember(role, session),
        onEdit: (file) => records.edited(role, file),
        mcpEntry: path.join(repoRoot, 'doppelganger_util', 'mcp', 'src', 'index.ts'),
        buildMcpEntry: path.join(repoRoot, 'doppelganger_util', 'mcp-build', 'src', 'index.ts'),
        apiUrl: `http://127.0.0.1:${port}`,
        emit: (event) => channel.send(CHAT_EVENT[role], event),
      }),
    ]),
  ) as ReturnType<ChatsFor>;
};

// The project read first: DG_PROJECT=<folder>, else the one opened last, else the to-do app.
const all = projects.list();
const lastOpened = [...all].filter((project) => project.opened).sort((a, b) => (b.opened ?? '').localeCompare(a.opened ?? ''))[0];
const first = projects.get(process.env.DG_PROJECT ?? lastOpened?.slug ?? 'todo-app');
console.log(`reading ${first.name}'s graph and interactions...`);
const open = createSwitchable(await openWorkspace(first, repoRoot, chatsFor, db));
open.graph.subscribe(() => console.log(`${open.project().name}'s graph changed`));

const runner = createAppRunner({
  repoRoot,
  ports,
  async onStart(project) {
    if (project.slug === open.project().slug) return;
    open.switchTo(await openWorkspace(project, repoRoot, chatsFor, db));
  },
});

const api = createApi({
  features: open.features,
  knowledge: open.knowledge,
  tests: open.tests,
  database: open.database,
  routes: [
    pageRoutes({ channel, features: open.features, graph: open.currentGraph, tableUse: open.tableUse, repoRoot }),
    chatRoutes(open.chats.build),
    chatRoutes(open.chats.design, '/api/design-chat'),
    chatRoutes(open.chats.test, '/api/test-chat'),
    projectRoutes({ projects, runner, open }),
    adapterRoutes(open.adapters),
    adaptationRoutes({ projects, projectsDir, projectDir: () => path.join(repoRoot, open.project().root), runAdapter: () => open.adapters.run('run', []), runTests: () => open.adapters.run('test-results', ['--all']), facts: () => open.adapters.facts(), onFinished: () => runner.restart(open.project()), onKeysChanged: () => runner.restart(open.project()) }),
    screenRoutes({ screens: open.screens, projectDir: () => path.join(repoRoot, open.project().root), projectName: () => open.project().name, repoRoot }),
    dataRoutes({ screens: open.screens }),
    annotationRoutes({ screens: open.screens, projectName: () => open.project().name }),
    briefRoutes({ screens: open.screens, projectName: () => open.project().name }),
  ],
  pagePorts: [4001],
});

// The open project's phone app is served from this port too, under /app/, so the page can look inside it.
const app = createAppProxy({ port: ports.client, storage: () => runner.pageStorage() });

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
