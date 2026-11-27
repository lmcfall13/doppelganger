import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showScreenIn, type ShowState } from '../src/builder/showScreen';

// A frame whose app registers some screens now, like the to-do app before and after logging in.
function app(routes: string[] | null) {
  const state = { routes, shown: [] as string[] };
  const hook = {
    routes: () => state.routes,
    show(name: string) {
      if (!state.routes?.includes(name)) return false;
      state.shown.push(name);
      return true;
    },
  };
  const frame = { contentWindow: { __doppelganger: hook } } as unknown as HTMLIFrameElement;
  return { frame, state };
}

describe("showing a screen in Build's phone", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('shows a screen the app has open to it', () => {
    const { frame, state } = app(['Todos', 'Stats']);
    const states: ShowState[] = [];
    showScreenIn(frame, 'Stats', (s) => states.push(s));
    expect(state.shown).toEqual(['Stats']);
    expect(states).toEqual(['shown']);
  });

  it('says when the app has not got the screen yet, and shows it once it has', () => {
    const { frame, state } = app(['Login']);
    const states: ShowState[] = [];
    const stop = showScreenIn(frame, 'Todos', (s) => states.push(s));
    expect(states).toEqual(['unavailable']);

    vi.advanceTimersByTime(5_000);
    expect(state.shown).toEqual([]);
    expect(states).toEqual(['unavailable']);

    state.routes = ['Todos', 'Stats']; // the person logged in
    vi.advanceTimersByTime(1_000);
    expect(state.shown).toEqual(['Todos']);
    expect(states).toEqual(['unavailable', 'shown']);
    stop();
  });

  it('waits while the app loads', () => {
    const { frame, state } = app(null);
    const states: ShowState[] = [];
    showScreenIn(frame, 'Todos', (s) => states.push(s));
    expect(states).toEqual(['opening']);
    state.routes = ['Todos'];
    vi.advanceTimersByTime(300);
    expect(states).toEqual(['opening', 'shown']);
  });

  it('stops watching when asked', () => {
    const { frame, state } = app(['Login']);
    const stop = showScreenIn(frame, 'Todos');
    stop();
    state.routes = ['Todos'];
    vi.advanceTimersByTime(5_000);
    expect(state.shown).toEqual([]);
  });
});
