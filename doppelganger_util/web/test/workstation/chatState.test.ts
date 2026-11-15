import { describe, expect, it } from 'vitest';
import type { ChatEvent } from '@doppelganger/extractor/schema';
import { applyChatEvent, EMPTY_CHAT, type ChatState } from '../../src/workstation/chat/store';

const run = (state: ChatState, ...events: ChatEvent[]) => events.reduce(applyChatEvent, state);

describe('the conversation in the agent panel', () => {
  it('follows a turn this page started, from the first message to done', () => {
    const state = run(
      { ...EMPTY_CHAT, mine: true },
      { type: 'start', session: null, text: 'Explain Delete a to-do' },
      { type: 'session', session: 's1' },
      { type: 'delta', session: 's1', text: 'It has ' },
      { type: 'delta', session: 's1', text: 'three' },
    );
    expect(state).toMatchObject({ session: 's1', running: true, live: 'It has three' });

    const done = run(
      state,
      { type: 'part', session: 's1', part: { kind: 'text', text: 'It has three stages.' } },
      { type: 'part', session: 's1', part: { kind: 'tool', name: 'show_feature', summary: '' } },
      { type: 'done', session: 's1' },
    );
    expect(done).toMatchObject({ running: false, mine: false, live: '', error: null });
    expect(done.turns).toEqual([
      { role: 'user', parts: [{ kind: 'text', text: 'Explain Delete a to-do' }] },
      { role: 'assistant', parts: [{ kind: 'text', text: 'It has three stages.' }, { kind: 'tool', name: 'show_feature', summary: '' }] },
    ]);
  });

  it("ignores another tab's conversation", () => {
    const shown: ChatState = { ...EMPTY_CHAT, session: 'mine' };
    expect(run(shown, { type: 'start', session: 'other', text: 'x' }, { type: 'part', session: 'other', part: { kind: 'text', text: 'y' } })).toBe(shown);
  });

  it('shows why a turn failed', () => {
    const state = run({ ...EMPTY_CHAT, mine: true }, { type: 'start', session: null, text: 'Hi' }, { type: 'done', session: null, error: 'Not logged in' });
    expect(state).toMatchObject({ running: false, error: 'Not logged in' });
  });
});
