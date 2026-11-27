import path from 'node:path';
import { getSessionMessages, listSessions, query, type CanUseTool, type Options } from '@anthropic-ai/claude-agent-sdk';
import type { ChatEvent, ChatSession, ChatTurn } from '@doppelganger/extractor/schema';
import { fromSdkMessage, fromSessionMessages } from './messages';

// The agent panel's chat: Claude Code, run through the Claude Agent SDK in the open
// project's folder, with Doppelganger's skill and its two MCP servers attached: the graph's
// (doppelganger) and Build's (doppelganger_build)
// (vault/Specs/Agent Tools and Storage Spec.md). The conversation is Claude Code's own
// session: past ones are listed and read through the SDK, never parsed from files.
//
// What the agent may do without asking (there is no one to ask in the panel): read and
// search, edit and write files inside the app's folder, and use Doppelganger's tools.
// There is no shell; tests run through run_tests. The repo's own CLAUDE.md and
// AGENTS.md are rules for building Doppelganger, not this app, so no settings files load.

export const MODEL = 'claude-opus-5-5';

const BUILT_IN = ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Skill'];
const EDITS = new Set(['Edit', 'Write', 'NotebookEdit']);

const APPEND = [
  "You are working in Doppelgänger's Workstation, on the app in your working folder. The user sees the app running, the graph of its server's functions, and the open feature's details and tests.",
  'Use the doppelganger skill for every request: it explains the tools, how to explain a feature, how to cite parts of the graph in your replies, and how to propose a change before writing code.',
  "The doppelganger_build tools work on the project's screens, as the Build tab shows them: proposed ones are drawn there and not in the code yet.",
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
  /** The local plugin that holds the doppelganger skill. */
  pluginDir: string;
  /** The MCP server's entry file, run with tsx. */
  mcpEntry: string;
  /** Build's MCP server's entry file, run with tsx. Left out, the agent has only the graph's tools. */
  buildMcpEntry?: string;
  /** The skills the agent loads. Default: the doppelganger skill. An import adds `doppelganger:adapt`. */
  skills?: string[];
  /** Says why a file may not be changed, or null when it may. An import limits the agent to adapters and tests. */
  mayEdit?: (file: string) => string | null;
  /** Where the MCP server reaches Doppelganger's API. */
  apiUrl: string;
  emit: (event: ChatEvent) => void;
  log?: (message: string) => void;
  sdk?: Sdk;
}): ChatService {
  const sdk = options.sdk ?? { query, listSessions, getSessionMessages };
  const log = options.log ?? console.log;
  let current: ReturnType<typeof query> | null = null;

  const canUseTool: CanUseTool = async (name, input) => {
    if (EDITS.has(name)) {
      const file = typeof input.file_path === 'string' ? input.file_path : typeof input.notebook_path === 'string' ? input.notebook_path : '';
      if (!inside(options.appRoot, file)) return { behavior: 'deny', message: `Only files inside the app's folder (${options.appRoot}) can be changed.` };
      const why = options.mayEdit?.(file);
      if (why) return { behavior: 'deny', message: why };
      return { behavior: 'allow', updatedInput: input };
    }
    if (BUILT_IN.includes(name) || name.startsWith('mcp__doppelganger__') || name.startsWith('mcp__doppelganger_build__')) return { behavior: 'allow', updatedInput: input };
    return { behavior: 'deny', message: `${name} is not available in the Workstation. There is no shell: run tests with run_tests.` };
  };

  function sessionOptions(resume?: string): Options {
    return {
      cwd: options.appRoot,
      model: MODEL,
      resume,
      includePartialMessages: true,
      settingSources: [],
      plugins: [{ type: 'local', path: options.pluginDir, skipMcpDiscovery: true }],
      skills: options.skills ?? ['doppelganger:doppelganger'],
      tools: BUILT_IN,
      allowedTools: ['Read', 'Glob', 'Grep', 'Skill', 'mcp__doppelganger', ...(options.buildMcpEntry ? ['mcp__doppelganger_build'] : [])],
      disallowedTools: ['Bash', 'WebFetch', 'WebSearch'],
      canUseTool,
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
      systemPrompt: { type: 'preset', preset: 'claude_code', append: APPEND },
    };
  }

  async function run(text: string, resume?: string) {
    let session = resume ?? null;
    let finished = false;
    try {
      current = sdk.query({ prompt: text, options: sessionOptions(resume) });
      for await (const message of current) {
        for (const event of fromSdkMessage(message, options.appRoot)) {
          if (event.type === 'session') session = event.session;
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
        .map((info) => ({ id: info.sessionId, title: info.customTitle || info.summary || info.firstPrompt || 'Untitled', updated: info.lastModified }))
        .sort((a, b) => b.updated - a.updated);
    },
    async messages(session) {
      return fromSessionMessages(await sdk.getSessionMessages(session, { dir: options.appRoot }), options.appRoot);
    },
  };
}

function inside(root: string, file: string): boolean {
  if (!file) return false;
  const relative = path.relative(root, path.resolve(root, file));
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

/** tsx's loader, as a URL Node's --import takes, so the MCP server runs from its TypeScript source. */
function tsxLoader(): string {
  return typeof import.meta.resolve === 'function' ? import.meta.resolve('tsx') : 'tsx';
}

function stringEnv(): Record<string, string> {
  return Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}
