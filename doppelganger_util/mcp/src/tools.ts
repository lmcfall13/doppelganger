import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { ADAPTER_TYPES } from '@doppelganger/adapters/contracts';
import { z } from 'zod';
import { ApiFailure, segment, type Api } from './client';

// The agent's tools, as listed in vault/Specs/Agent Tools and Storage Spec.md.
// Each tool checks its input and makes one call to the API; the rules live in the
// server. Results come back as JSON text, and a broken rule comes back as an error
// with the server's message, so the agent can correct itself.

const edge = z.object({ from: z.string().describe('Node ID the edge starts at'), to: z.string().describe('Node ID it ends at') });

const proposedNode = z.discriminatedUnion('change', [
  z.object({
    change: z.literal('add'),
    name: z.string().describe("The function's qualified name as it will be written, such as validateTitle or createSqliteStore.findTodo"),
    file: z.string().describe('The file it will be in, relative to the app root, such as server/src/services/todoService.ts'),
  }),
  z.object({ change: z.literal('remove'), id: z.string().describe('The ID of an existing node in the feature') }),
]);

const proposedEdge = edge.extend({
  kind: z.enum(['calls', 'next']).describe('calls: A calls B and B returns. next: Express hands the request from A to B'),
  change: z.enum(['add', 'remove']),
});

/** The parts of a feature's explanation that say whether it still needs explaining. */
interface ExplanationSummary {
  unexplained?: string[];
  annotations?: { status: string }[];
}

/**
 * What the agent should do before answering, when a feature it visits is not fully
 * explained: functions with no stage and part, or explanations whose code has changed.
 * Null when there is nothing to do. The skill asks for the same; this says it at the moment.
 */
export function explainReminder(explanation: ExplanationSummary): string | null {
  const missing = explanation.unexplained?.length ?? 0;
  const check = (explanation.annotations ?? []).filter((annotation) => annotation.status === 'check').length;
  if (missing === 0 && check === 0) return null;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const what = [
    missing > 0 ? `${plural(missing, 'function')} with no stage and part yet` : null,
    check > 0 ? `${plural(check, 'explanation')} marked check because the code changed` : null,
  ].filter(Boolean);
  const steps = [
    'read get_glossary and add a term only when nothing fits',
    missing > 0 ? 'annotate each function in explanation.unexplained with one stage and one part' : null,
    check > 0 ? 'read the code of the ones marked check and annotate them again' : null,
    'set_title for each stage the feature uses',
  ].filter(Boolean);
  return `This feature is not fully explained: ${what.join(' and ')}. Explain it before you answer: ${steps.join(', then ')}.`;
}

/** A scope as /api/scopes gives it, as far as set_scope needs. */
interface ScopeSummary {
  id: string;
  feature?: string | null;
  unexplained?: string[];
  [field: string]: unknown;
}

/**
 * What to do after setting a scope that belongs to a feature: explain the nodes of it that the feature has not
 * explained yet. Null when the scope stands alone or everything in it is explained.
 */
export function scopeReminder(scope: ScopeSummary): string | null {
  const missing = scope.unexplained ?? [];
  if (!scope.feature || missing.length === 0) return null;
  return `This scope belongs to the feature ${scope.feature}, which stays open on the user's page. ${missing.length} of its nodes have no stage and part under that feature yet, so Story and Parts show them as not explained: ${missing.join(', ')}. Now annotate each of them with annotate(feature: that key, node, stage, part), using get_glossary and adding a term only when nothing fits, then set_title for each stage used. Do it under this feature, not under the other features those nodes are in.`;
}

/** A feature as /api/features gives it, as far as the short list needs. */
interface FeatureListed {
  key: string;
  description: string;
  status: string;
  routes: string[];
  tables: string[];
  tests: string[];
  unresolved?: unknown[];
  triggers: { component: string; element: string; name: string; event: string; file: string; line: number }[];
}

/** One feature, briefly: what the list shows. Its layout on the graph and each trigger's own fields are left to get_feature. */
export function briefFeature(feature: FeatureListed) {
  return {
    key: feature.key,
    ...(feature.description ? { description: feature.description } : {}),
    status: feature.status,
    triggers: feature.triggers.map((trigger) => `${trigger.component}: ${trigger.element} "${trigger.name}" ${trigger.event} (${trigger.file}:${trigger.line})`),
    routes: feature.routes,
    tables: feature.tables,
    ...(feature.tests.length ? { tests: feature.tests } : {}),
    ...(feature.unresolved?.length ? { couldNotFollow: feature.unresolved.length } : {}),
  };
}

export function createDoppelgangerServer(api: Api): McpServer {
  const server = new McpServer({ name: 'doppelganger', version: '0.0.0' });

  // One level of indentation only where it helps reading: long lists are kept on few lines so more fits in an answer.
  const result = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 1) }] });
  const failure = (error: unknown) => ({
    isError: true,
    content: [{ type: 'text' as const, text: error instanceof ApiFailure ? `${error.status}: ${error.message}` : String(error) }],
  });
  const call = async (work: () => Promise<unknown>) => {
    try {
      return result(await work());
    } catch (error) {
      return failure(error);
    }
  };

  // Read

  server.registerTool(
    'list_features',
    {
      description:
        "The app's features: what a person can do, keyed by the function its triggers run. Each is listed briefly: its key, description, status (current, new or stale), triggers (the button or key that runs it, with its screen and file), the server routes it reaches, the database tables its code touches, and its test numbers. Give `about` to list only the features that mention a word: part of a key, a screen or button name, a route (`/accounts`), a table or a file. A large app has hundreds of features, so ask about something whenever you can; `get_feature` has one feature's full details.",
      inputSchema: {
        about: z.string().optional().describe('List only features whose key, description, triggers, routes, tables or tests mention this text. Case does not matter.'),
      },
    },
    ({ about }) =>
      call(async () => {
        const features = await api<FeatureListed[]>('GET', '/api/features');
        const brief = features.map(briefFeature);
        const wanted = about?.trim().toLowerCase();
        const shown = wanted ? brief.filter((feature) => JSON.stringify(feature).toLowerCase().includes(wanted)) : brief;
        return { features: shown, shown: shown.length, of: features.length, ...(wanted && shown.length === 0 ? { note: `No feature mentions "${about}". Try another word, or list them all.` } : {}) };
      }),
  );

  server.registerTool(
    'get_feature',
    {
      description:
        "One feature, plus its explanation: the stage and part of each function in its subgraph, stage and part titles, selections, proposals, and `unexplained`, the functions in its subgraph that have no stage and part yet. When the feature needs explaining, `explainFirst` says what to do before answering.",
      inputSchema: { key: z.string().describe('The feature key, from list_features') },
    },
    ({ key }) =>
      call(async () => {
        const features = await api<{ key: string }[]>('GET', '/api/features');
        const feature = features.find((f) => f.key === key);
        if (!feature) throw new ApiFailure(404, `No feature with the key ${key}`);
        const explanation = await api<ExplanationSummary>('GET', `/api/features/${segment(key)}/explanation`);
        const reminder = explainReminder(explanation);
        return { ...(reminder ? { explainFirst: reminder } : {}), ...feature, explanation };
      }),
  );

  server.registerTool(
    'get_node',
    {
      description: 'One function in the process graph: its file, lines, role, source code, the nodes that call it or hand to it, the nodes it calls or hands to, and the features whose subgraph includes it.',
      inputSchema: { id: z.string().describe('The node ID, such as server/src/services/todoService.ts#deleteTodo') },
    },
    ({ id }) => call(() => api('GET', `/api/nodes/${segment(id)}`)),
  );

  server.registerTool(
    'table_use',
    {
      description:
        'Which server functions use a database table, and which routes run them. Without `table`: every table, with how many functions change it and how many only read it. With `table`: the functions that change it (add, update or remove rows) and the ones that only read it, each with its file, lines and the routes whose requests can reach it. Use it to find every place a rule about some data has to hold, including the places that never mention the rule.',
      inputSchema: { table: z.string().optional().describe('A table name, such as accounts. Leave out to list every table.') },
    },
    ({ table }) => call(() => api('GET', table?.trim() ? `/api/tables/${segment(table.trim())}/use` : '/api/tables/use')),
  );

  server.registerTool(
    'list_routes',
    {
      description:
        "Every route the server answers: the function that handles it, its file and lines, the tables a request to it can change and the ones it only reads, through every function it reaches. Use it to compare routes: which ones change some data, and which of those don't also change a table they should (a log, a history, a counter).",
      inputSchema: {
        about: z.string().optional().describe('List only routes whose path, method, handler, file or tables mention this text. Case does not matter.'),
      },
    },
    ({ about }) =>
      call(async () => {
        const found = await api<{ changesKnown: boolean; routes: unknown[] }>('GET', '/api/routes/use');
        const wanted = about?.trim().toLowerCase();
        const shown = wanted ? found.routes.filter((route) => JSON.stringify(route).toLowerCase().includes(wanted)) : found.routes;
        return { changesKnown: found.changesKnown, routes: shown, shown: shown.length, of: found.routes.length };
      }),
  );

  server.registerTool(
    'list_tests',
    { description: "The mini-app's numbered tests (T001, T002, ...), with each test's header: who exists first, the requests it sends and what it expects back." },
    () => call(() => api('GET', '/api/tests')),
  );

  server.registerTool(
    'run_tests',
    {
      description: 'Runs tests by number and returns each result: passed or failed, the failure, what came back for each step, and which functions each step ran.',
      inputSchema: { ids: z.array(z.string()).min(1).describe('Test numbers, such as ["T001"]') },
    },
    ({ ids }) => call(() => api('POST', '/api/tests/run', { ids })),
  );

  server.registerTool(
    'get_glossary',
    { description: "The project glossary: stages, and the parts allowed under each (a part lists its stages), each with a permanent ID, a plain explanation, and what uses it." },
    () => call(() => api('GET', '/api/glossary')),
  );

  // Write explanations

  server.registerTool(
    'set_feature',
    {
      description: "Sets a feature's description in plain words, and which tests belong to it.",
      inputSchema: {
        key: z.string(),
        description: z.string().optional().describe('One plain sentence, such as "Delete a to-do"'),
        tests: z.array(z.string()).optional().describe('Test numbers that check this feature'),
      },
    },
    ({ key, ...patch }) => call(() => api('PATCH', `/api/features/${segment(key)}`, patch)),
  );

  server.registerTool(
    'glossary_add',
    {
      description: 'Adds a term to the project glossary. Leave stages empty for a stage; give the stage IDs a part may sit under for a part. Add a term only when nothing in the glossary fits.',
      inputSchema: {
        name: z.string().describe('Short, plain, such as "Authorize" or "Ownership rule"'),
        explanation: z.string().describe('One plain sentence saying what it means'),
        stages: z.array(z.string()).optional().describe('For a part: the IDs of the stages it may sit under'),
      },
    },
    (input) => call(() => api('POST', '/api/glossary', input)),
  );

  server.registerTool(
    'glossary_update',
    {
      description: 'Changes a glossary term. A stage stays a stage and a part stays a part.',
      inputSchema: { id: z.string(), name: z.string().optional(), explanation: z.string().optional(), stages: z.array(z.string()).optional() },
    },
    ({ id, ...patch }) => call(() => api('PATCH', `/api/glossary/${segment(id)}`, patch)),
  );

  server.registerTool(
    'glossary_remove',
    { description: 'Removes a glossary term that no function uses and no part sits under.', inputSchema: { id: z.string() } },
    ({ id }) => call(() => api('DELETE', `/api/glossary/${segment(id)}`)),
  );

  server.registerTool(
    'annotate',
    {
      description:
        "Explains one function in one feature: its stage and part (glossary IDs, the part listed under that stage), whether it is key (crucial in this feature), and an optional note. Every function in a feature's subgraph needs one. The same function can be explained differently in different features.",
      inputSchema: {
        feature: z.string().describe('The feature key'),
        node: z.string().describe("A node ID in the feature's subgraph, or a node a live proposal adds"),
        stage: z.string().describe('A stage ID from the glossary'),
        part: z.string().describe('A part ID from the glossary, listed under that stage'),
        key: z.boolean().optional(),
        note: z.string().optional().describe('Free text about this function in this feature'),
      },
    },
    ({ feature, node, ...input }) => call(() => api('PUT', `/api/features/${segment(feature)}/annotations/${segment(node)}`, input)),
  );

  server.registerTool(
    'set_title',
    {
      description: 'Sets the plain-words label a stage or part has in one feature, such as "Check the to-do is yours" for Authorize in Delete a to-do. An empty title removes it.',
      inputSchema: { feature: z.string(), term: z.string().describe('A stage or part ID'), title: z.string() },
    },
    ({ feature, term, title }) => call(() => api('PUT', `/api/features/${segment(feature)}/titles/${segment(term)}`, { title })),
  );

  // Operations

  server.registerTool(
    'show_feature',
    {
      description:
        "Opens a feature in the user's Workstation: the graph, feature details and tests. If one of its buttons is on screen in the app, it is outlined. Returns onScreen, how many were found; when it is 0, tell the user where in the app to find the feature, such as which screen and what has to happen first. When the feature needs explaining, `explainFirst` says what to do before answering.",
      inputSchema: { key: z.string() },
    },
    ({ key }) =>
      call(async () => {
        const shown = await api<Record<string, unknown>>('POST', '/api/page/show-feature', { key });
        const reminder = explainReminder(await api<ExplanationSummary>('GET', `/api/features/${segment(key)}/explanation`));
        return reminder ? { explainFirst: reminder, ...shown } : shown;
      }),
  );

  server.registerTool(
    'select',
    {
      description:
        'Saves a named group of nodes and edges in a feature, such as the outcome "Not found", or updates or removes one. Give feature and name to create; id to update; id and remove to delete.',
      inputSchema: {
        feature: z.string().optional(),
        id: z.string().optional(),
        name: z.string().optional(),
        text: z.string().optional().describe('What the group is, in plain words'),
        nodes: z.array(z.string()).optional(),
        edges: z.array(edge).optional(),
        remove: z.boolean().optional(),
      },
    },
    ({ feature, id, remove, ...fields }) =>
      call(async () => {
        if (id && remove) return api('DELETE', `/api/selections/${segment(id)}`);
        if (id) return api('PATCH', `/api/selections/${segment(id)}`, fields);
        if (!feature || !fields.name) throw new ApiFailure(400, 'To create a selection, give feature and name');
        return api('POST', `/api/features/${segment(feature)}/selections`, fields);
      }),
  );

  server.registerTool(
    'set_scope',
    {
      description:
        "Chooses the part of the graph to show the user when no feature covers the work, such as a screen that isn't built yet: the server functions it will use, and the graph's edges between them. Give no nodes to start from scratch. It is saved, opened in the user's Workstation in place of a feature, and returns its id; then propose over it with propose's scope. When a feature already covers the work, use show_feature instead.",
      inputSchema: {
        title: z.string().describe('What the work is, such as "Build the Stats screen"'),
        nodes: z.array(z.string()).optional().describe('Node IDs from the graph, such as server/src/services/todoService.ts#listTodos'),
        screen: z.string().optional().describe("The Build screen's route name, when the work is for one"),
        feature: z
          .string()
          .optional()
          .describe(
            "The key of the feature the work is about. Leave it out and the scope belongs to the feature open on the user's page, if one is. The feature stays open with these nodes as its graph: its details, tests, Story and Parts still show, and you annotate the scope's nodes under that feature.",
          ),
        alone: z.boolean().optional().describe('True for a scope that belongs to no feature, even when one is open: work no feature covers.'),
      },
    },
    ({ title, nodes, screen, feature, alone }) =>
      call(async () => {
        let scope = await api<ScopeSummary>('POST', '/api/scopes', { title, nodes: nodes ?? [], ...(screen ? { screen } : {}), ...(feature ? { feature } : {}) });
        // A scope for a question about what is on screen stays in the feature that is open there.
        const stay = !feature && !screen && !alone;
        const { feature: open, ...shown } = await api<{ feature?: string } & Record<string, unknown>>('POST', '/api/page/show-scope', { scope: scope.id, ...(stay ? { stay: true } : {}) });
        if (stay && open) scope = await api<ScopeSummary>('POST', `/api/scopes/${segment(scope.id)}/feature`, { feature: open });
        const reminder = scopeReminder(scope);
        return reminder ? { explainNext: reminder, ...scope, ...shown } : { ...scope, ...shown };
      }),
  );

  // Adapters: how Doppelgänger reads this project (vault/Specs/Adapters.md)

  server.registerTool(
    'list_adapters',
    {
      description:
        "The open project's adapters, each with whether it is working: ok, unavailable (it says it cannot read this exactly, and why), missing, failed, timeout or invalid (its output does not match the contract). Doppelgänger reads the project only through these.",
    },
    () => call(() => api('GET', '/api/adapters')),
  );

  server.registerTool(
    'run_adapter',
    {
      description:
        "Runs one of the open project's adapters now and tells you whether it worked, with counts to check against your own count of the project's code (routes, functions, actions, tables, tests). An adapter that cannot read something exactly must list it as unresolved or say it is unavailable, never approximate. If the output breaks the contract you get the problems. The project is read again through the adapter afterwards.",
      inputSchema: {
        type: z.enum(ADAPTER_TYPES).describe('Which adapter type to run'),
        args: z.array(z.string()).max(20).optional().describe('Command-line arguments for the adapter, such as ["--table", "todos", "--limit", "50"] for database-rows'),
        full: z.boolean().optional().describe('Also return the whole output. It can be large, so ask only when you need it'),
      },
    },
    ({ type, args, full }) => call(() => api('POST', `/api/adapters/${segment(type)}/run`, { args, full })),
  );

  server.registerTool(
    'log_change',
    {
      description:
        "Logs one change you made to an imported project, the only way to write the adaptation log: which adapter it is for, the files you touched (relative to the project) and one line of why. Log every change, including the adapters you write and each test file you number. A file you changed that is not logged, or logged without changing, is reported by adaptation_status.",
      inputSchema: {
        adapter: z.enum(ADAPTER_TYPES).describe('The adapter type the change is for'),
        files: z.array(z.string()).min(1).describe('The files you touched, such as ["server/test/todo.test.ts"] or [".doppelganger/adapters/routes.mjs"]'),
        reason: z.string().describe('One line: why'),
      },
    },
    ({ adapter, files, reason }) => call(() => api('POST', '/api/adaptation/log', { adapter, files, reason })),
  );

  server.registerTool(
    'propose_adaptation',
    {
      description:
        "Proposes the plan for adapting the open imported project, for the person to approve once. Give a few plain lines (at most 12), each with a summary and its details under it: for example \"Write a database adapter for Supabase\", or \"Number the 43 server tests T001 to T043\" with the files listed as details. Do not list every change. You may read the project but not change it until the person approves, and nothing is installed before then. A new proposal replaces one that is still open.",
      inputSchema: {
        lines: z
          .array(z.object({ summary: z.string().describe('One plain line'), details: z.array(z.string()).describe('What it means: the files, the counts, the commands') }))
          .min(1)
          .max(12),
      },
    },
    ({ lines }) => call(() => api('POST', '/api/adaptation/plan', { lines })),
  );

  server.registerTool(
    'install_project',
    {
      description:
        "Installs the open imported project's packages, by the install steps its Run adapter lists (each an argument list, run in a folder of the project). Only after the person approved your plan, which told them what installing runs. It runs the project's own install scripts and can take a few minutes. Answers with each step's result; if one fails, read the end of its output, fix the Run adapter, and call this again.",
    },
    () => call(() => api('POST', '/api/adaptation/install')),
  );

  server.registerTool(
    'check_tests',
    {
      description:
        "Runs all of the open imported project's own tests through its Test results adapter, to make sure your changes did not change them. Call it with \"before\" once the Test results adapter works and before you change any test (it is refused after the project has changed), and with \"after\" when you are done. A test that passes and fails on its own is noticed and left out of the comparison. Not for a project with no tests.",
      inputSchema: { when: z.enum(['before', 'after']).describe('before: the baseline, before any change to a test. after: compare with it') },
    },
    ({ when }) => call(() => api('POST', when === 'before' ? '/api/adaptation/baseline' : '/api/adaptation/verify')),
  );

  server.registerTool(
    'finish_adaptation',
    {
      description:
        "Says you are done, which tells the person. Give a few plain sentences: what each adapter reads, and what could not be read exactly and why. Refused until the plan is approved, every change is logged, nothing outside adapters and test files changed, and, for a project with tests, they have been run again with check_tests.",
      inputSchema: { summary: z.string().describe('A few plain sentences for the person, not a list of files') },
    },
    ({ summary }) => call(() => api('POST', '/api/adaptation/finish', { summary })),
  );

  server.registerTool(
    'adaptation_status',
    {
      description:
        "The plan, and the adaptation log, of the open imported project, checked against its files as they were when imported: files changed but not logged, files logged but not changed, and changed files that are not test files (the app's own code must not change). Run it before you propose.",
    },
    () => call(() => api('GET', '/api/adaptation')),
  );

  server.registerTool(
    'propose',
    {
      description:
        "Proposes a change to the graph, over a feature or over a scope from set_scope (give exactly one): nodes and edges to add or remove. It is drawn over the graph for the user, with Approve and Cancel, and never changes the graph or the code by itself. An added node's ID becomes file#name. Removing a node also removes its edges. Explain the proposal in your message. After the user approves, change the code to match it.",
      inputSchema: {
        feature: z.string().optional().describe('The feature key, from list_features'),
        scope: z.string().optional().describe('A scope id, from set_scope'),
        nodes: z.array(proposedNode).optional(),
        edges: z.array(proposedEdge).optional(),
      },
    },
    ({ feature, scope, nodes, edges }) =>
      call(async () => {
        if (!feature === !scope) throw new ApiFailure(400, 'Give a feature or a scope to propose over, not both');
        const path = feature ? `/api/features/${segment(feature)}/proposals` : `/api/scopes/${segment(scope!)}/proposals`;
        return api('POST', path, { nodes, edges });
      }),
  );

  server.registerTool(
    'cancel_proposal',
    { description: 'Withdraws a proposal that is open or approved.', inputSchema: { id: z.string() } },
    ({ id }) => call(() => api('POST', `/api/proposals/${segment(id)}/cancel`)),
  );

  return server;
}
