// Asks the app in a frame to show one of its screens. Every project's App.tsx exposes
// window.__doppelganger (templates/project/mobile/App.tsx):
// - show(name): opens the screen, or returns false when it can't now.
// - routes(): the screens the navigator registers right now, or null while it is loading.
//   An app may register a screen only in some states, as the to-do app registers My todos
//   only once logged in, so a screen can exist and still not be open to it yet.
//
// While the app loads, this tries again for a few seconds. When the app is up but the screen
// isn't open to it, it says so and keeps watching, so the phone moves there as soon as the
// person gets the app into that state (logs in, say). Returns a function that stops it.

interface Hook {
  show(name: string): boolean;
  routes?(): string[] | null;
}

/** `opening`: waiting for the app. `shown`: on the screen. `unavailable`: the app can't open it now. */
export type ShowState = 'idle' | 'opening' | 'shown' | 'unavailable';

const LOADING_TRIES = 40;
const EVERY_MS = 250;
const WATCH_MS = 600;

export function showScreenIn(frame: HTMLIFrameElement | null, name: string | null, onState: (state: ShowState) => void = () => {}): () => void {
  if (!frame || !name) {
    onState('idle');
    return () => {};
  }
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let last: ShowState | null = null;
  const report = (state: ShowState) => {
    if (state !== last) onState(state);
    last = state;
  };
  const attempt = () => {
    let hook: Hook | undefined;
    try {
      hook = (frame.contentWindow as (Window & { __doppelganger?: Hook }) | null)?.__doppelganger;
    } catch {
      // Another origin (the dev page on port 4001): the frame can't be reached.
      report('idle');
      return;
    }
    const routes = hook?.routes?.() ?? null;
    if (hook && routes && !routes.includes(name)) {
      report('unavailable');
      timer = setTimeout(attempt, WATCH_MS);
      return;
    }
    if (hook?.show(name)) {
      report('shown');
      return;
    }
    // An app without routes() can't say why it refused, so after the loading time it counts as unavailable.
    if (++tries < LOADING_TRIES) {
      report('opening');
      timer = setTimeout(attempt, EVERY_MS);
    } else {
      report(hook ? 'unavailable' : 'idle');
      if (hook) timer = setTimeout(attempt, WATCH_MS);
    }
  };
  attempt();
  return () => clearTimeout(timer);
}
