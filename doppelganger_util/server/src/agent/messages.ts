import path from 'node:path';
import type { ChatEvent, ChatPart, ChatTurn } from '@doppelganger/extractor/schema';

// Turns Claude Code's messages into the plain shapes the page draws. Only the main
// conversation is shown; a subagent's messages (parent_tool_use_id set) are left out.
// Pure, so it can be tested without running an agent.

type Block = { type: string; text?: string; name?: string; input?: unknown };

/** The events one message from the Agent SDK's stream becomes. Most messages become none. */
export function fromSdkMessage(message: unknown, appRoot: string): ChatEvent[] {
  if (!isObject(message)) return [];
  const session = typeof message.session_id === 'string' ? message.session_id : null;
  if (message.parent_tool_use_id) return [];

  if (message.type === 'system' && message.subtype === 'init' && session) return [{ type: 'session', session }];

  if (message.type === 'stream_event' && session && isObject(message.event)) {
    const event = message.event;
    if (event.type === 'content_block_delta' && isObject(event.delta) && event.delta.type === 'text_delta' && typeof event.delta.text === 'string') {
      return [{ type: 'delta', session, text: event.delta.text }];
    }
    return [];
  }

  if (message.type === 'assistant' && session && isObject(message.message)) {
    return blocks(message.message.content)
      .map((block) => partOf(block, appRoot))
      .filter((part): part is ChatPart => part !== null)
      .map((part) => ({ type: 'part', session, part }));
  }

  if (message.type === 'result') {
    const failed = message.is_error === true || message.subtype !== 'success';
    const errors = Array.isArray(message.errors) ? message.errors.filter((e): e is string => typeof e === 'string') : [];
    const reason = errors[0] ?? (typeof message.result === 'string' && failed ? message.result : undefined) ?? (failed ? String(message.subtype) : undefined);
    return [failed ? { type: 'done', session, error: reason } : { type: 'done', session }];
  }
  return [];
}

/** A past conversation, from the SDK's getSessionMessages, as turns. Tool results are left out. */
export function fromSessionMessages(messages: unknown[], appRoot: string): ChatTurn[] {
  const turns: ChatTurn[] = [];
  for (const item of messages) {
    if (!isObject(item) || item.parent_tool_use_id || !isObject(item.message)) continue;
    const role = item.type === 'user' ? 'user' : item.type === 'assistant' ? 'assistant' : null;
    if (!role) continue;
    const content = item.message.content;
    const parts: ChatPart[] =
      typeof content === 'string'
        ? [{ kind: 'text', text: content }]
        : blocks(content)
            .map((block) => (role === 'user' ? (block.type === 'text' && block.text ? ({ kind: 'text', text: block.text } as ChatPart) : null) : partOf(block, appRoot)))
            .filter((part): part is ChatPart => part !== null);
    if (parts.length === 0) continue;
    const last = turns[turns.length - 1];
    if (last && last.role === role && role === 'assistant') last.parts.push(...parts);
    else turns.push({ role, parts });
  }
  return turns;
}

function partOf(block: Block, appRoot: string): ChatPart | null {
  if (block.type === 'text' && block.text) return { kind: 'text', text: block.text };
  if (block.type === 'tool_use' && block.name) return { kind: 'tool', name: toolName(block.name), summary: toolSummary(block.name, block.input, appRoot) };
  return null;
}

/** `mcp__doppelganger__annotate` reads as `annotate`. */
export function toolName(name: string): string {
  return name.startsWith('mcp__') ? name.split('__').slice(2).join('__') : name;
}

function toolSummary(name: string, input: unknown, appRoot: string): string {
  if (!isObject(input)) return '';
  const file = typeof input.file_path === 'string' ? input.file_path : typeof input.path === 'string' ? input.path : null;
  if (file) return path.relative(appRoot, path.resolve(appRoot, file)).split(path.sep).join('/');
  if (typeof input.pattern === 'string') return input.pattern;
  const shortName = toolName(name);
  if (shortName === 'run_tests' && Array.isArray(input.ids)) return input.ids.join(', ');
  const first = ['name', 'title', 'node', 'id', 'key', 'feature'].map((field) => input[field]).find((value): value is string => typeof value === 'string');
  if (!first) return '';
  const tail = first.includes('#') ? first.slice(first.indexOf('#') + 1) : first;
  return tail.length > 60 ? `${tail.slice(0, 59)}…` : tail;
}

function blocks(content: unknown): Block[] {
  return Array.isArray(content) ? content.filter((block): block is Block => isObject(block) && typeof block.type === 'string') : [];
}

function isObject(value: unknown): value is Record<string, unknown> & { [key: string]: unknown } {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
