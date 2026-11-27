import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChatEvent } from '@doppelganger/extractor/schema';
import { ChatBusy, createChatService, MODEL } from '../src/agent/chat';
import { fromSdkMessage, fromSessionMessages, toolName } from '../src/agent/messages';

// The agent panel's chat, with the Agent SDK replaced by a script so no model runs.

const APP = path.resolve('/repo/projects/todo-app');
const S = 'session-1';

const init = { type: 'system', subtype: 'init', session_id: S, parent_tool_use_id: null };
const delta = (text: string) => ({ type: 'stream_event', session_id: S, parent_tool_use_id: null, event: { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text } } });
const assistant = (...content: object[]) => ({ type: 'assistant', session_id: S, parent_tool_use_id: null, message: { id: 'm1', role: 'assistant', content } });
const result = (over: object = {}) => ({ type: 'result', subtype: 'success', is_error: false, session_id: S, result: 'Done', ...over });

describe('reading the Agent SDK stream', () => {
  it('turns the init, text deltas, text and tool blocks, and the result into chat events', () => {
    const events = [
      init,
      delta('Look'),
      assistant({ type: 'text', text: 'Looking at the feature.' }, { type: 'tool_use', name: 'mcp__doppelganger__annotate', input: { feature: 'f', node: 'server/src/services/todoService.ts#deleteTodo' } }),
      assistant({ type: 'tool_use', name: 'Edit', input: { file_path: path.join(APP, 'server', 'src', 'app.ts') } }),
      result(),
    ].flatMap((message) => fromSdkMessage(message, APP));
    expect(events).toEqual([
      { type: 'session', session: S },
      { type: 'delta', session: S, text: 'Look' },
      { type: 'part', session: S, part: { kind: 'text', text: 'Looking at the feature.' } },
      { type: 'part', session: S, part: { kind: 'tool', name: 'annotate', summary: 'deleteTodo' } },
      { type: 'part', session: S, part: { kind: 'tool', name: 'Edit', summary: 'server/src/app.ts' } },
      { type: 'done', session: S },
    ]);
  });

  it("leaves out a subagent's messages, thinking, and messages it doesn't draw", () => {
    expect(fromSdkMessage({ ...assistant({ type: 'text', text: 'x' }), parent_tool_use_id: 'tool-1' }, APP)).toEqual([]);
    expect(fromSdkMessage(assistant({ type: 'thinking', thinking: '' }), APP)).toEqual([]);
    expect(fromSdkMessage({ type: 'system', subtype: 'status', session_id: S }, APP)).toEqual([]);
  });

  it('reports a failed turn with its reason', () => {
    expect(fromSdkMessage(result({ subtype: 'error_max_turns', is_error: true, errors: ['Reached the turn limit'] }), APP)).toEqual([{ type: 'done', session: S, error: 'Reached the turn limit' }]);
  });

  it('reads MCP tool names plainly', () => {
    expect(toolName('mcp__doppelganger__show_feature')).toBe('show_feature');
    expect(toolName('Read')).toBe('Read');
  });
});

describe('reading a past conversation', () => {
  it('keeps what the user wrote and what the agent wrote or used, and drops tool results', () => {
    const turns = fromSessionMessages(
      [
        { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: 'Explain Delete a to-do' } },
        { type: 'assistant', parent_tool_use_id: null, message: { role: 'assistant', content: [{ type: 'tool_use', name: 'mcp__doppelganger__get_feature', input: { key: 'k' } }] } },
        { type: 'user', parent_tool_use_id: null, message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't', content: '{}' }] } },
        { type: 'assistant', parent_tool_use_id: null, message: { role: 'assistant', content: [{ type: 'text', text: 'It has three stages.' }] } },
      ],
      APP,
    );
    expect(turns).toEqual([
      { role: 'user', parts: [{ kind: 'text', text: 'Explain Delete a to-do' }] },
      { role: 'assistant', parts: [{ kind: 'tool', name: 'get_feature', summary: 'k' }, { kind: 'text', text: 'It has three stages.' }] },
    ]);
  });
});

describe('the chat service', () => {
  function setup(script: object[] = [init, assistant({ type: 'text', text: 'Hi' }), result()], extra: Partial<Parameters<typeof createChatService>[0]> = {}) {
    const events: ChatEvent[] = [];
    const calls: { prompt: unknown; options: Record<string, unknown> }[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const chat = createChatService({
      appRoot: APP,
      pluginDir: '/repo/plugin',
      mcpEntry: '/repo/mcp/src/index.ts',
      buildMcpEntry: '/repo/mcp-build/src/index.ts',
      apiUrl: 'http://127.0.0.1:4000',
      emit: (event) => events.push(event),
      log: () => {},
      ...extra,
      sdk: {
        query: ((params: { prompt: unknown; options: Record<string, unknown> }) => {
          calls.push(params);
          const run = (async function* () {
            await gate;
            for (const message of script) yield message;
          })();
          return Object.assign(run, { interrupt: async () => undefined });
        }) as never,
        listSessions: (async () => [
          { sessionId: 'old', summary: 'Older chat', lastModified: 1 },
          { sessionId: 'new', summary: 'Newer chat', customTitle: 'Explain Delete', lastModified: 2 },
        ]) as never,
        getSessionMessages: (async () => []) as never,
      },
    });
    return { chat, events, calls, release };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));

  it('streams a turn, refusing a second message until it is done', async () => {
    const { chat, events, calls, release } = setup();
    chat.send('Hello');
    expect(chat.running()).toBe(true);
    expect(() => chat.send('Again')).toThrow(ChatBusy);
    release();
    await settle();
    expect(chat.running()).toBe(false);
    expect(events).toEqual([
      { type: 'start', session: null, text: 'Hello' },
      { type: 'session', session: S },
      { type: 'part', session: S, part: { kind: 'text', text: 'Hi' } },
      { type: 'done', session: S },
    ]);
    expect(calls[0].prompt).toBe('Hello');
  });

  it('runs Claude Code in the app folder with the skill, the MCP server, no shell and no settings files', async () => {
    const { chat, calls, release } = setup();
    chat.send('Hello', 'old-session');
    release();
    await settle();
    const options = calls[0].options;
    expect(options).toMatchObject({
      cwd: APP,
      model: MODEL,
      resume: 'old-session',
      settingSources: [],
      plugins: [{ type: 'local', path: '/repo/plugin', skipMcpDiscovery: true }],
      skills: ['doppelganger:doppelganger'],
      tools: ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Skill'],
      disallowedTools: ['Bash', 'WebFetch', 'WebSearch'],
    });
    const mcp = (options.mcpServers as Record<string, { args: string[]; env: Record<string, string> }>).doppelganger;
    expect(mcp.args.at(-1)).toBe('/repo/mcp/src/index.ts');
    expect(mcp.env.DG_URL).toBe('http://127.0.0.1:4000');
    // Build's tools are a second server, started the same way.
    const build = (options.mcpServers as Record<string, { args: string[]; env: Record<string, string> }>).doppelganger_build;
    expect(build.args.at(-1)).toBe('/repo/mcp-build/src/index.ts');
    expect(build.env.DG_URL).toBe('http://127.0.0.1:4000');
    expect(options.allowedTools).toContain('mcp__doppelganger_build');
  });

  it('allows edits inside the app folder only, and no other tools', async () => {
    const { chat, calls, release } = setup();
    chat.send('Hello');
    release();
    await settle();
    const canUseTool = calls[0].options.canUseTool as (name: string, input: Record<string, unknown>, extra: object) => Promise<{ behavior: string }>;
    const decide = async (name: string, input: Record<string, unknown> = {}) => (await canUseTool(name, input, { signal: new AbortController().signal })).behavior;
    expect(await decide('Edit', { file_path: path.join(APP, 'server', 'src', 'app.ts') })).toBe('allow');
    expect(await decide('Write', { file_path: 'mobile/src/new.ts' })).toBe('allow');
    expect(await decide('Edit', { file_path: path.resolve('/repo/AGENTS.md') })).toBe('deny');
    expect(await decide('Write', { file_path: '../../outside.ts' })).toBe('deny');
    expect(await decide('Bash', { command: 'ls' })).toBe('deny');
    expect(await decide('mcp__doppelganger__run_tests')).toBe('allow');
    expect(await decide('mcp__doppelganger_build__create_screen')).toBe('allow');
    expect(await decide('mcp__other__anything')).toBe('deny');
  });

  it('loads only the doppelganger skill, unless told to load more', async () => {
    const plain = setup();
    plain.chat.send('Hello');
    plain.release();
    await settle();
    expect(plain.calls[0].options.skills).toEqual(['doppelganger:doppelganger']);

    const adapting = setup(undefined, { skills: ['doppelganger:doppelganger', 'doppelganger:adapt'] });
    adapting.chat.send('Hello');
    adapting.release();
    await settle();
    expect(adapting.calls[0].options.skills).toEqual(['doppelganger:doppelganger', 'doppelganger:adapt']);
  });

  it('applies a rule about which files may be changed, on top of the app folder', async () => {
    const mayEdit = (file: string) => (file.endsWith('app.ts') ? 'app.ts is part of the app' : null);
    const { chat, calls, release } = setup(undefined, { mayEdit });
    chat.send('Hello');
    release();
    await settle();
    const canUseTool = calls[0].options.canUseTool as (name: string, input: Record<string, unknown>, extra: object) => Promise<{ behavior: string; message?: string }>;
    const ask = (name: string, input: Record<string, unknown>) => canUseTool(name, input, { signal: new AbortController().signal });
    expect(await ask('Edit', { file_path: path.join(APP, 'server', 'src', 'app.ts') })).toMatchObject({ behavior: 'deny', message: 'app.ts is part of the app' });
    expect(await ask('Write', { file_path: path.join(APP, '.doppelganger', 'adapters', 'a.mjs') })).toMatchObject({ behavior: 'allow' });
    // The rule can't widen what the app folder allows.
    expect(await ask('Write', { file_path: '../../outside.ts' })).toMatchObject({ behavior: 'deny' });
  });

  it('ends the turn with the error when the agent fails', async () => {
    const events: ChatEvent[] = [];
    const chat = createChatService({
      appRoot: APP, pluginDir: 'p', mcpEntry: 'm', apiUrl: 'u', emit: (e) => events.push(e), log: () => {},
      sdk: {
        query: (() => Object.assign((async function* () { throw new Error('Not logged in'); })(), { interrupt: async () => undefined })) as never,
        listSessions: (async () => []) as never,
        getSessionMessages: (async () => []) as never,
      },
    });
    chat.send('Hello');
    await settle();
    expect(events.at(-1)).toEqual({ type: 'done', session: null, error: 'Not logged in' });
    expect(chat.running()).toBe(false);
  });

  it('lists past conversations newest first, by their title', async () => {
    const { chat } = setup();
    expect(await chat.sessions()).toEqual([
      { id: 'new', title: 'Explain Delete', updated: 2 },
      { id: 'old', title: 'Older chat', updated: 1 },
    ]);
  });
});
