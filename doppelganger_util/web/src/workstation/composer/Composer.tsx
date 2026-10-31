import { useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import type { Graph } from '@doppelganger/extractor/schema';
import { entryNodes } from '../feature';
import { CONSTRAINTS, FEATURE_COPY, TESTS } from '../features.data';
import { canvasNodes } from '../graph/model';
import { Icon } from '../icons';
import { EmptyScreen, ListScreen, ListSkeleton, LoginScreen, LoginSkeleton, MiniPhone, type BuildState } from './screens';
import '../workstation.css';
import './composer.css';

const EXAMPLES = [
  'A to-do list where people sign in and keep their own tasks',
  'A habit tracker with daily streaks',
  'A shared grocery list for roommates',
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

function PromptStage(props: { root?: string; onSubmit: (prompt: string) => void; onOpenExisting: () => void }) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => ref.current?.focus(), []);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (text.trim()) props.onSubmit(text.trim());
  };

  const pickExample = (example: string) => {
    setText(example);
    ref.current?.focus();
  };

  return (
    <div className="ws-compose">
      <div className="ws-compose-inner">
        <p className="ws-kicker">New project</p>
        <h1 className="ws-hero">What do you want to build today?</h1>
        <p className="ws-lede">
          Describe the app in a sentence or two. Doppelgänger builds it, maps every function behind it, and lets you run it
          while you watch each request move through the code.
        </p>

        <form className="ws-prompt" onSubmit={submit}>
          <textarea
            ref={ref}
            rows={3}
            value={text}
            placeholder={EXAMPLES[0]}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
            }}
            aria-label="Describe your app"
          />
          <div className="ws-prompt-foot">
            <span className="ws-kbd-hint">
              <kbd>Enter</kbd> to build, <kbd>Shift</kbd> <kbd>Enter</kbd> for a new line
            </span>
            <button className="ws-primary-btn" type="submit" disabled={!text.trim()}>
              Build
            </button>
          </div>
        </form>

        <section className="ws-examples" aria-labelledby="ws-examples-label">
          <h2 id="ws-examples-label" className="ws-section-label">
            Or start from an example
          </h2>
          <ul>
            {EXAMPLES.map(example => (
              <li key={example}>
                <button type="button" onClick={() => pickExample(example)}>
                  {example}
                </button>
              </li>
            ))}
          </ul>
        </section>

        <ol className="ws-how" aria-label="How it works">
          <li>
            <span className="ws-how-n">1</span>
            <b>Describe it</b>
            What the app is for and who uses it.
          </li>
          <li>
            <span className="ws-how-n">2</span>
            <b>Watch it build</b>
            Screens, server, tests and constraints.
          </li>
          <li>
            <span className="ws-how-n">3</span>
            <b>Run it</b>
            Tap the app and trace each request through the code.
          </li>
        </ol>

        <button type="button" className="ws-open-existing" onClick={props.onOpenExisting}>
          Open the current project{props.root ? <code>{props.root}</code> : null}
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

const END = 8500;
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function BuildStage({ graph, prompt, onDone }: { graph: Graph | null; prompt: string; onDone: (prompt: string) => void }) {
  const [t, setT] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);

  const counts = useMemo(() => {
    if (!graph) return null;
    const nodes = canvasNodes(graph);
    return {
      functions: nodes.length,
      folders: new Set(nodes.map(n => n.folder)).size,
      features: entryNodes(graph).map(id => FEATURE_COPY[id]?.name ?? graph.nodes[id].entry!),
      tests: TESTS.filter(x => graph.nodes[x.node]?.entry).length,
      constraints: CONSTRAINTS.filter(c => graph.nodes[c.node]).length,
    };
  }, [graph]);

  const waiting = 'Waiting for the graph server';
  const steps: Step[] = [
    { title: 'Understanding your idea', detail: counts ? counts.features.join(', ') : waiting, at: 0 },
    { title: 'Designing the screens', detail: 'Sign in, your list, empty state', at: 1300 },
    { title: 'Writing the server', detail: counts ? `${counts.functions} functions in ${counts.folders} folders` : waiting, at: 4300 },
    { title: 'Linking each control to its code path', detail: counts ? `${counts.features.length} features` : waiting, at: 6000 },
    { title: 'Writing tests and constraints', detail: counts ? `${counts.tests} tests, ${counts.constraints} constraints` : waiting, at: 7300 },
  ];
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
      setScale(Math.max(0.36, Math.min(0.68, (r.height - 140) / 728, (r.width - 120) / (3 * 352))));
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
  const shownFns = counts ? Math.round(counts.functions * Math.min(1, Math.max(0, (t - steps[2].at) / 1500))) : 0;
  const builtScreens = [0, 1, 2].filter(i => phone(i) === 'built').length;

  return (
    <div className="ws-build">
      <aside className="ws-build-log">
        <div className="ws-asked">
          <p className="ws-kicker">You asked for</p>
          <p className="ws-asked-text">{prompt}</p>
        </div>

        <ol className="ws-steps" aria-live="polite">
          {steps.map((s, i) => {
            const state = done || i < active ? 'done' : i === active ? 'active' : 'todo';
            return (
              <li key={s.title} className={`ws-${state}`}>
                <span className="ws-s-ico" aria-hidden="true">
                  {state === 'done' ? <Icon.check /> : null}
                </span>
                <div>
                  <div className="ws-s-title">{s.title}</div>
                  {state !== 'todo' && (
                    <div className="ws-s-detail">
                      {i === 2 && state === 'active' && counts ? `${shownFns} of ${counts.functions} functions` : s.detail}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ol>

        <div className="ws-build-foot">
          {done ? (
            <>
              <p className="ws-ready-title">Your app is ready</p>
              <p className="ws-ready-text">Tap anything in it and watch the request travel through the code.</p>
              <button type="button" className="ws-primary-btn ws-wide" onClick={() => onDone(prompt)} autoFocus>
                Open Workstation
              </button>
            </>
          ) : (
            <button type="button" className="ws-text-btn" onClick={() => setT(END)}>
              Skip the animation
            </button>
          )}
        </div>
      </aside>

      <section className="ws-build-stage" ref={stageRef}>
        <div className="ws-stage-head">
          <span>{done ? 'Built' : 'Building'}</span>
          <span className="ws-stage-count">{builtScreens} of 3 screens</span>
          <span className="ws-progress" aria-hidden="true">
            <i style={{ transform: `scaleX(${Math.min(1, t / END)})` }} />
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
