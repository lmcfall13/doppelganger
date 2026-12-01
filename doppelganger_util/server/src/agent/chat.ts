import os from 'node:os';
import path from 'node:path';
import { getSessionMessages, listSessions, query, type CanUseTool, type HookCallback, type Options } from '@anthropic-ai/claude-agent-sdk';
import type { ChatEvent, ChatSession, ChatTurn } from '@doppelganger/extractor/schema';
import { fromSdkMessage, fromSessionMessages } from './messages';
import type { AgentSetup } from './roles';

// An agent panel's chat: Claude Code, run through the Claude Agent SDK in the open
// project's folder, with one agent's skills (roles.ts: Design, Build or Test,
// vault/Decisions/0040) and Doppelganger's two MCP servers attached: the graph's
// (doppelganger) and Build's (doppelganger_build)
// (vault/Specs/Agent Tools and Storage Spec.md). The conversation is Claude Code's own
// session: past ones are listed and read through the SDK, never parsed from files.
//
// What the agent may do without asking (there is no one to ask in the panel): read and
// search, edit and write the files its setup allows inside the app's folder, and use
// Doppelganger's tools, less the ones its setup denies.
// There is no shell; tests run through run_tests. The repo's own CLAUDE.md and
// AGENTS.md are rules for building Doppelganger, not this app, so no settings files load.

export const MODEL = process.env.DG_AGENT_MODEL || 'claude-opus-5-5';
const EFFORT = process.env.DG_AGENT_EFFORT as Options['effort'] | undefined;

const BUILT_IN = ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Skill'];
const EDITS = new Set(['Edit', 'Write', 'NotebookEdit']);
const READS = new Set(['Read', 'Glob', 'Grep']);

const APPEND = [
  "You are working in Doppelgänger's Workstation, on the app in your working folder. The user sees the app running, the graph of its server's functions, and the open feature's details and tests.",
  'Use the doppelganger skill for every request: it explains the tools, how to explain a feature, how to cite parts of the graph in your replies, and how to propose a change before writing code.',
  "The doppelganger_build tools work on the project's screens, as the Design tab shows them: proposed ones are drawn there and not in the code yet.",
].join('\n');

export class ChatBusy extends Error {}

export interface ChatService {
  /** Starts a turn, or continues the session given. Its messages stream out as `chat` events. */
  send(text: string, session?: string): void;
  stop(): Promise<void>;
  running(): boolean;
  sessions(): Promise<ChatSession[]>;
  messages(session: string): Promise<ChatTurn[]>;
}

interface Sdk {
  query: typeof query;
  listSessions: typeof listSessions;
  getSessionMessages: typeof getSessionMessages;
}

export function createChatService(options: {
  appRoot: string;
  /** The local plugin that holds the doppelganger skill, for the default setup. */
  pluginDir: string;
  /** Which agent this is (roles.ts). Left out, it is the Build agent with the doppelganger skill. */
  setup?: AgentSetup;
  /** Whether a past conversation is this agent's, so each agent lists only its own. */
  owns?: (session: string) => boolean;
  /** Told each conversation this agent starts, to remember it as this agent's. */
  onSession?: (session: string) => void;
  /** Told each file this agent is allowed to change, relative to the app's folder. */
  onEdit?: (file: string) => void;
  /** The MCP server's entry file, run with tsx. */
  mcpEntry: string;
  /** Build's MCP server's entry file, run with tsx. Left out, the agent has only the graph's tools. */
  buildMcpEntry?: string;
  /** The skills the agent loads. Default: the doppelganger skill. An import adds `doppelganger:adapt`. */
  skills?: string[];
  /** Says why a file may not be changed, or null when it may. An import limits the agent to adapters and tests. */
  mayEdit?: (file: string) => string | null;
  /** Folders the agent's file tools are refused in, such as where the person's keys are kept. */
  keptFrom?: string[];
  /**
   * When given, the agent reads only inside its app's folder, its own skills, and these folders.
   * Left out, it may read anywhere but `keptFrom`. DG_AGENT_CONFINE=1 turns it on with no extra folders.
   */
  readOnlyIn?: string[];
  /** Where the MCP server reaches Doppelganger's API. */
  apiUrl: string;
  emit: (event: ChatEvent) => void;
  log?: (message: string) => void;
  sdk?: Sdk;
}): ChatService {
  const sdk = options.sdk ?? { query, listSessions, getSessionMessages };
  const log = options.log ?? console.log;
  let current: ReturnType<typeof query> | null = null;
  const setup: AgentSetup = options.setup ?? {
    role: 'build',
    plugins: [options.pluginDir],
    skills: ['doppelganger:doppelganger'],
    append: APPEND,
    canEdit: () => true,
    editRefusal: '',
    denied: [],
  };

  const readOnlyIn = options.readOnlyIn ?? (process.env.DG_AGENT_CONFINE ? [] : undefined);
  // What a confined agent may read: its app, its own skills, and what Claude Code saved for it when a
  // tool's answer was too long to show (kept under its own folder for this app, in `tool-results`).
  const savedAnswers = path.join(os.homedir(), '.claude', 'projects', path.resolve(options.appRoot).replace(/[^A-Za-z0-9]/g, '-'));
  const readable = readOnlyIn ? [options.appRoot, ...setup.plugins, ...readOnlyIn] : undefined;
  const isSavedAnswer = (file: string) => isInside(savedAnswers, file) && /[\\/]tool-results[\\/]/.test(file);

  /** Why the place a read-only tool looks at is off limits, or null. */
  function whyNotRead(name: string, input: Record<string, unknown>): string | null {
    const base = typeof input.path === 'string' ? path.resolve(options.appRoot, input.path) : options.appRoot;
    // A file to read, or the folder a search starts in. Glob's pattern is a path that may itself reach elsewhere, so the
    // folders written before its first wildcard count. Grep's pattern is text to look for, never a place.
    const file = name === 'Read' && typeof input.file_path === 'string' ? path.resolve(options.appRoot, input.file_path) : null;
    const pattern = name === 'Glob' && typeof input.pattern === 'string' ? input.pattern.split(/[*?[{]/)[0].replace(/[^\\/]*$/, '') : '';
    const target = file ?? path.resolve(base, pattern);
    // A search goes into every folder under the one it starts in, so it may not start above a kept folder either.
    const kept = (dir: string) => isInside(dir, target) || (file === null && isInside(target, path.resolve(dir)));
    if ((options.keptFrom ?? []).some(kept)) return "That folder holds the person's keys, which the agent never reads. The app and its adapters are given the keys they name.";
    if (readable && !readable.some((dir) => isInside(dir, target)) && !isSavedAnswer(target)) return `Only files inside the app's folder (${options.appRoot}) can be read.`;
    return null;
  }

  // Claude Code asks no permission for reading, so canUseTool is never asked about Read, Glob or Grep.
  // This runs before each of them instead, and refuses a read the rules above don't allow.
  const beforeRead: HookCallback = async (input) => {
    if (input.hook_event_name !== 'PreToolUse' || !READS.has(input.tool_name)) return {};
    const why = whyNotRead(input.tool_name, (input.tool_input ?? {}) as Record<string, unknown>);
    return why ? { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: why } } : {};
  };

  const canUseTool: CanUseTool = async (name, input) => {
    if (READS.has(name)) {
      const why = whyNotRead(name, input);
      return why ? { behavior: 'deny', message: why } : { behavior: 'allow', updatedInput: input };
    }
    if (EDITS.has(name)) {
      const file = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : '';
      const relative = within(options.appRoot, file);
      if (relative === null) return { behavior: 'deny', message: `Only files inside the app's folder (${options.appRoot}) can be changed.` };
      if (!setup.canEdit(relative)) return { behavior: 'deny', message: `${relative}: ${setup.editRefusal}` };
      // An import limits the agent further, to adapters and tests.
      const why = options.mayEdit?.(file);
      if (why) return { behavior: 'deny', message: why };
      options.onEdit?.(relative);
      return { behavior: 'allow', updatedInput: input };
    }
    if (setup.denied.includes(name)) return { behavior: 'deny', message: `${name} is not this agent's to use. ${setup.editRefusal}`.trim() };
    if (BUILT_IN.includes(name) || name.startsWith('mcp__doppelganger__') || name.startsWith('mcp__doppelganger_build__')) return { behavior: 'allow', updatedInput: input };
    return { behavior: 'deny', message: `${name} is not available in the Workstation. There is no shell: run tests with run_tests.` };
  };

  function sessionOptions(resume?: string): Options {
    return {
      cwd: options.appRoot,
      model: MODEL,
      // DG_AGENT_EFFORT sets how hard the agent thinks (low, medium, high …), for comparing it with other setups.
      ...(EFFORT ? { effort: EFFORT } : {}),
      resume,
      includePartialMessages: true,
      settingSources: [],
      plugins: setup.plugins.map((dir) => ({ type: 'local' as const, path: dir, skipMcpDiscovery: true })),
      skills: options.skills ?? setup.skills,
      tools: BUILT_IN,
      // Read, Glob and Grep are not listed here, so that a read outside the app's folder is asked about (canUseTool).
      allowedTools: ['Skill', 'mcp__doppelganger', ...(options.buildMcpEntry ? ['mcp__doppelganger_build'] : [])],
      disallowedTools: ['Bash', 'WebFetch', 'WebSearch'],
      canUseTool,
      hooks: { PreToolUse: [{ matcher: 'Read|Glob|Grep', hooks: [beforeRead] }] },
      mcpServers: {
        doppelganger: {
          type: 'stdio',
          command: process.execPath,
          args: ['--import', tsxLoader(), options.mcpEntry],
          env: { ...stringEnv(), DG_URL: options.apiUrl },
        },
        ...(options.buildMcpEntry
          ? {
              doppelganger_build: {
                type: 'stdio' as const,
                command: process.execPath,
                args: ['--import', tsxLoader(), options.buildMcpEntry],
                env: { ...stringEnv(), DG_URL: options.apiUrl },
              },
            }
          : {}),
      },
      systemPrompt: { type: 'preset', preset: 'claude_code', append: setup.append },
    };
  }

  async function run(text: string, resume?: string) {
    let session = resume ?? null;
    let finished = false;
    try {
      current = sdk.query({ prompt: text, options: sessionOptions(resume) });
      for await (const message of current) {
        for (const event of fromSdkMessage(message, options.appRoot)) {
          if (event.type === 'session') {
            session = event.session;
            options.onSession?.(event.session);
          }
          if (event.type === 'done') finished = true;
          options.emit(event);
        }
      }
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      log(`the agent stopped: ${reason}`);
      if (!finished) options.emit({ type: 'done', session, error: reason });
      finished = true;
    } finally {
      current = null;
      if (!finished) options.emit({ type: 'done', session });
    }
  }

  return {
    send(text, session) {
      if (current) throw new ChatBusy('The agent is still working on the last message');
      options.emit({ type: 'start', session: session ?? null, text });
      void run(text, session);
    },
    async stop() {
      await current?.interrupt().catch(() => undefined);
    },
    running: () => current !== null,
    async sessions() {
      const found = await sdk.listSessions({ dir: options.appRoot, limit: 50 });
      return found
        .filter((info) => !options.owns || options.owns(info.sessionId))
        .map((info) => ({ id: info.sessionId, title: info.customTitle || info.summary || info.firstPrompt || 'Untitled', updated: info.lastModified }))
        .sort((a, b) => b.updated - a.updated);
    },
    async messages(session) {
      return fromSessionMessages(await sdk.getSessionMessages(session, { dir: options.appRoot }), options.appRoot);
    },
  };
}

/** True when `file` is `dir` or inside it. */
function isInside(dir: string, file: string): boolean {
  const relative = path.relative(path.resolve(dir), file);
  return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

/** The file relative to the app's folder, with forward slashes, or null when it is outside it. */
function within(root: string, file: string): string | null {
  if (!file) return null;
  const relative = path.relative(root, path.resolve(root, file));
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

/** tsx's loader, as a URL Node's --import takes, so the MCP server runs from its TypeScript source. */
function tsxLoader(): string {
  return typeof import.meta.resolve === 'function' ? import.meta.resolve('tsx') : 'tsx';
}

function stringEnv(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}
