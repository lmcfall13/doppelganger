import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { appsApi, nameFromIdea, type AppInfo, type AppsState } from '../../apps';
import { Icon } from '../icons';
import { BlankScreen, MiniPhone, ScreenSkeleton, type BuildState } from './screens';
import '../workstation.css';
import './composer.css';

// The page's start screen. It lists the projects there are (the to-do app and every
// app built here) and offers a new one. The new-app flow is Urja's Composer
// (origin/Urja), made real: describe the app, say what it is called and which
// screens it starts with, and Doppelgänger writes the app's folder (outside the repo,
// in ../doppelganger-apps/<slug>/) from its template and starts it. Nothing is generated from the description yet: an agent fills in the
// plan later, and the person can still change it.

const SUGGESTIONS = [
  'A habit tracker with daily streaks',
  'A shared grocery list for roommates',
  'A reading log with notes per book',
  'A workout timer with saved routines',
];

interface Plan {
  idea: string;
  name: string;
  screens: string[];
}

interface Props {
  apps: AppsState | null;
  /** Called once the new app is written; the page switches to Build. */
  onBuilt: (app: AppInfo) => void;
  /** Open an app that already exists. */
  onOpen: (app: AppInfo) => void;
}

/** The page's first screen: pick a project, or describe a new app, plan it and watch it get built. */
export function Composer(props: Props) {
  const [view, setView] = useState<'projects' | 'new'>('projects');
  const [idea, setIdea] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  return (
    <div className="ws-root ws-composer">
      {view === 'projects' ? (
        <ProjectsStage apps={props.apps} onOpen={props.onOpen} onNew={() => setView('new')} />
      ) : idea === null ? (
        <PromptStage onSubmit={setIdea} onBack={() => setView('projects')} />
      ) : plan === null ? (
        <PlanStage idea={idea} onBack={() => setIdea(null)} onBuild={setPlan} />
      ) : (
        <BuildStage plan={plan} onBack={() => setPlan(null)} onDone={props.onBuilt} />
      )}
    </div>
  );
}

function ProjectsStage({ apps, onOpen, onNew }: { apps: AppsState | null; onOpen: (app: AppInfo) => void; onNew: () => void }) {
  const list = apps?.apps ?? [];
  return (
    <div className="ws-compose">
      <div className="ws-compose-inner ws-home">
        <section aria-labelledby="ws-projects-title">
          <h2 id="ws-projects-title" className="ws-home-title">
            Projects
          </h2>
          {apps === null ? (
            <p className="ws-lede">Reading the projects…</p>
          ) : (
            <ul className="ws-projects">
              {list.map(app => (
                <li key={app.slug}>
                  <button type="button" className="ws-project" onClick={() => onOpen(app)}>
                    <span className="ws-project-top">
                      <span className="ws-project-name">{app.name}</span>
                      <span className={`ws-project-kind ws-kind-${app.kind}`}>{app.kind === 'example' ? 'Example' : 'Built here'}</span>
                    </span>
                    <span className="ws-project-desc">{app.description || 'No description'}</span>
                    <span className="ws-project-foot">
                      <code>{app.root}</code>
                      {apps.active === app.slug ? <span className="ws-project-open">Open now</span> : null}
                      <span className="ws-cta-arrow">→</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-labelledby="ws-new-title">
          <h2 id="ws-new-title" className="ws-home-title">
            New app
          </h2>
          <button type="button" className="ws-new-app" onClick={onNew}>
            <span className="ws-new-plus">
              <Icon.plus />
            </span>
            <span>
              <span className="ws-project-name">Start a new app</span>
              <span className="ws-project-desc">Describe it in plain words, choose its first screens, and build it on the graph.</span>
            </span>
            <span className="ws-cta-arrow">→</span>
          </button>
        </section>
      </div>
    </div>
  );
}

function PromptStage({ onSubmit, onBack }: { onSubmit: (idea: string) => void; onBack: () => void }) {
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
      <div className="ws-compose-inner">
        <button type="button" className="ws-btn ws-back" onClick={onBack}>
          ← Projects
        </button>
        <h1 className="ws-hero">What do you want to build today?</h1>
        <p className="ws-lede">
          Describe it in plain words. Doppelgänger starts a new app in <code>apps/</code>, and you build its screens on the graph.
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
              <kbd>Return</kbd> to continue · <kbd>Shift</kbd> + <kbd>Return</kbd> for a new line
            </span>
            <button className="ws-send" type="submit" disabled={!text.trim()} aria-label="Continue">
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

      </div>
    </div>
  );
}

function PlanStage({ idea, onBack, onBuild }: { idea: string; onBack: () => void; onBuild: (plan: Plan) => void }) {
  const [name, setName] = useState(() => nameFromIdea(idea));
  const [screens, setScreens] = useState<string[]>(['Home']);
  const [draft, setDraft] = useState('');

  const addDraft = () => {
    const title = draft.trim();
    if (title && !screens.some(s => s.toLowerCase() === title.toLowerCase())) setScreens([...screens, title]);
    setDraft('');
  };
  const canBuild = name.trim() && screens.length > 0;

  return (
    <div className="ws-compose">
      <form
        className="ws-compose-inner ws-plan"
        onSubmit={e => {
          e.preventDefault();
          if (draft.trim()) return addDraft();
          if (canBuild) onBuild({ idea, name: name.trim(), screens });
        }}
      >
        <div className="ws-asked">
          <div className="ws-eyebrow">You asked for</div>
          <p>“{idea}”</p>
        </div>

        <label className="ws-field">
          <span>Name</span>
          <input value={name} onChange={e => setName(e.target.value)} autoFocus aria-label="App name" />
        </label>

        <div className="ws-field">
          <span>First screens</span>
          <ul className="ws-chips">
            {screens.map((s, i) => (
              <li key={s}>
                {i === 0 ? <em>opens first</em> : null}
                {s}
                <button type="button" aria-label={`Remove ${s}`} onClick={() => setScreens(screens.filter(x => x !== s))}>
                  <Icon.x />
                </button>
              </li>
            ))}
            <li className="ws-chip-add">
              <input
                value={draft}
                onChange={e => setDraft(e.target.value)}
                placeholder="Add a screen, then Return"
                aria-label="Add a screen"
              />
            </li>
          </ul>
        </div>

        <div className="ws-plan-foot">
          <button type="button" className="ws-btn" onClick={onBack}>
            Back
          </button>
          <button type="submit" className="ws-btn ws-primary ws-cta" disabled={!canBuild}>
            Build it
            <span className="ws-cta-arrow">→</span>
          </button>
        </div>
      </form>
    </div>
  );
}

interface Step {
  title: string;
  detail: string;
}

type Phase = 'writing' | 'starting' | 'ready' | 'failed';

function BuildStage({ plan, onBack, onDone }: { plan: Plan; onBack: () => void; onDone: (app: AppInfo) => void }) {
  const [app, setApp] = useState<AppInfo | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    appsApi.create({ name: plan.name, description: plan.idea, screens: plan.screens }).then(
      result => setApp(result.app),
      (e: Error) => setError(e.message),
    );
  }, [plan]);

  // Ready means the new app answers, not whichever app was open before.
  useEffect(() => {
    if (!app || ready) return;
    const timer = setInterval(() => {
      appsApi.list().then(state => setReady(state.active === app.slug && state.ready), () => undefined);
    }, 1000);
    return () => clearInterval(timer);
  }, [app, ready]);

  const phase: Phase = error ? 'failed' : !app ? 'writing' : ready ? 'ready' : 'starting';
  const order: Phase[] = ['writing', 'starting', 'ready'];
  const reached = (p: Phase) => phase !== 'failed' && order.indexOf(phase) >= order.indexOf(p);

  const shown = plan.screens.slice(0, 3);
  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      setScale(Math.max(0.36, Math.min(0.72, (r.height - 150) / 728, (r.width - 120) / (Math.max(shown.length, 1) * 352))));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [shown.length]);

  const root = app?.root ?? 'apps/…';
  const steps: Step[] = [
    { title: 'Making the folder', detail: `${root} from the Expo template` },
    { title: 'Writing the screens', detail: plan.screens.join(' · ') },
    { title: 'Starting the app', detail: 'Expo on port 8081, shown in the phone' },
  ];
  const stepState = (i: number) => {
    if (phase === 'failed') return i === 0 ? 'active' : 'todo';
    if (i < 2) return reached('starting') ? 'done' : 'active';
    return reached('ready') ? 'done' : reached('starting') ? 'active' : 'todo';
  };
  const phoneState: BuildState = reached('starting') ? 'built' : phase === 'failed' ? 'hidden' : 'skeleton';

  return (
    <div className="ws-build">
      <aside className="ws-build-log">
        <div className="ws-asked">
          <div className="ws-eyebrow">Building</div>
          <p>{plan.name}</p>
        </div>
        <ol className="ws-steps">
          {steps.map((s, i) => {
            const state = stepState(i);
            return (
              <li key={s.title} className={`ws-${state}`}>
                <span className="ws-s-ico">{state === 'done' ? <Icon.check /> : state === 'active' ? <span className="ws-s-spin" /> : null}</span>
                <div>
                  <div className="ws-s-title">{s.title}</div>
                  {state !== 'todo' && <div className="ws-s-detail">{s.detail}</div>}
                </div>
              </li>
            );
          })}
        </ol>
        {error ? (
          <div className="ws-ready ws-show ws-failed">
            <div className="ws-ready-title">The app was not made.</div>
            <p>{error}</p>
            <button type="button" className="ws-btn" onClick={onBack}>
              Back to the plan
            </button>
          </div>
        ) : (
          <div className={`ws-ready${phase === 'ready' ? ' ws-show' : ''}`}>
            <div className="ws-ready-title">{plan.name} is running.</div>
            <p>Add screens and link them on the graph. Each change is written to the app's code.</p>
            <button type="button" className="ws-btn ws-primary ws-cta" onClick={() => app && onDone(app)} disabled={!app}>
              Open Build
              <span className="ws-cta-arrow">→</span>
            </button>
          </div>
        )}
      </aside>

      <section className="ws-build-stage" ref={stageRef}>
        <div className="ws-stage-head">
          <span className="ws-eyebrow">{phase === 'ready' ? 'Built' : phase === 'failed' ? 'Stopped' : 'Building'}</span>
          {app && phase !== 'ready' ? (
            <button type="button" className="ws-skip" onClick={() => onDone(app)}>
              Open Build now
            </button>
          ) : null}
          <span className="ws-progress">
            <i style={{ transform: `scaleX(${phase === 'ready' ? 1 : phase === 'starting' ? 0.66 : 0.2})` }} />
          </span>
        </div>
        <div className="ws-screens">
          {shown.map(title => (
            <MiniPhone key={title} scale={scale} state={phoneState} label={title} skeleton={<ScreenSkeleton />}>
              <BlankScreen title={title} />
            </MiniPhone>
          ))}
        </div>
      </section>
    </div>
  );
}
