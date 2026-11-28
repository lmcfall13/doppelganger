import { useSyncExternalStore } from 'react';
import type { ChatEvent, ChatSession, ChatTurn } from '@doppelganger/extractor/schema';
import { onEvent } from '../../events';
import { api, seg } from '../api';
import { subscribe } from '../bus';

// Each agent panel's conversation, one per agent (vault/Decisions/0040), kept outside the panel so
// it survives closing it and can be sent to by other parts of the page (an approved proposal tells
// the Build agent). The conversation itself is Claude Code's session; this only mirrors what streams in.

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

/** One of the three agents (vault/Decisions/0040): its chat events and API routes. */
export type AgentName = 'design' | 'build' | 'test';
const WIRING: Record<AgentName, { event: 'chat' | 'design-chat' | 'test-chat'; base: string }> = {
  design: { event: 'design-chat', base: '/api/design-chat' },
  build: { event: 'chat', base: '/api/chat' },
  test: { event: 'test-chat', base: '/api/test-chat' },
};

export interface ChatStore {
  send(text: string): Promise<void>;
  stop(): Promise<void>;
  newChat(): void;
  open(session: string): Promise<void>;
  sessions(): Promise<ChatSession[]>;
  getState(): ChatState;
  subscribe(listener: () => void): () => void;
}

/** One agent's conversation, kept outside its panel so it survives closing it and other parts of the page can send to it. */
function createChatStore(name: AgentName): ChatStore {
  const { event, base } = WIRING[name];
  let state: ChatState = EMPTY_CHAT;
  const listeners = new Set<() => void>();
  const queue: string[] = [];

  function set(next: ChatState) {
    if (next === state) return;
    const finished = state.running && !next.running;
    state = next;
    for (const listener of listeners) listener();
    // Messages sent while the agent was busy go out once it is done.
    if (finished && queue.length) void store.send(queue.shift()!);
  }

  onEvent(event, (data) => set(applyChatEvent(state, JSON.parse(data) as ChatEvent)));

  const store: ChatStore = {
    async send(text: string) {
      if (state.running) {
        queue.push(text);
        return;
      }
      set({ ...state, mine: true, error: null });
      const answer = await api('POST', base, { text, session: state.session ?? undefined });
      if (!answer.ok) set({ ...state, mine: false, error: answer.error });
    },
    async stop() {
      await api('POST', `${base}/stop`);
    },
    newChat() {
      if (state.running) return;
      set(EMPTY_CHAT);
    },
    async open(session: string) {
      if (state.running) return;
      const answer = await api<{ turns: ChatTurn[] }>('GET', `${base}/sessions/${seg(session)}`);
      set(answer.ok ? { ...EMPTY_CHAT, session, turns: answer.data.turns } : { ...state, error: answer.error });
    },
    async sessions(): Promise<ChatSession[]> {
      const answer = await api<{ sessions: ChatSession[] }>('GET', `${base}/sessions`);
      return answer.ok ? answer.data.sessions : [];
    },
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return store;
}

export const chats: Record<AgentName, ChatStore> = { design: createChatStore('design'), build: createChatStore('build'), test: createChatStore('test') };
/** The Build agent's chat, the Workstation's. */
export const chat = chats.build;

// Approving a proposal tells the Build agent to change the code to match it.
subscribe('approved', ({ id }) => {
  void chat.send(`I approved proposal ${id}. Change the code to match it exactly, then run this feature's tests.`);
});

export function useChat(store: ChatStore = chat): ChatState {
  return useSyncExternalStore(store.subscribe, store.getState);
}
