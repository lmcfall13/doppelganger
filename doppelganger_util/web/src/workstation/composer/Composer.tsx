import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import { nameFromIdea, projectsApi, type ProjectInfo, type ProjectsState } from '../../projects';
import { Icon } from '../icons';
import { BlankScreen, MiniPhone, ScreenSkeleton, type BuildState } from './screens';
import '../workstation.css';
import './composer.css';

// The page's start screen. It lists the projects there are, each a folder in the repo's
// projects/, and offers a new one. The new-project flow is Urja's Composer (origin/Urja),
// made real: describe the app, say what it is called and which screens it should have, and
// Doppelgänger makes the project's folder, projects/<slug>/, from its template (a phone app,
// a server and shared types, like the to-do app) and starts it. The template has a Home
// screen; the other screens are proposed on Build, for the agent to build.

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
  projects: ProjectsState | null;
  /** Called once the new project is made; the page switches to Build. */
  onBuilt: (project: ProjectInfo) => void;
  /** Open a project that already exists, on the Workstation. */
  onOpen: (project: ProjectInfo) => void;
  /** Start on the list, or straight on New project. */
  initialView?: 'projects' | 'new';
}

/** The page's first screen: pick a project, or describe a new app, plan it and watch it get built. */
export function Composer(props: Props) {
  const [view, setView] = useState<'projects' | 'new'>(props.initialView ?? 'projects');
  const [idea, setIdea] = useState<string | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  return (
    <div className="ws-root ws-composer">
      {view === 'projects' ? (
        <ProjectsStage projects={props.projects} onOpen={props.onOpen} onNew={() => setView('new')} />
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

function ProjectsStage({ projects, onOpen, onNew }: { projects: ProjectsState | null; onOpen: (project: ProjectInfo) => void; onNew: () => void }) {
  const list = projects?.projects ?? [];
  return (
    <div className="ws-compose">
      <div className="ws-compose-inner ws-home">
        <section aria-labelledby="ws-projects-title">
          <h2 id="ws-projects-title" className="ws-home-title">
            Projects
          </h2>
          {projects === null ? (
            <p className="ws-lede">Reading the projects…</p>
          ) : (
            <ul className="ws-projects">
              {list.map(project => (
                <li key={project.slug}>
                  <button type="button" className="ws-project" onClick={() => onOpen(project)}>
                    <span className="ws-project-top">
                      <span className="ws-project-name">{project.name}</span>
                    </span>
                    <span className="ws-project-desc">{project.description || 'No description'}</span>
                    <span className="ws-project-foot">
                      <code>{project.root}</code>
                      {projects.active === project.slug ? <span className="ws-project-open">Open now</span> : null}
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
            New project
          </h2>
          <button type="button" className="ws-new-app" onClick={onNew}>
            <span className="ws-new-plus">
              <Icon.plus />
            </span>
            <span>
              <span className="ws-project-name">Start a new project</span>
              <span className="ws-project-desc">Describe it in plain words, choose its screens, and build them with the agent.</span>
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
          Describe it in plain words. Doppelgänger makes a new project in <code>projects/</code>, and you design its screens on Design.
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
          <span>Screens</span>
          <ul className="ws-chips">
            {screens.map(s => (
              <li key={s}>
                {s.toLowerCase() === 'home' ? <em>from the template</em> : <em>proposed</em>}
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
            Make it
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

function BuildStage({ plan, onBack, onDone }: { plan: Plan; onBack: () => void; onDone: (project: ProjectInfo) => void }) {
  const [app, setApp] = useState<ProjectInfo | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.6);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    projectsApi.create({ name: plan.name, description: plan.idea, screens: plan.screens }).then(
      result => setApp(result.project),
      (e: Error) => setError(e.message),
    );
  }, [plan]);

  // Ready means the new project answers, not whichever one was open before.
  useEffect(() => {
    if (!app || ready) return;
    const timer = setInterval(() => {
      projectsApi.list().then(state => setReady(state.active === app.slug && state.ready), () => undefined);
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

  const root = app?.root ?? 'projects/…';
  const steps: Step[] = [
    { title: 'Making the folder', detail: `${root}: a phone app, a server and shared types, from the template` },
    { title: 'Proposing the screens', detail: plan.screens.length > 1 ? `${plan.screens[0]} is built; ${plan.screens.slice(1).join(' · ')} proposed` : `${plan.screens[0]} is built` },
    { title: 'Starting it', detail: 'The server and the phone app, shown in the phone' },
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
            <div className="ws-ready-title">The project was not made.</div>
            <p>{error}</p>
            <button type="button" className="ws-btn" onClick={onBack}>
              Back to the plan
            </button>
          </div>
        ) : (
          <div className={`ws-ready${phase === 'ready' ? ' ws-show' : ''}`}>
            <div className="ws-ready-title">{plan.name} is running.</div>
            <p>Design its screens with the Design agent. Then the Build agent builds what they need in the Workstation, after you approve its plan.</p>
            <button type="button" className="ws-btn ws-primary ws-cta" onClick={() => app && onDone(app)} disabled={!app}>
              Open Design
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
              Open Design now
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
