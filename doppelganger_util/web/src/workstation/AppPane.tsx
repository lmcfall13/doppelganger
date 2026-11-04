import { useEffect, useState } from 'react';
import { PhoneFrame } from './phone/PhoneFrame';

// The real todo app. The graph server serves it from its own port under /app/, so
// the page can look inside it. The dev page on port 4001 can only reach it from
// another origin.
const SAME_ORIGIN = !import.meta.env.DEV;
const APP_URL = SAME_ORIGIN ? '/app/' : 'http://localhost:4000/app/';
const CHECK_EVERY_MS = 3000;

export function AppPane() {
  const [answering, setAnswering] = useState(false);
  const [reloads, setReloads] = useState(0);

  // A frame can't report that its page failed to load, so ask first.
  useEffect(() => {
    if (answering) return;
    let alive = true;
    const check = () =>
      fetch(APP_URL, SAME_ORIGIN ? { cache: 'no-store' } : { mode: 'no-cors', cache: 'no-store' }).then(
        (res) => alive && (res.ok || !SAME_ORIGIN) && setAnswering(true),
        () => undefined,
      );
    void check();
    const timer = setInterval(() => void check(), CHECK_EVERY_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [answering]);

  return (
    <aside className="ws-app-pane ws-card">
      <div className="ws-pane-head">
        <div>
          <div className="ws-eyebrow">Live preview</div>
          <h2>Your app, running</h2>
          <p>The real todo app, on its real database.</p>
        </div>
      </div>

      <PhoneFrame>
        {answering ? (
          <iframe key={reloads} className="ws-app-frame" src={APP_URL} title="The todo app" />
        ) : (
          <div className="ws-app-waiting">
            <strong>Starting the app</strong>
            Waiting for {APP_URL}. <code>npm run dg</code> starts it, and the first load can take a minute.
          </div>
        )}
      </PhoneFrame>

      <div className="ws-pane-foot">
        <span className="ws-st">{answering ? (SAME_ORIGIN ? 'Served at /app/' : APP_URL) : 'Not answering yet'}</span>
        <button className="ws-link-btn" onClick={() => setReloads((count) => count + 1)} disabled={!answering}>
          Reload app
        </button>
      </div>
    </aside>
  );
}
