import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Graph } from '@doppelganger/extractor/schema';
import { entryNodes } from '../feature';
import { CONSTRAINTS, FEATURE_COPY, TESTS } from '../features.data';
import { canvasNodes } from '../graph/model';
import { Icon } from '../icons';
import { EmptyScreen, ListScreen, ListSkeleton, LoginScreen, LoginSkeleton, MiniPhone, type BuildState } from './screens';
import '../workstation.css';
import './composer.css';

const SUGGESTIONS = [
  'A to-do list where people sign in and keep their own tasks',
  'A habit tracker with daily streaks',
  'A shared grocery list for roommates',
  'A reading log with notes per book',
];

interface Props {
  /** Null until the graph server answers. Only the build step needs it. */
  graph: Graph | null;
  /** After the build: open the Workstation on the new app. */
  onDone: (prompt: string) => void;
  /** Skip the prompt and open the project already on disk. */
  onOpenExisting: () => void;
}

/** The app's first screen: describe an app, watch it get built, then open it. */
export function Composer(props: Props) {
  const [prompt, setPrompt] = useState<string | null>(null);
  return (
    <div className="ws-root ws-composer">
      {prompt === null ? (
        <PromptStage root={props.graph?.root} onSubmit={setPrompt} onOpenExisting={props.onOpenExisting} />
      ) : (
        <BuildStage graph={props.graph} prompt={prompt} onDone={props.onDone} />
      )}
    </div>
  );
}

function PromptStage({ root, onSubmit, onOpenExisting }: { root?: string; onSubmit: (p: string) => void; onOpenExisting: () => void }) {
  const [text, setText] = useState('');
  const [hint, setHint] = useState(0);
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    ref.current?.focus();
    const t = setInterval(() => setHint(h => (h + 1) % SUGGESTIONS.length), 3200);
    return () => clearInterval(t);
  }, []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, el.scrollHeight)}px`;
  }, [text]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (text.trim()) onSubmit(text.trim());
  };

  return (
    <div className="ws-compose">
      <div className="ws-aurora" aria-hidden="true" />
      <div className="ws-compose-inner">
        <span className="ws-badge">
          <Icon.sparkle /> New project
        </span>
        <h1 className="ws-hero">What do you want to build today?</h1>
        <p className="ws-lede">
          Describe it in plain words. Doppelgänger builds the app, maps every function behind it, and lets you watch each request run.
        </p>

        <form className={`ws-prompt-box${text.trim() ? ' ws-has' : ''}`} onSubmit={submit}>
          <textarea
            ref={ref}
            rows={1}
            value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
            }}
            aria-label="Describe your app"
          />
          {!text && (
            <span key={hint} className="ws-ph" aria-hidden="true">
              {SUGGESTIONS[hint]}…
            </span>
          )}
          <div className="ws-prompt-foot">
            <span className="ws-kbd-hint">
              <kbd>Return</kbd> to build · <kbd>Shift</kbd> + <kbd>Return</kbd> for a new line
            </span>
            <button className="ws-send" type="submit" disabled={!text.trim()} aria-label="Build it">
              <Icon.arrowUp />
            </button>
          </div>
        </form>

        <div className="ws-suggest">
          {SUGGESTIONS.map(s => (
            <button key={s} type="button" onClick={() => setText(s)}>
              {s}
            </button>
          ))}
        </div>

        <button type="button" className="ws-open-existing" onClick={onOpenExisting}>
          or open the current project {root ? <code>{root}</code> : null}
          <span className="ws-cta-arrow">→</span>
        </button>
      </div>
    </div>
  );
}

interface Step {
  title: string;
  detail: string;
  at: number;
}

const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function BuildStage({ graph, prompt, onDone }: { graph: Graph | null; prompt: string; onDone: (prompt: string) => void }) {
  const [t, setT] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);

  const counts = useMemo(() => {
    if (!graph) return null;
    const nodes = canvasNodes(graph);
    return {
      fnTotal: nodes.length,
      folders: new Set(nodes.map(n => n.folder)).size,
      featureNames: entryNodes(graph).map(id => FEATURE_COPY[id]?.name ?? graph.nodes[id].entry!),
      testCount: TESTS.filter(x => graph.nodes[x.node]?.entry).length,
      constraintCount: CONSTRAINTS.filter(c => graph.nodes[c.node]).length,
    };
  }, [graph]);
  const fnTotal = counts?.fnTotal ?? 0;

  const waiting = 'Waiting for the graph server';
  const steps: Step[] = [
    { title: 'Understanding your idea', detail: counts ? counts.featureNames.join(' · ') : waiting, at: 0 },
    { title: 'Designing the screens', detail: 'Sign in · Your list · Empty state', at: 1300 },
    { title: 'Writing the server', detail: counts ? `${fnTotal} functions across ${counts.folders} folders` : waiting, at: 4300 },
    { title: 'Wiring every control to its code path', detail: counts ? `${counts.featureNames.length} features traced end to end` : waiting, at: 6000 },
    { title: 'Writing tests and constraints', detail: counts ? `${counts.testCount} tests · ${counts.constraintCount} constraints` : waiting, at: 7300 },
  ];
  const END = 8500;
  const done = t >= END;

  useEffect(() => {
    if (reduced()) return setT(END);
    const t0 = performance.now();
    let raf = 0;
    const tick = (now: number) => {
      const e = now - t0;
      setT(e);
      if (e < END) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.36, Math.min(0.72, (r.height - 150) / 728, (r.width - 120) / (3 * 352))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const phone = (i: number): BuildState => {
    const show = 1500 + i * 450;
    const built = 2500 + i * 650;
    return t >= built ? 'built' : t >= show ? 'skeleton' : 'hidden';
  };
  const active = steps.findIndex((s, i) => t >= s.at && t < (steps[i + 1]?.at ?? END));
  const fnCount = Math.round(fnTotal * Math.min(1, Math.max(0, (t - steps[2].at) / 1500)));
  const progress = Math.min(1, t / END);

  return (
    <div className="ws-build">
      <aside className="ws-build-log">
        <div className="ws-asked">
          <div className="ws-eyebrow">You asked for</div>
          <p>“{prompt}”</p>
        </div>
        <ol className="ws-steps">
          {steps.map((s, i) => {
            const state = done || i < active ? 'done' : i === active ? 'active' : 'todo';
            return (
              <li key={s.title} className={`ws-${state}`}>
                <span className="ws-s-ico">{state === 'done' ? <Icon.check /> : state === 'active' ? <span className="ws-s-spin" /> : null}</span>
                <div>
                  <div className="ws-s-title">{s.title}</div>
                  {state !== 'todo' && (
                    <div className="ws-s-detail">{i === 2 && state === 'active' ? `${fnCount} of ${fnTotal} functions` : s.detail}</div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
        <div className={`ws-ready${done ? ' ws-show' : ''}`}>
          <div className="ws-ready-title">Your app is ready.</div>
          <p>Tap anything in it and watch the request travel through the code.</p>
          <button type="button" className="ws-btn ws-primary ws-cta" onClick={() => onDone(prompt)} disabled={!done}>
            Open Workstation
            <span className="ws-cta-arrow">→</span>
          </button>
        </div>
      </aside>

      <section className={`ws-build-stage${t >= steps[3].at ? ' ws-wired' : ''}`} ref={stageRef}>
        <div className="ws-stage-head">
          <span className="ws-eyebrow">{done ? 'Built' : 'Building'}</span>
          {!done && (
            <button type="button" className="ws-skip" onClick={() => setT(END)}>
              Skip
            </button>
          )}
          <span className="ws-progress">
            <i style={{ transform: `scaleX(${progress})` }} />
          </span>
        </div>
        <div className="ws-screens">
          <MiniPhone scale={scale} state={phone(0)} label="Sign in" skeleton={<LoginSkeleton />}>
            <LoginScreen />
          </MiniPhone>
          <MiniPhone scale={scale} state={phone(1)} label="Your list" skeleton={<ListSkeleton />}>
            <ListScreen />
          </MiniPhone>
          <MiniPhone scale={scale} state={phone(2)} label="Empty state" skeleton={<ListSkeleton rows={0} />}>
            <EmptyScreen />
          </MiniPhone>
        </div>
      </section>
    </div>
  );
}
