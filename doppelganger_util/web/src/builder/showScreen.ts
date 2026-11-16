// Asks the app in a frame to show one of its screens. Apps made from Doppelgänger's
// template expose window.__doppelganger.show (templates/expo-app/App.tsx). The app may
// still be loading, so it tries again for a few seconds. Returns a function that stops trying.
export function showScreenIn(frame: HTMLIFrameElement | null, name: string | null): () => void {
  if (!frame || !name) return () => {};
  let tries = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const attempt = () => {
    try {
      const hook = (frame.contentWindow as (Window & { __doppelganger?: { show(name: string): boolean } }) | null)?.__doppelganger;
      if (hook?.show(name)) return;
    } catch {
      // Another origin (the dev page on port 4001): the frame can't be reached.
      return;
    }
    if (++tries < 40) timer = setTimeout(attempt, 250);
  };
  attempt();
  return () => clearTimeout(timer);
}
