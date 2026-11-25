import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ApiFailure, segment, type Api } from './client';

// Build's tools, for the agent working on a project's screens (vault/Decisions/0035). A
// second MCP server beside doppelganger_util/mcp, attached to the same agent panel. Each
// tool checks its input and makes one call to the API in server/src/api/screens.ts or
// server/src/api/data.ts, which hold the rules: drawing only proposes, and the template
// writers are the only tools here that write code, for after the person has approved the change.
//
// Anything a person can draw on Build, the agent can draw too (vault/Decisions/0036): every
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
        "The open project's screens and the links between them, as the Build tab shows them. Each screen has a route name, a title, a status (proposed: drawn on Build, not in the code yet; built: the navigator registers it; gone: it was built and has left the code), what it is for and who wrote that (person: the requirement; generated: a guess), and its file when built. Links are records that one screen leads to another, made on Build or with propose_link; they are never read from the code. Also screen files the navigator doesn't use yet. And the data map: data items (kind link: passed when a screen opens; app: kept app-wide; server: loaded from the server), storage nodes, what each screen and storage node needs and provides, and the wires from a provider to what needs it.",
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
        from: z.string().optional().describe('The route name of a screen that should open it'),
      },
    },
    (input) => call(() => api('POST', '/api/screens', input)),
  );

  server.registerTool(
    'propose_link',
    {
      description: 'Records a link on Build: that one screen leads to another. Nothing is written to the code, and Build never reads links from the code, so record one whenever you add a way from one screen to another.',
      inputSchema: { from: z.string().describe('Route name of the screen with the button'), to: z.string().describe('Route name of the screen it opens') },
    },
    ({ from, to }) => call(() => api('POST', '/api/links', { from, to })),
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
  const storageKind = z.enum(['device', 'app', 'server', 'other']).describe('device: kept on the phone (secure storage, preferences); app: in memory while the app runs (context, a store); server: the project\'s server and its database');
  const side = z.enum(['needs', 'provides']).describe('needs: a pin on the left, data the node uses; provides: a pin on the right, data it hands on or keeps');

  server.registerTool(
    'propose_data_item',
    {
      description: 'Records a piece of information the app passes or keeps, at a high level, such as Session or User profile. A person can do the same on Build.',
      inputSchema: {
        name: z.string().describe('A short name a person would use: "Session", "User profile", "Todo ID"'),
        kind: dataKind,
        description: z.string().optional().describe('What it is, in one plain line'),
      },
    },
    (input) => call(() => api('POST', '/api/data', input)),
  );

  server.registerTool(
    'update_data_item',
    {
      description: "Changes a data item's name, kind or description. A new name carries its needs, provides and wires with it.",
      inputSchema: { name: z.string().describe('Its current name'), rename: z.string().optional().describe('A new name'), kind: dataKind.optional(), description: z.string().optional() },
    },
    ({ name, rename, ...rest }) => call(() => api('PATCH', `/api/data/${segment(name)}`, { ...rest, ...(rename === undefined ? {} : { name: rename }) })),
  );

  server.registerTool(
    'cancel_data_item',
    { description: 'Takes back a data item, with every need, provide and wire of it.', inputSchema: { name: z.string() } },
    ({ name }) => call(() => api('DELETE', `/api/data/${segment(name)}`)),
  );

  server.registerTool(
    'propose_storage',
    {
      description: 'Adds a storage node on Build: somewhere the app keeps data, such as Device storage, App state or Server. Its name is made from the title and never matches a screen\'s.',
      inputSchema: { title: z.string().describe('What a person sees: "Device storage"'), kind: storageKind, description: z.string().optional().describe('What it is, in one plain line') },
    },
    (input) => call(() => api('POST', '/api/storage', input)),
  );

  server.registerTool(
    'update_storage',
    {
      description: "Changes a storage node's title, kind or description. Its name stays, so its wires stay.",
      inputSchema: { name: z.string().describe('Its name, as list_screens shows it: DeviceStorage'), title: z.string().optional(), kind: storageKind.optional(), description: z.string().optional() },
    },
    ({ name, ...body }) => call(() => api('PATCH', `/api/storage/${segment(name)}`, body)),
  );

  server.registerTool(
    'cancel_storage',
    { description: 'Takes back a storage node, with everything it needs, provides and is wired to.', inputSchema: { name: z.string() } },
    ({ name }) => call(() => api('DELETE', `/api/storage/${segment(name)}`)),
  );

  server.registerTool(
    'record_data_use',
    {
      description: 'Records that a screen or storage node needs or provides a data item: a pin on its left (needs) or right (provides).',
      inputSchema: { node: z.string().describe('A screen\'s route name or a storage node\'s name'), item: z.string().describe('The data item\'s name'), side },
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
        'Draws a wire on Build: `from` provides `item` to `to`. `from` must already provide it (record_data_use). `to` is given the need if it doesn\'t have it yet, as a person dropping a wire on it does. Wire each need to whatever provides it, such as Login to Device storage for a session it saves, and Device storage to Home for the session it reads.',
      inputSchema: { item: z.string(), from: z.string().describe('The node that provides it'), to: z.string().describe('The node that needs it') },
    },
    ({ item, from, to }) => call(() => api('POST', '/api/wires', { item, from, to })),
  );

  server.registerTool(
    'unwire_data',
    { description: 'Removes a wire. What each end needs and provides stays recorded.', inputSchema: { item: z.string(), from: z.string(), to: z.string() } },
    ({ item, from, to }) => call(() => api('DELETE', `/api/wires/${segment(item)}/${segment(from)}/${segment(to)}`)),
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

  server.registerTool(
    'check_types',
    { description: "Typechecks the open project's phone app and returns each error. There is no shell, so use this after changing the app's code." },
    () => call(() => api('POST', '/api/typecheck')),
  );

  return server;
}
