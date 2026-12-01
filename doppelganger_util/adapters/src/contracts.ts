import type { ScreenMap } from '@doppelganger/extractor';
import type { Interaction, RouteProblem, TestList, Unresolved } from '@doppelganger/extractor/schema';

// The contract of each adapter type: the one fixed format its output has, whatever the project.
// vault/Specs/Adapters.md says what each type is for. Doppelgänger reads an adapter only through
// checkOutput(), and an output that doesn't match is shown as such, never repaired.

export const ADAPTER_TYPES = [
  'run',
  'graph',
  'routes',
  'interactions',
  'screens',
  'table-use',
  'database-schema',
  'database-rows',
  'tests',
  'test-results',
] as const;
export type AdapterType = (typeof ADAPTER_TYPES)[number];

/** Raised when a contract's format changes in a way old adapters can't satisfy. */
export const CONTRACT_VERSION: Record<AdapterType, number> = {
  run: 1,
  // 2: routes are no longer written on the graph. The Routes adapter is the one place they come from.
  graph: 2,
  routes: 2,
  interactions: 1,
  screens: 1,
  'table-use': 1,
  'database-schema': 1,
  'database-rows': 1,
  tests: 1,
  'test-results': 1,
};

export const contractName = (type: AdapterType): string => `${type}@${CONTRACT_VERSION[type]}`;
export const isAdapterType = (value: unknown): value is AdapterType => ADAPTER_TYPES.includes(value as AdapterType);

// Every output is one JSON document: { "contract": "<type>@<version>", ...the fields below }.
// An adapter that finds at run time that it can't be exact outputs
// { "contract": ..., "unavailable": "<why>" } instead.

/** A command to run: its working folder (relative to the project) and its arguments, never a shell string. */
export interface CommandStep {
  cwd: string;
  argv: string[];
}

export interface StartStep extends CommandStep {
  /** What it starts, such as `server` or `mobile`. */
  name: string;
  /** Values for its environment. `{serverPort}` and `{clientPort}` in argv or values are filled in. */
  env?: Record<string, string>;
  /** How to tell it is up: an address to fetch, or a port to connect to. */
  ready: { url?: string; port?: string };
}

export interface Need {
  /** An environment variable or key, by name only. Never its value. */
  name: string;
  why: string;
  where?: string;
  /** True when the code has a fallback, so the app starts without it. */
  fallback?: boolean;
}

export interface RunOutput {
  install: CommandStep[];
  start: StartStep[];
  /**
   * The page that shows the app, or null when there is none. `storage` is what the page's local
   * storage starts with, when it is not there already: for an app that takes a setting (its
   * server's address, say) from what the person saved in it. `{serverPort}` and `{clientPort}` are filled in.
   */
  web: { url: string; storage?: Record<string, string> } | null;
  needs: Need[];
  /** Dated claims the adapter checked, such as "npm ci works". */
  checked?: string[];
  problems?: string[];
}

/** One function of the project's server, as the Graph adapter reports it. */
export interface GraphFunction {
  /** The folder it belongs to, such as `server`. */
  package: string;
  /** Relative to the project, with `/`. */
  file: string;
  lines: [number, number];
  /** The class or function it is written inside, or null. */
  owner: string | null;
  /**
   * `implements <interface>` when it fills a member of one of the project's interfaces, else `plain` (or left out).
   * Never `handler` or `middleware`: which functions answer requests is the Routes adapter's to say.
   */
  role?: string;
}

/** The server's functions and who calls whom. It says nothing about routes. */
export interface GraphOutput {
  graph: {
    /** The project's folder from the repo, such as `projects/todo-app`. */
    root: string;
    /** The folders read. */
    packages: string[];
    /** Node ID (`file#qualifiedName`) to the function. */
    nodes: Record<string, GraphFunction>;
    /** A's code calls B. */
    calls: Record<string, string[]>;
    /** Code that could not be followed, by the node it is in. Never guessed. */
    unresolved: Record<string, Unresolved[]>;
    /** Nodes that run when the server starts, not for a request: usually a file's top-level code. */
    startup?: string[];
  };
  /** A fingerprint of each node's code, so explanations can tell when it changed. Optional. */
  fingerprints?: Record<string, string>;
}

export interface RouteEntry {
  method: string;
  /** The complete path, with every mount. */
  path: string;
  /** The function that answers it: a graph node ID, or null when a library serves it (such as Swagger). */
  handler: string | null;
  /** The project's functions that run before the handler on this route, in order (middleware). Graph node IDs. */
  before?: string[];
  note?: string;
}

/** What the server answers. This is the one place Doppelgänger takes routes from. */
export interface RoutesOutput {
  routes: RouteEntry[];
  /** Functions that run for requests without belonging to one route's `before`, such as an error handler. Graph node IDs. */
  global?: string[];
  unresolved: RouteProblem[];
}

/** An action a person can take, and the server calls it leads to, each written as a route is: `DELETE /todos/:id`. */
export interface InteractionEntry extends Interaction {
  handler: string | null;
  calls: string[];
  unresolved: RouteProblem[];
}

export interface InteractionsOutput {
  interactions: InteractionEntry[];
}

export interface ScreensOutput {
  screens: ScreenMap;
}

/** What a function does to a table's rows. */
export type TableOperation = 'select' | 'insert' | 'update' | 'delete';

export interface TableUseOutput {
  /** Node ID to the tables or collections it touches, sorted. */
  tables: Record<string, string[]>;
  /**
   * Node ID to the tables or collections it changes (adds, updates or removes rows, or changes the table itself),
   * sorted: a subset of what `tables` has for that node. Left out when the adapter can't tell reading from changing.
   */
  writes?: Record<string, string[]>;
  /**
   * Node ID to what it does to each table's rows: `select`, `insert`, `update` or `delete`. Give it for a project
   * whose functions run their queries themselves, with no functions of its own for the database: Doppelgänger then
   * draws one node per table and operation (`round_items.update`), shared by every function that does it. Leave it
   * out for a project that has such functions (a store, a repository): they are the nodes already.
   */
  operations?: Record<string, Record<string, TableOperation[]>>;
  /** Database code that could not be read exactly (a table name built at run time, say), so a table may be missing. */
  unresolved?: RouteProblem[];
}

export interface SchemaColumn {
  name: string;
  type: string;
  nullable?: boolean;
  key?: 'primary' | 'unique';
  references?: string;
}

export interface SchemaTable {
  name: string;
  columns: SchemaColumn[];
  /** Groups of columns that must be unique together, such as [account_id, number]. A single unique column is `key: 'unique'` on the column. */
  unique?: string[][];
  /** Columns that must be unique only among some rows, with the condition as the schema writes it. */
  uniqueWhere?: { columns: string[]; where?: string }[];
}

export interface DatabaseSchemaOutput {
  tables: SchemaTable[];
  /** Where the schema is enforced. A MongoDB schema lives in the application. */
  enforcedBy?: 'database' | 'application';
}

/** One page of one table's rows. */
export interface TableRows {
  columns: string[];
  rows: (string | number | boolean | null)[][];
  total: number;
}

/**
 * Asked for with `--table <name> --limit <n> --offset <n>`: one page of that table, as `columns`,
 * `rows` and `total`. An adapter may also answer `--tables <a,b,c> --limit <n>` (the first page of
 * each, in one run) with `tables`: each one's page, or `why` it could not be read. Doppelgänger asks
 * that way first and falls back to one table at a time.
 */
export interface DatabaseRowsOutput extends Partial<TableRows> {
  tables?: ({ name: string } & (TableRows | { why: string }))[];
}

export interface TestsOutput {
  tests: TestList;
  /** What was looked at to find them, such as "every .test.ts in server and mobile; no jest or vitest in package.json". Needed to say there are none. */
  searched?: string[];
}

export interface RanFunction {
  /** Relative to the project, with `/`, as the graph names files. */
  file: string;
  line: number;
  name: string;
  count: number;
}

/** One step of a test that sends requests: what came back, and the app's functions that ran during it. */
export interface TestStepResult {
  status: number;
  body: unknown;
  /** Absent when no recorder was loaded for the step. */
  ran?: RanFunction[];
}

export interface TestRunResult {
  /** The test's number, or null when it has none yet. */
  id: string | null;
  name: string;
  file: string;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  message?: string;
  /** The app's functions it ran that could be placed exactly, or the word `unavailable` when nothing was recorded. When `ranNote` says some could not be placed, the list may be incomplete. */
  ran: RanFunction[] | 'unavailable';
  /** In words: why `ran` is `unavailable`, or what the recorder could not place exactly so that `ran` may be incomplete. */
  ranNote?: string;
  /** True when it ran any of the app's functions; false when it ran none, so it is not testing the app; null when that is not known. */
  testsApp: boolean | null;
  /** App files the test replaces with stand-ins (`vi.mock`, `jest.mock`), read from its code. */
  replaced?: string[];
  /** What came back from each request a test sent, in order. Replay draws these. */
  steps?: TestStepResult[];
  /** What a test that calls one function got back, when it recorded it. */
  value?: unknown;
}

/** Asked for with `--all` or `--tests T001,T002`. */
export interface TestResultsOutput {
  results: TestRunResult[];
}

export interface OutputOf {
  run: RunOutput;
  graph: GraphOutput;
  routes: RoutesOutput;
  interactions: InteractionsOutput;
  screens: ScreensOutput;
  'table-use': TableUseOutput;
  'database-schema': DatabaseSchemaOutput;
  'database-rows': DatabaseRowsOutput;
  tests: TestsOutput;
  'test-results': TestResultsOutput;
}

// ---------------------------------------------------------------------------------------------
// Checking. Each check lists what is wrong, as `where: what`, and nothing else: it never fixes.

type Obj = Record<string, unknown>;
const isObject = (value: unknown): value is Obj => typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isStrings = (value: unknown): value is string[] => Array.isArray(value) && value.every(isString);
const MAX_PROBLEMS = 20;

class Problems {
  readonly list: string[] = [];
  /** Records a problem unless `ok`. Returns `ok` so callers can stop descending. */
  that(ok: boolean, where: string, what: string): boolean {
    if (!ok && this.list.length < MAX_PROBLEMS) this.list.push(`${where}: ${what}`);
    return ok;
  }
  /** Records a problem unless `value` is an object, and narrows it. */
  object(value: unknown, where: string): value is Obj {
    return this.that(isObject(value), where, 'must be an object');
  }
  each(value: unknown, where: string, check: (item: unknown, at: string) => void) {
    if (!this.that(Array.isArray(value), where, 'must be a list')) return;
    (value as unknown[]).forEach((item, index) => check(item, `${where}[${index}]`));
  }
  record(value: unknown, where: string, check: (item: unknown, at: string) => void) {
    if (!this.object(value, where)) return;
    for (const [key, item] of Object.entries(value)) check(item, `${where}.${key}`);
  }
}

function checkCommand(p: Problems, value: unknown, at: string) {
  if (!p.object(value, at)) return;
  p.that(isString(value.cwd), `${at}.cwd`, 'must be a folder name, relative to the project');
  p.that(isStrings(value.argv) && (value.argv as string[]).length > 0, `${at}.argv`, 'must be a non-empty list of strings (an argument list, not a shell string)');
}

function checkProblem(p: Problems, value: unknown, at: string, withFile: boolean) {
  if (!p.object(value, at)) return;
  if (withFile) p.that(isString(value.file), `${at}.file`, 'must be a string');
  p.that(isNumber(value.line), `${at}.line`, 'must be a number');
  p.that(isString(value.code), `${at}.code`, 'must be a string');
  p.that(isString(value.why), `${at}.why`, 'must be a string saying why it could not be read');
}

const CHECKS: { [T in AdapterType]: (p: Problems, doc: Obj) => void } = {
  run(p, doc) {
    p.each(doc.install, 'install', (item, at) => checkCommand(p, item, at));
    p.each(doc.start, 'start', (item, at) => {
      checkCommand(p, item, at);
      if (!isObject(item)) return;
      p.that(isString(item.name), `${at}.name`, 'must be a string');
      p.that(isObject(item.ready) && (isString(item.ready.url) || isString(item.ready.port)), `${at}.ready`, 'needs a url or a port');
      if (item.env !== undefined) p.record(item.env, `${at}.env`, (v, w) => p.that(isString(v), w, 'must be a string'));
    });
    p.that(doc.web === null || (isObject(doc.web) && isString(doc.web.url)), 'web', 'must be null or { url }');
    if (isObject(doc.web) && doc.web.storage !== undefined) p.record(doc.web.storage, 'web.storage', (value, at) => p.that(isString(value), at, 'must be a string'));
    p.each(doc.needs, 'needs', (item, at) => {
      if (!p.object(item, at)) return;
      p.that(isString(item.name), `${at}.name`, 'must be a name, never a value');
      p.that(isString(item.why), `${at}.why`, 'must be a string');
    });
    if (doc.checked !== undefined) p.that(isStrings(doc.checked), 'checked', 'must be a list of strings');
    if (doc.problems !== undefined) p.that(isStrings(doc.problems), 'problems', 'must be a list of strings');
  },

  graph(p, doc) {
    const graph = doc.graph;
    if (!p.object(graph, 'graph')) return;
    p.that(isString(graph.root), 'graph.root', 'must be a string');
    p.that(isStrings(graph.packages), 'graph.packages', 'must be a list of strings');
    p.record(graph.nodes, 'graph.nodes', (node, at) => {
      if (!p.object(node, at)) return;
      p.that(isString(node.package) && isString(node.file), at, 'needs package and file');
      p.that(Array.isArray(node.lines) && node.lines.length === 2 && node.lines.every(isNumber), `${at}.lines`, 'must be [start, end]');
      p.that(node.owner === null || isString(node.owner), `${at}.owner`, 'must be a string or null');
      p.that(node.role === undefined || (isString(node.role) && node.role !== 'handler' && node.role !== 'middleware'), `${at}.role`, 'must be "plain" or "implements <interface>" (which functions answer requests comes from the Routes adapter)');
      // Routes are the Routes adapter's: a graph that also wrote them would be a second copy that can disagree.
      p.that(node.entry === undefined, `${at}.entry`, 'must not be here: routes come from the Routes adapter');
      p.that(node.phase === undefined, `${at}.phase`, 'must not be here: Doppelgänger works it out from the routes');
    });
    p.that(graph.next === undefined, 'graph.next', 'must not be here: what runs before a handler is `before` in the Routes adapter');
    p.record(graph.calls, 'graph.calls', (targets, at) => p.that(isStrings(targets), at, 'must be a list of node IDs'));
    p.record(graph.unresolved, 'graph.unresolved', (items, at) => p.each(items, at, (item, w) => checkProblem(p, item, w, false)));
    if (graph.startup !== undefined) p.that(isStrings(graph.startup), 'graph.startup', 'must be a list of node IDs');
    if (doc.fingerprints !== undefined) p.record(doc.fingerprints, 'fingerprints', (v, at) => p.that(isString(v), at, 'must be a string'));
  },

  routes(p, doc) {
    p.each(doc.routes, 'routes', (item, at) => {
      if (!p.object(item, at)) return;
      p.that(isString(item.method) && item.method === (item.method as string).toUpperCase(), `${at}.method`, 'must be an upper-case HTTP method');
      p.that(isString(item.path) && (item.path as string).startsWith('/'), `${at}.path`, 'must be a complete path starting with /');
      p.that(item.handler === null || isString(item.handler), `${at}.handler`, 'must be a node ID or null');
      if (item.before !== undefined) p.that(isStrings(item.before), `${at}.before`, 'must be a list of node IDs');
    });
    if (doc.global !== undefined) p.that(isStrings(doc.global), 'global', 'must be a list of node IDs');
    p.each(doc.unresolved, 'unresolved', (item, at) => checkProblem(p, item, at, true));
  },

  interactions(p, doc) {
    p.each(doc.interactions, 'interactions', (item, at) => {
      if (!p.object(item, at)) return;
      for (const field of ['key', 'file', 'component', 'element', 'name', 'event']) p.that(isString(item[field]), `${at}.${field}`, 'must be a string');
      p.that(isNumber(item.line), `${at}.line`, 'must be a number');
      p.that(['label', 'text', 'handler', 'position'].includes(item.nameFrom as string), `${at}.nameFrom`, 'must be label, text, handler or position');
      p.that(isStrings(item.data), `${at}.data`, 'must be a list of strings');
      p.that(item.handler === null || isString(item.handler), `${at}.handler`, 'must be a string or null');
      p.that(isStrings(item.calls), `${at}.calls`, 'must be a list of routes such as "DELETE /todos/:id"');
      p.each(item.unresolved, `${at}.unresolved`, (entry, w) => checkProblem(p, entry, w, true));
    });
  },

  screens(p, doc) {
    const screens = doc.screens;
    if (!p.object(screens, 'screens')) return;
    const one = (item: unknown, at: string, needFile: boolean) => {
      if (!p.object(item, at)) return;
      p.that(isString(item.name) && isString(item.title), at, 'needs name and title');
      p.that(needFile ? isString(item.file) && isString(item.component) : item.file === null || isString(item.file), `${at}.file`, needFile ? 'needs file and component' : 'must be a string or null');
    };
    p.each(screens.screens, 'screens.screens', (item, at) => one(item, at, false));
    p.each(screens.unlisted, 'screens.unlisted', (item, at) => one(item, at, true));
    p.that(isStrings(screens.problems), 'screens.problems', 'must be a list of strings');
  },

  'table-use'(p, doc) {
    p.record(doc.tables, 'tables', (value, at) => p.that(isStrings(value), at, 'must be a list of table names'));
    if (doc.operations !== undefined) {
      const kinds = ['select', 'insert', 'update', 'delete'];
      p.record(doc.operations, 'operations', (value, at) => {
        if (!p.object(value, at)) return;
        const touched = isObject(doc.tables) ? doc.tables[at.slice('operations.'.length)] : undefined;
        for (const [table, done] of Object.entries(value)) {
          p.that(Array.isArray(done) && done.length > 0 && done.every((kind) => kinds.includes(kind as string)), `${at}.${table}`, 'must be a list of select, insert, update or delete');
          p.that(Array.isArray(touched) && (touched as unknown[]).includes(table), `${at}.${table}`, 'must be a table that `tables` lists for the same function');
        }
      });
    }
    if (doc.writes !== undefined) {
      p.record(doc.writes, 'writes', (value, at) => p.that(isStrings(value), at, 'must be a list of table names'));
      if (isObject(doc.writes) && isObject(doc.tables)) {
        for (const [node, tables] of Object.entries(doc.writes)) {
          const touched = (doc.tables as Obj)[node];
          p.that(Array.isArray(tables) && Array.isArray(touched) && (tables as unknown[]).every((table) => (touched as unknown[]).includes(table)), `writes.${node}`, 'must be tables that `tables` lists for the same function');
        }
      }
    }
    if (doc.unresolved !== undefined) p.each(doc.unresolved, 'unresolved', (item, at) => checkProblem(p, item, at, true));
  },

  'database-schema'(p, doc) {
    p.each(doc.tables, 'tables', (table, at) => {
      if (!p.object(table, at)) return;
      p.that(isString(table.name), `${at}.name`, 'must be a string');
      p.each(table.columns, `${at}.columns`, (column, w) => {
        if (!p.object(column, w)) return;
        p.that(isString(column.name) && isString(column.type), w, 'needs name and type');
        p.that(column.key === undefined || column.key === 'primary' || column.key === 'unique', `${w}.key`, 'must be primary or unique');
      });
      if (table.unique !== undefined) p.each(table.unique, `${at}.unique`, (group, w) => p.that(isStrings(group), w, 'must be a list of column names'));
      if (table.uniqueWhere !== undefined) p.each(table.uniqueWhere, `${at}.uniqueWhere`, (item, w) => p.that(isObject(item) && isStrings(item.columns), w, 'needs columns'));
    });
    p.that(doc.enforcedBy === undefined || doc.enforcedBy === 'database' || doc.enforcedBy === 'application', 'enforcedBy', 'must be database or application');
  },

  'database-rows'(p, doc) {
    const page = (item: Obj, at: string) => {
      const where = (field: string) => (at ? `${at}.${field}` : field);
      p.that(isStrings(item.columns), where('columns'), 'must be a list of strings');
      p.each(item.rows, where('rows'), (row, w) => {
        p.that(Array.isArray(row) && row.every((cell) => cell === null || ['string', 'number', 'boolean'].includes(typeof cell)), w, 'must be a list of plain values');
      });
      p.that(isNumber(item.total), where('total'), 'must be a number');
      if (Array.isArray(item.rows) && isStrings(item.columns)) {
        const width = (item.columns as string[]).length;
        p.that((item.rows as unknown[]).every((row) => Array.isArray(row) && row.length === width), where('rows'), `every row must have ${width} cells, one per column`);
      }
    };
    // Several tables at once: each with its page, or why it could not be read.
    if (doc.tables !== undefined) {
      p.each(doc.tables, 'tables', (item, at) => {
        if (!p.object(item, at)) return;
        p.that(isString(item.name), `${at}.name`, 'must be a string');
        if (item.why !== undefined) p.that(isString(item.why), `${at}.why`, 'must say why, in words');
        else page(item, at);
      });
      return;
    }
    page(doc, '');
  },

  tests(p, doc) {
    const list = doc.tests;
    if (!p.object(list, 'tests')) return;
    if (doc.searched !== undefined) p.that(isStrings(doc.searched), 'searched', 'must be a list of strings');
    // A project with no tests says what it looked at: "none" with nothing behind it is not an answer.
    if (Array.isArray(list.tests) && list.tests.length === 0 && Array.isArray(list.unnumbered) && list.unnumbered.length === 0) {
      p.that(isStrings(doc.searched) && (doc.searched as string[]).length > 0, 'searched', 'a project with no tests must say what was searched');
    }
    p.each(list.tests, 'tests.tests', (item, at) => {
      if (!p.object(item, at)) return;
      p.that(isString(item.id) && /^T\d{3}$/.test(item.id as string), `${at}.id`, 'must be T and three digits');
      p.that(isString(item.name) && isString(item.file) && isString(item.package), at, 'needs name, package and file');
      p.that(isNumber(item.line), `${at}.line`, 'must be a number');
      p.that(['integration', 'unit', 'unstructured'].includes(item.kind as string), `${at}.kind`, 'must be integration, unit or unstructured');
      p.that(item.spec === null || isObject(item.spec), `${at}.spec`, 'must be an object, or null when there is no header');
      p.that(isStrings(item.problems), `${at}.problems`, 'must be a list of strings');
    });
    p.each(list.unnumbered, 'tests.unnumbered', (item, at) => p.that(isObject(item) && isString(item.file) && isNumber(item.line) && isString(item.name), at, 'needs file, line and name'));
    p.that(isStrings(list.duplicates), 'tests.duplicates', 'must be a list of numbers');
    p.that(isStrings(list.unstructured), 'tests.unstructured', 'must be a list of numbers');
  },

  'test-results'(p, doc) {
    p.each(doc.results, 'results', (item, at) => {
      if (!p.object(item, at)) return;
      p.that(item.id === null || isString(item.id), `${at}.id`, 'must be a number such as T001, or null');
      p.that(isString(item.name) && isString(item.file), at, 'needs name and file');
      p.that(['passed', 'failed', 'skipped'].includes(item.status as string), `${at}.status`, 'must be passed, failed or skipped');
      p.that(isNumber(item.durationMs), `${at}.durationMs`, 'must be a number');
      p.that(item.testsApp === null || typeof item.testsApp === 'boolean', `${at}.testsApp`, 'must be true, false or null');
      if (item.ran !== 'unavailable') {
        p.each(item.ran, `${at}.ran`, (fn, w) => p.that(isObject(fn) && isString(fn.file) && isNumber(fn.line) && isString(fn.name) && isNumber(fn.count), w, 'needs file, line, name and count'));
      }
      if (item.ranNote !== undefined) p.that(isString(item.ranNote), `${at}.ranNote`, 'must be a string');
      if (item.replaced !== undefined) p.that(isStrings(item.replaced), `${at}.replaced`, 'must be a list of files');
      if (item.steps !== undefined) {
        p.each(item.steps, `${at}.steps`, (step, w) => {
          if (!p.object(step, w)) return;
          p.that(isNumber(step.status), `${w}.status`, 'must be a number');
          if (step.ran !== undefined) p.each(step.ran, `${w}.ran`, (fn, v) => p.that(isObject(fn) && isString(fn.file) && isNumber(fn.line) && isString(fn.name) && isNumber(fn.count), v, 'needs file, line, name and count'));
        });
      }
    });
  },
};

export type Checked = { ok: true; unavailable?: undefined } | { ok: true; unavailable: string } | { ok: false; problems: string[] };

/**
 * Checks one adapter's output against its type's contract. An output may also say it is
 * unavailable, with a reason, which is always acceptable: it is how "no guessing" is spoken.
 */
export function checkOutput(type: AdapterType, value: unknown): Checked {
  if (!isObject(value)) return { ok: false, problems: ['the output must be one JSON object'] };
  const want = contractName(type);
  if (value.contract !== want) {
    return { ok: false, problems: [`contract: must be "${want}", found ${JSON.stringify(value.contract ?? null)}`] };
  }
  if (value.unavailable !== undefined) {
    if (isString(value.unavailable) && value.unavailable.trim() !== '') return { ok: true, unavailable: value.unavailable };
    return { ok: false, problems: ['unavailable: must say why, in words'] };
  }
  const problems = new Problems();
  CHECKS[type](problems, value);
  return problems.list.length === 0 ? { ok: true } : { ok: false, problems: problems.list };
}
