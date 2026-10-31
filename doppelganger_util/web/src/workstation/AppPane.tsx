import { useState, type MouseEvent } from 'react';
import { PhoneFrame } from './phone/PhoneFrame';
import { TodoApp, type CallApi } from './phone/TodoApp';
import type { InteractionMode } from './types';

interface Props {
  mode: InteractionMode;
  onMode: (m: InteractionMode) => void;
  busy: boolean;
  appKey: number;
  call: CallApi;
  /** What a control's `data-ws-target` ("PATCH /todos/:id", "device:logout") is called in the feature bar. */
  targetName: (target: string) => string;
  onInspect: (target: string) => void;
  onLogout: () => void;
  onReset: () => void;
}

const targetOf = (e: MouseEvent) => (e.target as HTMLElement).closest<HTMLElement>('[data-ws-target]');

export function AppPane({ mode, onMode, busy, appKey, call, targetName, onInspect, onLogout, onReset }: Props) {
  const [status, setStatus] = useState('Signed out');
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const inspecting = mode === 'inspect';

  const inspectFrom = (e: MouseEvent) => {
    const el = targetOf(e);
    if (!el) return false;
    e.preventDefault();
    e.stopPropagation();
    onInspect(el.dataset.wsTarget!);
    return true;
  };

  return (
    <aside className="ws-app-pane ws-card">
      <div className="ws-pane-head">
        <div>
          <div className="ws-eyebrow">Live preview</div>
          <h2>Your app, running</h2>
          <p>
            {inspecting
              ? 'Hover to see which feature a control belongs to. Click to light up its path without running it.'
              : 'Tap anything to run it and watch the request travel. Right-click to inspect.'}
          </p>
        </div>
        <div className="ws-seg" role="group" aria-label="Interaction mode">
          <button aria-pressed={!inspecting} onClick={() => onMode('run')}>
            Run
          </button>
          <button aria-pressed={inspecting} onClick={() => onMode('inspect')}>
            Inspect
          </button>
        </div>
      </div>

      <PhoneFrame
        screenClassName={`${inspecting ? 'ws-inspecting' : ''}${busy ? ' ws-busy' : ''}`}
        onClickCapture={e => inspecting && inspectFrom(e)}
        onMouseDownCapture={e => inspecting && targetOf(e) && e.preventDefault()}
        onContextMenu={inspectFrom}
        onMouseOver={e => {
          const el = inspecting && targetOf(e);
          if (!el) return setTip(null);
          const r = el.getBoundingClientRect();
          const s = e.currentTarget.getBoundingClientRect();
          setTip({ text: targetName(el.dataset.wsTarget!), x: r.left + r.width / 2 - s.left, y: r.top - s.top - 8 });
        }}
        onMouseLeave={() => setTip(null)}
        overlay={
          inspecting &&
          tip && (
            <div className="ws-insp-tip" style={{ left: tip.x, top: tip.y }}>
              {tip.text}
            </div>
          )
        }
      >
        <TodoApp key={appKey} call={call} onLogout={onLogout} onStatus={setStatus} />
      </PhoneFrame>

      <div className="ws-pane-foot">
        <span className={`ws-st${status.startsWith('Signed in') ? ' ws-on' : ''}`}>
          <i />
          {status}
        </span>
        <button className="ws-link-btn" onClick={onReset} disabled={busy}>
          Reset app
        </button>
      </div>
    </aside>
  );
}
