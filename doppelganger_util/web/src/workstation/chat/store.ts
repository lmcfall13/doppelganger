import { useSyncExternalStore } from 'react';
import type { ChatEvent, ChatSession, ChatTurn } from '@doppelganger/extractor/schema';
import { onEvent } from '../../events';
import { api, seg } from '../api';
import { subscribe } from '../bus';

// The agent panel's conversation, kept outside the panel so it survives closing it and
// can be sent to by other parts of the page (an approved proposal tells the agent).
// The conversation itself is Claude Code's session; this only mirrors what streams in.

export interface ChatState {
  /** The session shown, or null for a new conversation. */
  session: string | null;
  turns: ChatTurn[];
  /** Text streaming in that has not arrived as a finished block yet. */
  live: string;
  running: boolean;
  /** This page started the turn in progress, so it follows it before the session is known. */
  mine: boolean;
  error: string | null;
}

export const EMPTY_CHAT: ChatState = { session: null, turns: [], live: '', running: false, mine: false, error: null };

/** Applies one streamed event. Events for another session (from another tab) are ignored. */
export function applyChatEvent(state: ChatState, event: ChatEvent): ChatState {
  const ours = (session: string | null) => session !== null && session === state.session;
  switch (event.type) {
    case 'start':
      if (!state.mine && !ours(event.session)) return state;
      return { ...state, running: true, live: '', error: null, turns: [...state.turns, { role: 'user', parts: [{ kind: 'text', text: event.text }] }] };
    case 'session':
      if (!state.mine || (state.session !== null && state.session !== event.session)) return state;
      return { ...state, session: event.session };
    case 'delta':
      return ours(event.session) ? { ...state, live: state.live + event.text } : state;
    case 'part': {
      if (!ours(event.session)) return state;
      const turns = [...state.turns];
      const last = turns[turns.length - 1];
      if (last?.role === 'assistant') turns[turns.length - 1] = { ...last, parts: [...last.parts, event.part] };
      else turns.push({ role: 'assistant', parts: [event.part] });
      return { ...state, turns, live: event.part.kind === 'text' ? '' : state.live };
    }
    case 'done':
      if (!ours(event.session) && !(state.mine && event.session === null)) return state;
      return { ...state, running: false, mine: false, live: '', error: event.error ?? null, session: event.session ?? state.session };
  }
}

let state: ChatState = EMPTY_CHAT;
const listeners = new Set<() => void>();
const queue: string[] = [];

function set(next: ChatState) {
  if (next === state) return;
  const finished = state.running && !next.running;
  state = next;
  for (const listener of listeners) listener();
  // Messages sent while the agent was busy go out once it is done.
  if (finished && queue.length) void chat.send(queue.shift()!);
}

onEvent('chat', (data) => set(applyChatEvent(state, JSON.parse(data) as ChatEvent)));

// Approving a proposal tells the agent to change the code to match it.
subscribe('approved', ({ id }) => {
  void chat.send(`I approved proposal ${id}. Change the code to match it exactly, then run this feature's tests.`);
});

export const chat = {
  async send(text: string) {
    if (state.running) {
      queue.push(text);
      return;
    }
    set({ ...state, mine: true, error: null });
    const answer = await api('POST', '/api/chat', { text, session: state.session ?? undefined });
    if (!answer.ok) set({ ...state, mine: false, error: answer.error });
  },
  async stop() {
    await api('POST', '/api/chat/stop');
  },
  newChat() {
    if (state.running) return;
    set(EMPTY_CHAT);
  },
  async open(session: string) {
    if (state.running) return;
    const answer = await api<{ turns: ChatTurn[] }>('GET', `/api/chat/sessions/${seg(session)}`);
    set(answer.ok ? { ...EMPTY_CHAT, session, turns: answer.data.turns } : { ...state, error: answer.error });
  },
  async sessions(): Promise<ChatSession[]> {
    const answer = await api<{ sessions: ChatSession[] }>('GET', '/api/chat/sessions');
    return answer.ok ? answer.data.sessions : [];
  },
};

export function useChat(): ChatState {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
}
