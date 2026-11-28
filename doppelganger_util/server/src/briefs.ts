import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Fail } from './dataFlow';
import { nextId, type Database } from './store/db';

// Design briefs (vault/Decisions/0040): how the Design agent hands a design to the Build agent.
// The Design agent drafts one; the person hands it off with Ready to build. Then the Build agent
// builds what the design needs from the server, and the Test agent checks it.
//
// The contract is worked out from the code, the same way for every app: each fake route in
// mobile/src/api/fake.ts (a key like 'PATCH /todos/:id') that no server handler in the graph
// answers yet. The Design agent's notes say what each one takes and returns. Handing a brief off
// freezes its contract and the files the Design agent changed since the last brief went out.

export type BriefStatus = 'draft' | 'building' | 'needs_design' | 'testing' | 'done';
export const BRIEF_STATUSES: BriefStatus[] = ['draft', 'building', 'needs_design', 'testing', 'done'];

/** A route the design needs from the server, as the Design agent described it. */
export interface ContractRoute {
  /** As the fake is keyed: 'GET /todos'. */
  route: string;
  takes: string;
  returns: string;
  why: string;
}

export interface DesignBrief {
  id: string;
  title: string;
  summary: string;
  /** The screens it covers, by route name. */
  screens: string[];
  routes: ContractRoute[];
  /** Files the Design agent changed, relative to the project. Filled in when it is handed off. */
  files: string[];
  /** What the Design agent couldn't do on the frontend alone. */
  limits: string;
  status: BriefStatus;
  note: string;
  created: string;
  updated: string;
}

interface BriefRow {
  id: string;
  title: string;
  summary: string;
  screens: string;
  routes: string;
  files: string;
  limits: string;
  status: BriefStatus;
  note: string;
  created: string;
  updated: string;
}

export const FAKE_FILE = 'mobile/src/api/fake.ts';

/** The routes faked in an app's mobile/src/api/fake.ts, as keyed there. */
export function fakeRoutes(projectDir: string): string[] {
  const file = path.join(projectDir, FAKE_FILE);
  if (!existsSync(file)) return [];
  const keys = [...readFileSync(file, 'utf8').matchAll(/['"`](GET|POST|PUT|PATCH|DELETE) (\/[^'"`\s]*)['"`]\s*:/g)].map(([, method, route]) => `${method} ${route}`);
  return [...new Set(keys)];
}

/** A route with its parameters' names left out, so 'PATCH /todos/:id' matches 'PATCH /todos/:todoId'. */
export function sameRoute(route: string): string {
  const [method, ...rest] = route.trim().split(/\s+/);
  return `${method.toUpperCase()} ${rest.join(' ').replace(/:[^/]+/g, ':').replace(/\/$/, '') || '/'}`;
}

export function createBriefs(options: {
  db: Database;
  project: string;
  projectDir: string;
  fail: Fail;
  changed: <T>(work: () => T) => T;
  /** The server's routes, from the graph's handlers: 'GET /todos'. */
  handlers: () => string[];
  /** The files the Design agent changed since a time. */
  editsSince: (since: string) => string[];
  screenNamed: (name: string) => boolean;
}) {
  const { db, project, changed } = options;
  const fail: Fail = options.fail;
  const now = () => new Date().toISOString();

  const toBrief = (row: BriefRow): DesignBrief => ({
    ...row,
    screens: JSON.parse(row.screens) as string[],
    routes: JSON.parse(row.routes) as ContractRoute[],
    files: JSON.parse(row.files) as string[],
  });
  const rowOf = (id: string) => db.prepare('SELECT * FROM design_brief WHERE project_id = ? AND id = ?').get(project, id) as unknown as BriefRow | undefined;
  const requireBrief = (id: string) => rowOf(id) ?? fail(404, `No design brief ${id}`);
  const get = (id: string) => toBrief(requireBrief(id));

  function list(): DesignBrief[] {
    return (db.prepare('SELECT * FROM design_brief WHERE project_id = ? ORDER BY rowid').all(project) as unknown as BriefRow[]).map(toBrief);
  }

  /** The fake routes no server route answers yet: what the design still needs from the server. */
  function openRoutes(): string[] {
    const served = new Set(options.handlers().map(sameRoute));
    return fakeRoutes(options.projectDir).filter((route) => !served.has(sameRoute(route)));
  }

  function screensOf(value: unknown): string[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value) || value.some((name) => typeof name !== 'string')) fail(400, 'screens must be a list of screen names');
    const names = value as string[];
    const missing = names.filter((name) => !options.screenNamed(name));
    if (missing.length) fail(404, `No screen called ${missing.join(', ')}`);
    return names;
  }

  function routesOf(value: unknown): ContractRoute[] | undefined {
    if (value === undefined) return undefined;
    if (!Array.isArray(value)) fail(400, 'routes must be a list');
    return (value as Record<string, unknown>[]).map((route) => {
      if (typeof route?.route !== 'string' || !/^(GET|POST|PUT|PATCH|DELETE) \//i.test(route.route.trim())) fail(400, 'Each route needs a route like "GET /todos"');
      const field = (name: string) => (typeof route[name] === 'string' ? (route[name] as string).trim() : '');
      return { route: (route.route as string).trim(), takes: field('takes'), returns: field('returns'), why: field('why') };
    });
  }

  /**
   * A brief's contract: the open routes its notes name, with those notes. A brief that names
   * none takes every open route no other handed-off brief already carries, so two briefs from one
   * design don't each carry the other's routes.
   */
  function contractOf(id: string, notes: ContractRoute[]): ContractRoute[] {
    const open = openRoutes();
    const named = open.filter((route) => notes.some((note) => sameRoute(note.route) === sameRoute(route)));
    if (named.length) return named.map((route) => notes.find((note) => sameRoute(note.route) === sameRoute(route))!);
    const carried = new Set(
      list()
        .filter((brief) => brief.id !== id && brief.status !== 'draft' && brief.status !== 'done')
        .flatMap((brief) => brief.routes.map((route) => sameRoute(route.route))),
    );
    return open.filter((route) => !carried.has(sameRoute(route))).map((route) => ({ route, takes: '', returns: '', why: '' }));
  }

  function editable(row: BriefRow) {
    if (row.status !== 'draft' && row.status !== 'needs_design') fail(409, `Brief ${row.id} is ${row.status.replace('_', ' ')}, so its design can't change now`);
  }

  return {
    list,
    get,
    openRoutes,

    /** Drafts a brief: its title, what it covers, and the Design agent's notes on each route. */
    draft(input: { title: string; summary?: string; screens?: unknown; routes?: unknown; limits?: string }): DesignBrief {
      const title = input.title.trim();
      if (!title) fail(400, 'Give the brief a title');
      const screens = screensOf(input.screens) ?? [];
      const routes = routesOf(input.routes) ?? [];
      const id = nextId(db, project, 'b');
      const at = now();
      changed(() =>
        db
          .prepare('INSERT INTO design_brief (project_id, id, title, summary, screens, routes, limits, created, updated) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .run(project, id, title, input.summary?.trim() ?? '', JSON.stringify(screens), JSON.stringify(routes), input.limits?.trim() ?? '', at, at),
      );
      return get(id);
    },

    /** Changes a brief that is still a draft, or was sent back for design. */
    update(id: string, patch: { title?: string; summary?: string; screens?: unknown; routes?: unknown; limits?: string }): DesignBrief {
      const row = requireBrief(id);
      editable(row);
      const title = patch.title?.trim() ?? row.title;
      if (!title) fail(400, 'Give the brief a title');
      const screens = screensOf(patch.screens);
      const routes = routesOf(patch.routes);
      changed(() =>
        db
          .prepare('UPDATE design_brief SET title = ?, summary = ?, screens = ?, routes = ?, limits = ?, updated = ? WHERE project_id = ? AND id = ?')
          .run(
            title,
            patch.summary?.trim() ?? row.summary,
            screens ? JSON.stringify(screens) : row.screens,
            routes ? JSON.stringify(routes) : row.routes,
            patch.limits?.trim() ?? row.limits,
            now(),
            project,
            id,
          ),
      );
      return get(id);
    },

    /**
     * Hands a brief to the Build agent: freezes its contract (every open route, with the Design
     * agent's notes where it gave them) and the files the Design agent changed since the last
     * brief went out, and marks it building.
     */
    handOff(id: string): DesignBrief {
      const row = requireBrief(id);
      editable(row);
      const routes = contractOf(id, JSON.parse(row.routes) as ContractRoute[]);
      const sent = list().filter((brief) => brief.id !== id && brief.status !== 'draft').map((brief) => brief.updated);
      const since = sent.length ? sent.sort().at(-1)! : '';
      const files = [...new Set([...(JSON.parse(row.files) as string[]), ...options.editsSince(since)])];
      changed(() =>
        db
          .prepare("UPDATE design_brief SET routes = ?, files = ?, status = 'building', note = '', updated = ? WHERE project_id = ? AND id = ?")
          .run(JSON.stringify(routes), JSON.stringify(files), now(), project, id),
      );
      return get(id);
    },

    /** Moves a brief on: the Build agent to testing or back to design, the Test agent to done or back to building. */
    setStatus(id: string, status: string, note?: string): DesignBrief {
      const row = requireBrief(id);
      if (!BRIEF_STATUSES.includes(status as BriefStatus) || status === 'draft') fail(400, 'status must be building, needs_design, testing or done');
      if (row.status === 'draft') fail(409, `Brief ${id} is still a draft: hand it off with Ready to build first`);
      if (status === 'needs_design' && !note?.trim()) fail(400, 'Say what the design needs to change');
      changed(() => db.prepare('UPDATE design_brief SET status = ?, note = ?, updated = ? WHERE project_id = ? AND id = ?').run(status, note?.trim() ?? '', now(), project, id));
      return get(id);
    },

    /** Takes back a draft. */
    remove(id: string) {
      const row = requireBrief(id);
      if (row.status !== 'draft') fail(409, `Brief ${id} has been handed off, so it is kept`);
      changed(() => db.prepare('DELETE FROM design_brief WHERE project_id = ? AND id = ?').run(project, id));
    },
  };
}

export type Briefs = ReturnType<typeof createBriefs>;
