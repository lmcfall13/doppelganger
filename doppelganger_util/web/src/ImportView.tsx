import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { accuracyText, actions, activityOf, differenceLines, ignoredLine, importApi, importUrlError, missingKeys, neededKeys, problemLines, repoName, startingSteps, steps, type AccuracyRow, type Activity, type AdaptationView } from './importFlow';
import { useChat } from './workstation/chat/store';
import { Icon } from './workstation/icons';
import './workstation/workstation.css';
import './workstation/composer/composer.css';
import './import.css';

// The Import page (vault/Specs/Import Spec.md), in the look of the rest of the app (the start screen's serif heading, prompt
// box and step list). The person pastes an address and approves the plan: those are the only two things they do. The page
// sends the agent each next message itself (the way Build hands work to the agent), and then just shows how it is going.
// Every rule is the server's.

interface Props {
  /** The open project, and whether it is the one being shown. */
  activeSlug: string | null;
  activeName: string | null;
  /** After a project is brought in: open it, show the agent, and send it the message that starts the work. */
  onImported: (slug: string, handoff: string) => void;
  /** After Approve: send the agent the message that sends it on. */
  onApproved: (handoff: string) => void;
  /** Open the project in the Workstation. */
  onOpen: () => void;
  /** When something the project list shows may have changed. */
  onChanged: () => void;
}

export function ImportView({ activeSlug, activeName, onImported, onApproved, onOpen, onChanged }: Props) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<AdaptationView | null>(null);
  const [rows, setRows] = useState<AccuracyRow[] | null>(null);
  // Importing another project, while one is being shown.
  const [adding, setAdding] = useState(false);
  // The name of a project being brought in, from the moment the button is pressed until it can be asked about, so the page
  // answers at once instead of staying as it was.
  const [starting, setStarting] = useState<string | null>(null);
  const chat = useChat();
  const activity = activityOf(chat.turns, chat.live, chat.running);

  const refresh = useCallback(async () => {
    try {
      const found = await importApi.view();
      if ('imported' in found) {
        setView(null);
        setRows(null);
        return;
      }
      setView(found);
      setStarting(null);
      const accuracy = await importApi.accuracy();
      setRows('rows' in accuracy ? accuracy.rows : null);
    } catch {
      // The server could not be asked: keep showing what there is.
    }
  }, []);
  // The agent works while this is open, so what it proposes and logs arrives by looking again.
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 2500);
    return () => clearInterval(timer);
  }, [refresh, activeSlug]);

  const run = async (name: string, work: () => Promise<void>) => {
    setBusy(name);
    setError(null);
    try {
      await work();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const problem = importUrlError(url);
    if (problem) return setError(problem);
    setStarting(repoName(url));
    setAdding(false);
    void run('import', async () => {
      try {
        const imported = await importApi.import(url);
        setUrl('');
        onChanged();
        onImported(imported.project.slug, imported.handoff);
      } catch (e) {
        // It did not come in: back to the address box, with why.
        setStarting(null);
        throw e;
      }
    });
  };

  return (
    <ImportPage
      url={url}
      busy={busy}
      error={error}
      view={view}
      rows={rows}
      name={starting && !view ? starting : activeName}
      adding={adding}
      starting={starting !== null && view === null}
      activity={activity}
      onUrl={setUrl}
      onSubmit={submit}
      onApprove={() =>
        void run('approve', async () => {
          const plan = await importApi.approve();
          if (plan.handoff) onApproved(plan.handoff);
        })
      }
      onCancel={() => void run('cancel', async () => void (await importApi.cancel()))}
      onSaveKey={(name, value) => run('key', async () => void (await importApi.saveKey(name, value)))}
      onOpen={onOpen}
      onAdd={() => setAdding(true)}
    />
  );
}

export interface PageProps {
  url: string;
  /** What is being done now (`import`, `approve`, `cancel`), or null. Buttons wait while it is. */
  busy: string | null;
  error: string | null;
  view: AdaptationView | null;
  rows: AccuracyRow[] | null;
  /** The open project's name. */
  name: string | null;
  /** A project is being brought in and cannot be asked about yet. */
  starting: boolean;
  /** What the agent is doing, from the conversation; null when it has not been asked anything. */
  activity: Activity | null;
  /** Show the address box even though a project is being shown. */
  adding: boolean;
  onUrl: (url: string) => void;
  onSubmit: (e: FormEvent) => void;
  onApprove: () => void;
  onCancel: () => void;
  /** Gives the app one key; resolves when it is saved. */
  onSaveKey: (name: string, value: string) => Promise<void>;
  onOpen: () => void;
  onAdd: () => void;
}

/** What the page shows, from what the server said. No state of its own, so it can be drawn from any state. */
export function ImportPage(props: PageProps) {
  const showForm = (props.view === null && !props.starting) || props.adding;
  return <div className="ws-root ws-composer">{showForm ? <Home {...props} /> : <Progress {...props} />}</div>;
}

/** The address box, in the start screen's prompt box. */
function Home({ url, busy, error, onUrl, onSubmit, view }: PageProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const submitOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) onSubmit(e);
  };
  return (
    <div className="ws-compose">
      <div className="ws-compose-inner">
        <h1 className="ws-hero">{view ? 'Bring in another app' : 'Bring in an app'}</h1>
        <p className="ws-lede">
          Paste a GitHub address. The agent reads the app and writes small adapters for it; Doppelgänger then reads the app only through them, and says where it can&apos;t read something exactly.
        </p>
        <form className={`ws-prompt-box${url.trim() ? ' ws-has' : ''}`} onSubmit={onSubmit} aria-label="Import from GitHub">
          <textarea ref={ref} rows={1} value={url} placeholder="https://github.com/owner/repo" aria-label="GitHub address" disabled={busy !== null} onChange={(e) => onUrl(e.target.value)} onKeyDown={submitOnEnter} />
          <div className="ws-prompt-foot">
            <span className="ws-kbd-hint">
              <kbd>Return</kbd> to import · kept out of git
            </span>
            <button className="ws-send" type="submit" disabled={busy !== null || url.trim() === ''} aria-label="Import">
              <Icon.arrowUp />
            </button>
          </div>
        </form>
        {busy === 'import' ? <p className="ws-imp-note">Bringing it in…</p> : null}
        {error ? (
          <p className="ws-imp-error" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** How an import is going: the steps, the plan to approve, and, when it is done, what the agent did. */
function Progress({ view, rows, name, busy, error, activity, onApprove, onCancel, onSaveKey, onOpen, onAdd }: PageProps) {
  // Straight after the button is pressed there is no project to ask about yet: show the first step under way.
  if (!view) {
    return (
      <div className="ws-imp-page">
        <div className="ws-imp-col">
          <div className="ws-eyebrow">Importing</div>
          <h1 className="ws-home-title">{name ?? 'Your project'}</h1>
          <StepList list={startingSteps()} />
          {error ? <p className="ws-imp-error" role="alert">{error}</p> : null}
        </div>
      </div>
    );
  }
  const can = actions(view);
  const problems = problemLines(view.check);
  const finished = view.finished ?? null;
  return (
    <div className="ws-imp-page">
      <div className="ws-imp-col">
        <div className="ws-eyebrow">{finished ? 'Imported' : 'Importing'}</div>
        <h1 className="ws-home-title">{name ?? 'Your project'}</h1>

        <StepList list={steps(view)} />

        {activity && !finished ? <AgentFeed activity={activity} /> : null}

        {view.plan && view.plan.status === 'open' && !finished ? (
          <section className="ws-imp-card" aria-label="The plan">
            <div className="ws-eyebrow">The plan</div>
            <ul className="ws-imp-plan">
              {view.plan.lines.map((line, i) => (
                <li key={i}>
                  <details>
                    <summary>{line.summary}</summary>
                    {line.details.length ? <ul>{line.details.map((detail, j) => <li key={j}>{detail}</li>)}</ul> : null}
                  </details>
                </li>
              ))}
            </ul>
            <p className="ws-imp-warn">Installing and starting run the app&apos;s own code on this machine. Approving covers the whole plan, once, and the agent writes only adapters and test files, never the app&apos;s own code.</p>
            <div className="ws-imp-actions">
              <button type="button" className="ws-btn ws-primary ws-cta" disabled={!can.approve || busy !== null} onClick={onApprove}>
                Approve
                <span className="ws-cta-arrow">→</span>
              </button>
              <button type="button" className="ws-btn" disabled={!can.cancel || busy !== null} onClick={onCancel}>
                Cancel
              </button>
            </div>
          </section>
        ) : null}

        {error ? <p className="ws-imp-error" role="alert">{error}</p> : null}
        {problems.map((line) => <p key={line} className="ws-imp-error" role="alert">{line}</p>)}
        {view.tests.comparison && !view.tests.comparison.same ? (
          <p className="ws-imp-error" role="alert">Not the same tests, or results, before and after: {differenceLines(view.tests.comparison).join('; ')}.</p>
        ) : null}
        {view.tests.comparison && ignoredLine(view.tests.comparison) ? <p className="ws-imp-note">{ignoredLine(view.tests.comparison)}</p> : null}

        {finished ? (
          <section className="ws-imp-card ws-imp-done" aria-label="Done">
            <div className="ws-ready-title">{name ?? 'It'} is ready.</div>
            <p className="ws-imp-summary">{finished.summary}</p>
            <div className="ws-imp-actions">
              <button type="button" className="ws-btn ws-primary ws-cta" onClick={onOpen}>
                Open in the Workstation
                <span className="ws-cta-arrow">→</span>
              </button>
            </div>
          </section>
        ) : null}

        {view.plan?.status === 'approved' && neededKeys(view).length ? <KeysCard keys={neededKeys(view)} missing={missingKeys(view).length} busy={busy !== null} onSave={onSaveKey} /> : null}

        {rows && rows.length && (finished || (view.adapters ?? []).some((adapter) => adapter.status === 'ok')) ? (
          <section className="ws-imp-card" aria-label="How much it reads">
            <div className="ws-eyebrow">How much it reads</div>
            <table className="ws-imp-table">
              <thead>
                <tr>
                  <th>What</th>
                  <th>The app has</th>
                  <th>Found</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.what} title={row.method}>
                    <th scope="row">{row.what}</th>
                    <td>{row.appHas}</td>
                    <td className={row.found === null ? 'ws-imp-bad' : undefined}>{accuracyText(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="ws-imp-note">The app&apos;s numbers are counted straight from its code, with a count of their own and not by the adapters, so they are approximate. Hover a row to see how.</p>
          </section>
        ) : null}

        {view.changes.length ? (
          <details className="ws-imp-card ws-imp-log">
            <summary>What the agent changed ({view.changes.length})</summary>
            <ul>
              {view.changes.map((change) => (
                <li key={change.id}>
                  <strong>{change.adapter}</strong>: {change.reason}
                  <code>{change.files.join(', ')}</code>
                </li>
              ))}
            </ul>
          </details>
        ) : null}

        <button type="button" className="ws-btn ws-imp-another" onClick={onAdd}>
          Import another app
        </button>
      </div>
    </div>
  );
}

/** The steps, as the start screen's build progress shows its own. */
function StepList({ list }: { list: ReturnType<typeof steps> }) {
  return (
    <ol className="ws-steps">
      {list.map((step) => (
        <li key={step.key} className={`ws-${step.state}`}>
          <span className="ws-s-ico">{step.state === 'done' ? <Icon.check /> : step.state === 'active' ? <span className="ws-s-spin" /> : null}</span>
          <div>
            <div className="ws-s-title">{step.title}</div>
            {step.detail.map((line) => (
              <div key={line} className="ws-s-detail">
                {line}
              </div>
            ))}
          </div>
        </li>
      ))}
    </ol>
  );
}

/** What the agent is doing, as it happens: the things it is looking at and doing, and the words as they arrive. */
function AgentFeed({ activity }: { activity: Activity }) {
  return (
    <section className="ws-imp-card ws-imp-feed" aria-label="What the agent is doing" aria-live="polite">
      <div className="ws-imp-feed-head">
        {activity.working ? <span className="ws-s-spin" aria-hidden="true" /> : null}
        <span className="ws-eyebrow">{activity.working ? 'The agent is working' : 'The agent has stopped and is waiting'}</span>
      </div>
      {activity.tools.length ? (
        <ul className="ws-imp-tools">
          {activity.tools.map((tool, i) => (
            <li key={i} className="ws-tool-chip" title={tool.on ? `${tool.label}: ${tool.on}` : tool.label}>
              <span>{tool.label}</span>
              {tool.on ? <code>{tool.on}</code> : null}
            </li>
          ))}
        </ul>
      ) : activity.working && !activity.text ? (
        <p className="ws-imp-note">Starting up…</p>
      ) : null}
      {activity.text ? (
        <p className={`ws-imp-live${activity.working ? ' ws-typing' : ''}`}>{activity.text}</p>
      ) : null}
    </section>
  );
}

/** The keys the app cannot do without (a database address, a login secret): the person gives them here, and they stay on this machine. */
function KeysCard({ keys, missing, busy, onSave }: { keys: { name: string; why: string; set: boolean }[]; missing: number; busy: boolean; onSave: (name: string, value: string) => Promise<void> }) {
  const [typed, setTyped] = useState<Record<string, string>>({});
  return (
    <section className="ws-imp-card" aria-label="Keys the app needs">
      <div className="ws-eyebrow">Keys the app needs</div>
      <p className="ws-imp-note">
        {missing
          ? 'The app will not run properly without these. Give them here: they are kept only on this machine, in the project\'s folder, out of git, and the app restarts with them.'
          : 'All given. They are kept only on this machine.'}
      </p>
      <ul className="ws-imp-keys">
        {keys.map((key) => (
          <li key={key.name}>
            <div className="ws-imp-key-head">
              <code>{key.name}</code>
              {key.set ? <span className="ws-imp-given">Given</span> : null}
            </div>
            <div className="ws-s-detail">{key.why}</div>
            {key.set ? null : (
              <form
                className="ws-imp-key-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  const value = (typed[key.name] ?? '').trim();
                  if (value) void onSave(key.name, value).then(() => setTyped((now) => ({ ...now, [key.name]: '' })));
                }}
              >
                <input
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label={key.name}
                  placeholder="Paste its value"
                  value={typed[key.name] ?? ''}
                  disabled={busy}
                  onChange={(e) => setTyped((now) => ({ ...now, [key.name]: e.target.value }))}
                />
                <button type="submit" className="ws-btn" disabled={busy || !(typed[key.name] ?? '').trim()}>
                  Save
                </button>
              </form>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
