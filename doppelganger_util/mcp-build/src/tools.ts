import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { ApiFailure, segment, type Api } from './client';

// Build's tools, for the agent working on a project's screens (vault/Decisions/0035). A
// second MCP server beside doppelganger_util/mcp, attached to the same agent panel. Each
// tool checks its input and makes one call to the API in server/src/api/screens.ts, which
// holds the rules: drawing only proposes, and the template writers are the only tools here
// that write code, for after the person has approved the change.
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
        "The open project's screens and the links between them, as the Build tab shows them. Each screen has a route name, a title, a status (proposed: drawn on Build, not in the code yet; built: the navigator registers it; gone: it was built and has left the code), what it is for and who wrote that (person: the requirement; generated: a guess), and its file when built. Links are records that one screen leads to another, made on Build or with propose_link; they are never read from the code. Also screen files the navigator doesn't use yet.",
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
    'cancel_screen',
    { description: 'Takes back a proposed screen and the links recorded to and from it. Built screens are in the code: change the code instead.', inputSchema: { name: z.string() } },
    ({ name }) => call(() => api('DELETE', `/api/screens/${segment(name)}`)),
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
    'check_types',
    { description: "Typechecks the open project's phone app and returns each error. There is no shell, so use this after changing the app's code." },
    () => call(() => api('POST', '/api/typecheck')),
  );

  return server;
}
