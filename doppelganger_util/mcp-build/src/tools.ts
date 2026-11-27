import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ApiFailure, segment, type Api } from './client';

// Build's tools, for the agent working on a project's screens (vault/Decisions/0035). A
// second MCP server beside doppelganger_util/mcp, attached to the same agent panel. Each
// tool checks its input and makes one call to the API in server/src/api/screens.ts or
// server/src/api/data.ts, which hold the rules: drawing only proposes, and the template
// writers are the only tools here that write code, for after the person has approved the change.
//
// Anything a person can draw on Build, the agent can draw too (vault/Decisions/0037): every
// write route the page uses has a tool here, and test/tools.test.ts checks that it does.
//
// Owned by Luke once it is in (the review on PR #8).

export function createBuildServer(api: Api): McpServer {
  const server = new McpServer({ name: 'doppelganger-build', version: '0.0.0' });

  const result = (value: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }] });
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
    'list_screens',
    {
      description:
        "The open project's screens and the links between them, as the Build tab shows them. Each screen has a route name, a title, a status (proposed: drawn on Build, not in the code yet; built: the navigator registers it; gone: it was built and has left the code), what it is for and who wrote that (person: the requirement; generated: a guess), and its file when built. Links are records that one screen leads to another, made on Build or with propose_link; they are never read from the code. Also screen files the navigator doesn't use yet. And the data map: data items (kind link: passed when a screen opens; app: kept app-wide; server: loaded from the server), what each screen needs and provides, and the wires from the screen that provides an item to each screen that needs it.",
    },
    () => call(() => api('GET', '/api/screens')),
  );

  // Propose: only rows in Doppelgänger's database, no code.

  server.registerTool(
    'propose_screen',
    {
      description: 'Draws a new screen on Build, as a person can. It is proposed, and nothing is written to the code. `from` also records a link to it from that screen.',
      inputSchema: {
        title: z.string().describe('What a person sees, such as "Habit details". The route name is made from it: HabitDetails'),
        description: z.string().optional().describe('What a person uses the screen for, in one plain sentence'),
        designNotes: z.string().optional().describe('How the person said it should look and feel, if they did'),
        from: z.string().optional().describe('The route name of a screen that should open it'),
      },
    },
    (input) => call(() => api('POST', '/api/screens', input)),
  );

  server.registerTool(
    'propose_link',
    {
      description: 'Records a link on Build: that one screen leads to another. Nothing is written to the code, and Build never reads links from the code, so record one whenever you add a way from one screen to another.',
      inputSchema: {
        from: z.string().describe('Route name of the screen with the button'),
        to: z.string().describe('Route name of the screen it opens'),
        how: z.string().optional().describe('The control on `from` that opens `to`, and where: "a See details row on each habit"'),
      },
    },
    (input) => call(() => api('POST', '/api/links', input)),
  );

  server.registerTool(
    'suggest_link',
    {
      description:
        "Suggests a way to get to a screen, for the person to accept or dismiss on the Design tab: which screen opens it, and with what control. Use it for navigation you think of yourself; use propose_link only for a link the person asked for. Refused where a link is already recorded.",
      inputSchema: {
        from: z.string().describe('Route name of the screen with the control'),
        to: z.string().describe('Route name of the screen it opens'),
        how: z.string().describe('The control and where it sits on `from`: "an Add button in the header", "a row in the friends list", "a tab at the bottom"'),
      },
    },
    (input) => call(() => api('POST', '/api/links', { ...input, by: 'agent' })),
  );

  server.registerTool(
    'describe_link',
    {
      description: 'Changes how one of your suggested links opens its screen. A link the person recorded or accepted is theirs: suggest a change in your reply instead.',
      inputSchema: { from: z.string(), to: z.string(), how: z.string().describe('The control and where it sits') },
    },
    ({ from, to, how }) => call(() => api('PATCH', `/api/links/${segment(from)}/${segment(to)}`, { how, by: 'agent' })),
  );

  server.registerTool(
    'describe_screen',
    {
      description:
        "Says what a screen is for, as your guess (shown as written by the agent). Refused when a person has written one: theirs is the requirement, so work to it instead.",
      inputSchema: { name: z.string().describe('The route name'), description: z.string().describe('What a person uses it for, in one plain sentence') },
    },
    ({ name, description }) => call(() => api('PATCH', `/api/screens/${segment(name)}`, { description, from: 'generated' })),
  );

  server.registerTool(
    'rename_screen',
    {
      description: "Renames a proposed screen, as a person can on Build. Its route name stays. A built screen's title is in its code: change the code instead.",
      inputSchema: { name: z.string().describe('The route name'), title: z.string().describe('The new title') },
    },
    ({ name, title }) => call(() => api('PATCH', `/api/screens/${segment(name)}`, { title })),
  );

  server.registerTool(
    'cancel_link',
    {
      description: "Removes the record that one screen leads to another. The code isn't changed: if the button exists, the code still has it.",
      inputSchema: { from: z.string().describe('Route name of the screen with the button'), to: z.string().describe('Route name of the screen it opens') },
    },
    ({ from, to }) => call(() => api('DELETE', `/api/links/${segment(from)}/${segment(to)}`)),
  );

  server.registerTool(
    'cancel_screen',
    { description: 'Takes back a proposed screen and the links recorded to and from it. Built screens are in the code: change the code instead.', inputSchema: { name: z.string() } },
    ({ name }) => call(() => api('DELETE', `/api/screens/${segment(name)}`)),
  );

  // Data: what moves between the screens. Only records, no code. Keep them true to the code
  // you write, so a person sees on Build what each screen passes, keeps and reads.

  const dataKind = z.enum(['link', 'app', 'server']).describe('link: passed when one screen opens another; app: kept app-wide (a session, settings); server: loaded from the server');
  const area = z
    .enum(['gate', 'scope', 'none'])
    .describe("An area on Build's map round the screens that need this item. gate: they can't be shown unless the condition holds (signed in, has paid, is an admin); scope: they all work inside one chosen thing (a workspace, a chat, an order). none: no area. Only app or server items can be areas")
    .optional();
  const condition = z.string().describe('For a gate or scope, what must be true in a few words: "signed in", "a workspace is chosen"').optional();
  const side = z.enum(['needs', 'provides']).describe('needs: data the screen uses; provides: data it hands on or keeps');

  server.registerTool(
    'propose_data_item',
    {
      description: 'Records a piece of information the app passes or keeps, at a high level, such as Session or User profile. A person can do the same on Build.',
      inputSchema: {
        name: z.string().describe('A short name a person would use: "Session", "User profile", "Todo ID"'),
        kind: dataKind,
        description: z.string().optional().describe('What it is, in one plain line'),
        area,
        condition,
      },
    },
    (input) => call(() => api('POST', '/api/data', input)),
  );

  server.registerTool(
    'update_data_item',
    {
      description: "Changes a data item's name, kind or description, or makes it a gate or scope on Build's map. A new name carries its needs, provides and wires with it.",
      inputSchema: { name: z.string().describe('Its current name'), rename: z.string().optional().describe('A new name'), kind: dataKind.optional(), description: z.string().optional(), area, condition },
    },
    ({ name, rename, ...rest }) => call(() => api('PATCH', `/api/data/${segment(name)}`, { ...rest, ...(rename === undefined ? {} : { name: rename }) })),
  );

  server.registerTool(
    'cancel_data_item',
    { description: 'Takes back a data item, with every need, provide and wire of it.', inputSchema: { name: z.string() } },
    ({ name }) => call(() => api('DELETE', `/api/data/${segment(name)}`)),
  );

  server.registerTool(
    'record_data_use',
    {
      description: "Records that a screen needs or provides a data item. Build shows it in the screen's inspector, under Data.",
      inputSchema: { node: z.string().describe("The screen's route name"), item: z.string().describe("The data item's name"), side },
    },
    ({ node, item, side: which }) => call(() => api('POST', '/api/uses', { node, item, side: which })),
  );

  server.registerTool(
    'remove_data_use',
    { description: 'Takes back a need or a provide, and the wires that ran to or from it.', inputSchema: { node: z.string(), item: z.string(), side } },
    ({ node, item, side: which }) => call(() => api('DELETE', `/api/uses/${segment(node)}/${which}/${segment(item)}`)),
  );

  server.registerTool(
    'wire_data',
    {
      description:
        'Draws a wire on Build: the screen `from` provides `item` to the screen `to`. `from` must already provide it (record_data_use). `to` is given the need if it doesn\'t have it yet, as a person dropping a wire on it does. Wire each need to the screen that provides it, such as Log in to Home for the session Home reads.',
      inputSchema: { item: z.string(), from: z.string().describe('The screen that provides it'), to: z.string().describe('The screen that needs it') },
    },
    ({ item, from, to }) => call(() => api('POST', '/api/wires', { item, from, to })),
  );

  server.registerTool(
    'unwire_data',
    { description: 'Removes a wire. What each end needs and provides stays recorded.', inputSchema: { item: z.string(), from: z.string(), to: z.string() } },
    ({ item, from, to }) => call(() => api('DELETE', `/api/wires/${segment(item)}/${segment(from)}/${segment(to)}`)),
  );

  // Annotations: boxes, comments and sketches drawn on a screen in Build's phone, each saying
  // what should change there. list_screens returns them, with their status (open, addressed,
  // resolved). Only a person resolves one.

  server.registerTool(
    'add_annotation',
    {
      description:
        "Leaves a note on a screen in Build's phone, as a person can: a comment pinned to a spot, or a box where something should go. Positions are fractions of the screen from its top left (0 to 1). Use it to ask the person something about a part of the screen, or to mark where you plan to put an element.",
      inputSchema: {
        screen: z.string().describe('The route name of the screen'),
        kind: z.enum(['comment', 'box']),
        x: z.number().min(0).max(1).describe('From the left, 0 to 1'),
        y: z.number().min(0).max(1).describe('From the top, 0 to 1'),
        w: z.number().min(0).max(1).optional().describe("A box's width, 0 to 1"),
        h: z.number().min(0).max(1).optional().describe("A box's height, 0 to 1"),
        text: z.string().describe('What the note says'),
      },
    },
    (input) => call(() => api('POST', '/api/annotations', { ...input, from: 'agent' })),
  );

  server.registerTool(
    'mark_annotation_addressed',
    {
      description:
        'Marks an annotation addressed once you have made the change it asks for, and says in reply what you changed. The person then resolves it, or opens it again. You cannot resolve one, or change what a person wrote.',
      inputSchema: { id: z.string().describe('The annotation, such as a3'), reply: z.string().describe('What you changed, in one or two plain sentences') },
    },
    ({ id, reply }) => call(() => api('PATCH', `/api/annotations/${segment(id)}`, { status: 'addressed', reply, from: 'agent' })),
  );

  server.registerTool(
    'remove_annotation',
    { description: 'Removes an annotation you made. A person\'s annotations are kept until the person removes them.', inputSchema: { id: z.string() } },
    ({ id }) => call(() => api('DELETE', `/api/annotations/${segment(id)}?from=agent`)),
  );

  // Write code: only after the person has approved the change.

  server.registerTool(
    'create_screen',
    {
      description:
        "Writes a screen into the code from Doppelgänger's template, after the person has approved the change: mobile/src/screens/<Name>Screen.tsx, registered as a <Stack.Screen> in mobile/src/navigation/RootNavigator.tsx and in RootStackParamList. For a proposed screen, give its route name and it uses the title drawn on Build; Build then shows it as built. Then implement the screen in its file.",
      inputSchema: {
        name: z.string().describe('The route name, such as HabitDetails'),
        title: z.string().optional().describe("Only for a screen that isn't proposed: its title"),
        beside: z.string().optional().describe('A screen to register it next to, such as the one that opens it, so it is there in the same state (logged in, say)'),
      },
    },
    ({ name, ...body }) => call(() => api('POST', `/api/screens/${segment(name)}/create`, body)),
  );

  server.registerTool(
    'add_link',
    {
      description:
        "Writes a button into the code, after the person has approved the change: on `from`, one that opens `to` with navigation.navigate. It goes above the template's marker line, or at the end of the screen's outermost element. Refused, with the reason, when `from` doesn't take navigation.",
      inputSchema: { from: z.string(), to: z.string() },
    },
    ({ from, to }) => call(() => api('POST', '/api/links/write', { from, to })),
  );

  server.registerTool(
    'list_screen_file',
    {
      description:
        "Registers a screen file the navigator doesn't use yet (list_screens shows them as unlisted), as a person can from Build: it is added as a <Stack.Screen>, and Build shows it as built. Its code isn't changed.",
      inputSchema: { name: z.string().describe('Its route name, as list_screens shows it') },
    },
    ({ name }) => call(() => api('POST', `/api/screens/${segment(name)}/list`)),
  );

  // Design briefs (vault/Decisions/0040): the Design agent drafts one; after the person hands it
  // off, the Build and Test agents move it on.
  const contractRoute = z.object({
    route: z.string().describe("As the fake is keyed in mobile/src/api/fake.ts: 'GET /todos', 'PATCH /todos/:id'"),
    takes: z.string().optional().describe('What it takes: the body fields and URL parameters'),
    returns: z.string().optional().describe('What it returns: its fields and their types, a list or one record'),
    why: z.string().optional().describe('Which screen needs it, for what'),
  });

  server.registerTool(
    'list_briefs',
    {
      description:
        "Lists the design briefs, with their status, screens, contract and the files the Design agent changed, and the fake routes in mobile/src/api/fake.ts that no server route answers yet.",
    },
    () => call(() => api('GET', '/api/briefs')),
  );

  server.registerTool(
    'draft_brief',
    {
      description:
        "Drafts a design brief once a design is ready, for the person to hand to the Build agent with Ready to build. Say what the design is, the screens it covers, and for each fake route no server route answers yet, what it takes and returns and why. The contract itself is worked out from fake.ts when the person hands it off.",
      inputSchema: {
        title: z.string().describe('A short name for the design: "Adding and editing to-dos"'),
        summary: z.string().optional().describe('What the design does, in a line or two'),
        screens: z.array(z.string()).optional().describe('The route names of the screens it covers'),
        routes: z.array(contractRoute).optional(),
        limits: z.string().optional().describe("What you couldn't do on the frontend alone"),
      },
    },
    (input) => call(() => api('POST', '/api/briefs', input)),
  );

  server.registerTool(
    'update_brief',
    {
      description: 'Changes a design brief that is still a draft, or was sent back for design.',
      inputSchema: {
        id: z.string().describe('The brief, such as b1'),
        title: z.string().optional(),
        summary: z.string().optional(),
        screens: z.array(z.string()).optional(),
        routes: z.array(contractRoute).optional(),
        limits: z.string().optional(),
      },
    },
    ({ id, ...patch }) => call(() => api('PATCH', `/api/briefs/${segment(id)}`, patch)),
  );

  server.registerTool(
    'cancel_brief',
    { description: 'Takes back a draft design brief.', inputSchema: { id: z.string() } },
    ({ id }) => call(() => api('DELETE', `/api/briefs/${segment(id)}`)),
  );

  server.registerTool(
    'set_brief_status',
    {
      description:
        "Moves a design brief on. The Build agent: testing once it's built and its tests pass, or needs_design (with a note, after adding an annotation) when the design can't work as drawn. The Test agent: done when the contract tests pass, or building with a note saying what the code does wrong.",
      inputSchema: {
        id: z.string(),
        status: z.enum(['building', 'needs_design', 'testing', 'done']),
        note: z.string().optional().describe('Why, in a line; needed for needs_design'),
      },
    },
    ({ id, ...body }) => call(() => api('POST', `/api/briefs/${segment(id)}/status`, body)),
  );

  server.registerTool(
    'check_types',
    { description: "Typechecks the open project's phone app and returns each error. There is no shell, so use this after changing the app's code." },
    () => call(() => api('POST', '/api/typecheck')),
  );

  return server;
}
