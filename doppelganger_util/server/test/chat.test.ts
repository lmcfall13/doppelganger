import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ChatEvent } from '@doppelganger/extractor/schema';
import { existsSync } from 'node:fs';
import { repoRoot } from '@doppelganger/extractor';
import { createAgentRecords } from '../src/agent/agentRecords';
import { ChatBusy, createChatService, MODEL } from '../src/agent/chat';
import { agentSetups, AGENT_ROLES, type AgentRole } from '../src/agent/roles';
import { openDatabase } from '../src/store/db';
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
    // Read, Glob and Grep are tools it has, but not ones it may use without being asked about: each read is checked.
    expect(options.allowedTools).toEqual(['Skill', 'mcp__doppelganger', 'mcp__doppelganger_build']);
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

  describe('what it may read', () => {
    const KEYS = path.resolve('/home/person/.doppelganger/keys');
    const KEPT = "That folder holds the person's keys, which the agent never reads. The app and its adapters are given the keys they name.";
    const OUTSIDE = `Only files inside the app's folder (${APP}) can be read.`;

    /** Asks whether a read may go ahead: the message that refuses it, or 'allow'. `confine` is DG_AGENT_CONFINE for this chat. */
    async function reader(extra: Partial<Parameters<typeof createChatService>[0]>, confine?: string) {
      const before = process.env.DG_AGENT_CONFINE;
      if (confine === undefined) delete process.env.DG_AGENT_CONFINE;
      else process.env.DG_AGENT_CONFINE = confine;
      try {
        const { chat, calls, release } = setup(undefined, extra);
        chat.send('Hello');
        release();
        await settle();
        const canUseTool = calls[0].options.canUseTool as (name: string, input: Record<string, unknown>, extra: object) => Promise<{ behavior: string; message?: string }>;
        return async (name: string, input: Record<string, unknown>) => {
          const answer = await canUseTool(name, input, { signal: new AbortController().signal });
          return answer.behavior === 'allow' ? 'allow' : answer.message;
        };
      } finally {
        if (before === undefined) delete process.env.DG_AGENT_CONFINE;
        else process.env.DG_AGENT_CONFINE = before;
      }
    }

    it('anywhere, when nothing is kept from it', async () => {
      const read = await reader({});
      expect(await read('Read', { file_path: path.join(APP, 'server', 'src', 'app.ts') })).toBe('allow');
      expect(await read('Read', { file_path: path.resolve('/repo/AGENTS.md') })).toBe('allow');
      expect(await read('Glob', { pattern: '../../**/*.md' })).toBe('allow');
      expect(await read('Grep', { pattern: 'createApp', path: path.resolve('/repo') })).toBe('allow');
    });

    it('not a file in a folder kept from it, however the file is named', async () => {
      const read = await reader({ keptFrom: [KEYS] });
      expect(await read('Read', { file_path: path.join(KEYS, 'todo-app-1a2b3c4d.env') })).toBe(KEPT);
      expect(await read('Read', { file_path: KEYS })).toBe(KEPT);
      expect(await read('Read', { file_path: path.relative(APP, path.join(KEYS, 'todo-app-1a2b3c4d.env')) })).toBe(KEPT);
      expect(await read('Read', { file_path: `${path.dirname(KEYS)}${path.sep}other${path.sep}..${path.sep}keys${path.sep}x.env` })).toBe(KEPT);
      // A folder beside it, and the app's own files, are not kept from it.
      expect(await read('Read', { file_path: `${KEYS}-old${path.sep}notes.md` })).toBe('allow');
      expect(await read('Read', { file_path: 'server/src/app.ts' })).toBe('allow');
    });

    it('not a search in a folder kept from it', async () => {
      const read = await reader({ keptFrom: [KEYS] });
      expect(await read('Glob', { pattern: '*.env', path: KEYS })).toBe(KEPT);
      expect(await read('Glob', { pattern: `${KEYS}${path.sep}*.env` })).toBe(KEPT);
      expect(await read('Glob', { pattern: 'keys/*.env', path: path.dirname(KEYS) })).toBe(KEPT);
      expect(await read('Grep', { pattern: 'SECRET', path: KEYS })).toBe(KEPT);
      expect(await read('Grep', { pattern: 'SECRET', path: KEYS, output_mode: 'content' })).toBe(KEPT);
      // What Grep looks for is text, not a place: text that looks like a path does not move where it searches.
      expect(await read('Grep', { pattern: '/', path: KEYS })).toBe(KEPT);
      expect(await read('Grep', { pattern: '/todos/:id' })).toBe('allow');
      expect(await read('Glob', { pattern: '**/*.ts' })).toBe('allow');
    });

    it('not a search that starts above a folder kept from it, which would go into it', async () => {
      const read = await reader({ keptFrom: [KEYS] });
      const above = path.dirname(KEYS);
      expect(await read('Grep', { pattern: 'SECRET', path: above, output_mode: 'content' })).toBe(KEPT);
      expect(await read('Grep', { pattern: 'SECRET', path: path.parse(KEYS).root })).toBe(KEPT);
      expect(await read('Glob', { pattern: '**/*.env', path: above })).toBe(KEPT);
      expect(await read('Glob', { pattern: 'k*/*.env', path: above })).toBe(KEPT);
      expect(await read('Glob', { pattern: `${above}${path.sep}**` })).toBe(KEPT);
      // Reading one file above it is still fine: a file is not searched into.
      expect(await read('Read', { file_path: path.join(above, 'notes.md') })).toBe('allow');
    });

    it('only the app folder, its plugins and the folders named, when it is told to stay in', async () => {
      const extra = path.resolve('/repo/vault');
      const read = await reader({ readOnlyIn: [extra] });
      expect(await read('Read', { file_path: path.join(APP, 'server', 'src', 'app.ts') })).toBe('allow');
      expect(await read('Read', { file_path: 'mobile/App.tsx' })).toBe('allow');
      expect(await read('Read', { file_path: path.join('/repo/plugin', 'skills', 'doppelganger', 'SKILL.md') })).toBe('allow');
      expect(await read('Read', { file_path: path.join(extra, 'Specs', 'Adapters.md') })).toBe('allow');
      expect(await read('Glob', { pattern: '**/*.ts' })).toBe('allow');
      expect(await read('Grep', { pattern: 'createApp', path: 'server' })).toBe('allow');
      expect(await read('Grep', { pattern: '/todos/:id' })).toBe('allow');

      expect(await read('Read', { file_path: path.resolve('/repo/AGENTS.md') })).toBe(OUTSIDE);
      expect(await read('Read', { file_path: '../other-app/server/src/app.ts' })).toBe(OUTSIDE);
      expect(await read('Read', { file_path: `${APP}-copy${path.sep}a.ts` })).toBe(OUTSIDE);
      expect(await read('Glob', { pattern: '../**/*.ts' })).toBe(OUTSIDE);
      expect(await read('Glob', { pattern: '*.md', path: path.resolve('/repo') })).toBe(OUTSIDE);
      expect(await read('Grep', { pattern: 'createApp', path: path.resolve('/repo') })).toBe(OUTSIDE);
    });

    it('never a folder kept from it, even inside a folder it may read', async () => {
      const read = await reader({ readOnlyIn: [path.dirname(KEYS)], keptFrom: [KEYS] });
      expect(await read('Read', { file_path: path.join(path.dirname(KEYS), 'notes.md') })).toBe('allow');
      expect(await read('Read', { file_path: path.join(KEYS, 'todo-app-1a2b3c4d.env') })).toBe(KEPT);
    });

    it('DG_AGENT_CONFINE keeps it in the app folder and its plugins, with no other folders', async () => {
      const read = await reader({}, '1');
      expect(await read('Read', { file_path: 'server/src/app.ts' })).toBe('allow');
      expect(await read('Read', { file_path: path.join('/repo/plugin', 'skills', 'doppelganger', 'SKILL.md') })).toBe('allow');
      expect(await read('Read', { file_path: path.resolve('/repo/AGENTS.md') })).toBe(OUTSIDE);
      expect(await read('Grep', { pattern: 'x', path: path.resolve('/repo') })).toBe(OUTSIDE);
    });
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

describe('the three agents (0040)', () => {
  const setups = agentSetups('/repo/server');
  function agent(role: AgentRole, extra: Partial<Parameters<typeof createChatService>[0]> = {}) {
    const calls: { options: Record<string, unknown> }[] = [];
    const chat = createChatService({
      appRoot: APP,
      pluginDir: '/repo/plugin',
      setup: setups[role],
      mcpEntry: 'm',
      apiUrl: 'u',
      emit: () => {},
      log: () => {},
      ...extra,
      sdk: {
        query: ((params: { options: Record<string, unknown> }) => {
          calls.push(params);
          return Object.assign((async function* () { yield init; yield result(); })(), { interrupt: async () => undefined });
        }) as never,
        listSessions: (async () => [
          { sessionId: 'mine', summary: 'Mine', lastModified: 2 },
          { sessionId: 'theirs', summary: 'Theirs', lastModified: 1 },
        ]) as never,
        getSessionMessages: (async () => []) as never,
      },
    });
    return { chat, calls };
  }
  const settle = () => new Promise((resolve) => setTimeout(resolve, 10));
  async function decider(role: AgentRole, extra: Partial<Parameters<typeof createChatService>[0]> = {}) {
    const { chat, calls } = agent(role, extra);
    chat.send('Hello');
    await settle();
    const canUseTool = calls[0].options.canUseTool as (name: string, input: Record<string, unknown>, extra: object) => Promise<{ behavior: string; message?: string }>;
    return { calls, decide: (name: string, input: Record<string, unknown> = {}) => canUseTool(name, input, { signal: new AbortController().signal }) };
  }

  it("loads each agent's own plugin and skills", async () => {
    const { calls } = await decider('design');
    expect(calls[0].options).toMatchObject({
      plugins: [{ type: 'local', path: path.join('/repo/server', 'design-plugin'), skipMcpDiscovery: true }],
      skills: ['doppelganger-design:mobile-design', 'doppelganger-design:frontend-design'],
    });
    expect((calls[0].options.systemPrompt as { append: string }).append).toContain('Design agent');
    expect(setups.build.skills).toEqual(['doppelganger:doppelganger']);
    expect(setups.test.skills).toEqual(['doppelganger-test:contract-tests']);
  });

  it('has every plugin and skill it names, on disk', () => {
    const real = agentSetups(path.join(repoRoot, 'doppelganger_util', 'server'));
    for (const role of AGENT_ROLES) {
      for (const dir of real[role].plugins) expect(existsSync(path.join(dir, '.claude-plugin', 'plugin.json'))).toBe(true);
      for (const skill of real[role].skills) expect(existsSync(path.join(real[role].plugins[0], 'skills', skill.split(':')[1], 'SKILL.md'))).toBe(true);
    }
  });

  it('lets the Design agent change only the phone app and shared types, and not propose server changes', async () => {
    const edits: string[] = [];
    const { decide } = await decider('design', { onEdit: (file) => edits.push(file) });
    expect((await decide('Write', { file_path: path.join(APP, 'mobile', 'src', 'theme.ts') })).behavior).toBe('allow');
    expect((await decide('Edit', { file_path: 'shared/src/types.ts' })).behavior).toBe('allow');
    const server = await decide('Edit', { file_path: path.join(APP, 'server', 'src', 'app.ts') });
    expect(server.behavior).toBe('deny');
    expect(server.message).toContain('Build agent');
    expect(server.message).toContain('fake.ts');
    expect((await decide('Edit', { file_path: 'mobile/node_modules/x/index.js' })).behavior).toBe('deny');
    expect((await decide('mcp__doppelganger__propose')).behavior).toBe('deny');
    expect((await decide('mcp__doppelganger_build__draft_brief')).behavior).toBe('allow');
    expect(edits).toEqual(['mobile/src/theme.ts', 'shared/src/types.ts']);
  });

  it('lets the Test agent change only tests', async () => {
    const { decide } = await decider('test');
    expect((await decide('Write', { file_path: 'server/test/briefs.test.ts' })).behavior).toBe('allow');
    expect((await decide('Write', { file_path: 'mobile/src/screens/Todo.test.tsx' })).behavior).toBe('allow');
    expect((await decide('Edit', { file_path: 'server/src/app.ts' })).behavior).toBe('deny');
    expect((await decide('mcp__doppelganger__propose')).behavior).toBe('deny');
    expect((await decide('mcp__doppelganger__run_tests')).behavior).toBe('allow');
  });

  it('lets the Build agent change the whole app, but not draft briefs', async () => {
    const { decide } = await decider('build');
    expect((await decide('Edit', { file_path: 'server/src/app.ts' })).behavior).toBe('allow');
    expect((await decide('mcp__doppelganger__propose')).behavior).toBe('allow');
    expect((await decide('mcp__doppelganger_build__draft_brief')).behavior).toBe('deny');
  });

  it("keeps each agent's conversations apart; one from before the split is the Build agent's", async () => {
    const records = createAgentRecords(openDatabase(':memory:'), 'todo-app');
    records.remember('design', 'mine');
    const design = agent('design', { owns: (session) => records.owns('design', session), onSession: (session) => records.remember('design', session) });
    expect((await design.chat.sessions()).map((session) => session.id)).toEqual(['mine']);
    const build = agent('build', { owns: (session) => records.owns('build', session) });
    expect((await build.chat.sessions()).map((session) => session.id)).toEqual(['theirs']);
    design.chat.send('Hello');
    await settle();
    expect(records.roleOf(S)).toBe('design');
  });

  it('remembers the files an agent changed, each once', () => {
    const records = createAgentRecords(openDatabase(':memory:'), 'todo-app');
    records.edited('design', 'mobile/src/a.tsx');
    records.edited('design', 'mobile/src/a.tsx');
    records.edited('build', 'server/src/b.ts');
    expect(records.editsSince('design', '')).toEqual(['mobile/src/a.tsx']);
    expect(records.editsSince('design', '9999')).toEqual([]);
  });
});
