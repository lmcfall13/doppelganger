import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { accuracyText, actions, differenceLines, ignoredLine, importApi, importUrlError, problemLines, steps, type AccuracyRow, type AdaptationView } from './importFlow';
import './import.css';

// The Import page (vault/Specs/Import Spec.md): paste a GitHub address, and the project comes in, out of git.
// The agent, in its panel, reads it and proposes a plan; the person approves it once here; then it is installed,
// its tests are run before and after, and what was done is shown, checked against the files. Every rule is the
// server's; this only shows where things stand and offers the next step.

interface Props {
  /** The open project's slug, and whether it can be adapted (it was imported). */
  activeSlug: string | null;
  /** Called after a project is brought in: the page opens it, so the agent can work on it. */
  onImported: (slug: string) => void;
  /** Called when something the project list shows may have changed. */
  onChanged: () => void;
}

export function ImportView({ activeSlug, onImported, onChanged }: Props) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<AdaptationView | null>(null);
  // The server says 409 for a project that was not imported. That is not an error: there is just nothing to show.
  const [notImported, setNotImported] = useState(false);
  const [rows, setRows] = useState<AccuracyRow[] | null>(null);

  const refresh = useCallback(async () => {
    try {
      const found = await importApi.view();
      if ('imported' in found) {
        setView(null);
        setRows(null);
        setNotImported(true);
        return;
      }
      setView(found);
      setNotImported(false);
      const accuracy = await importApi.accuracy();
      setRows('rows' in accuracy ? accuracy.rows : null);
    } catch {
      // The server could not be asked: keep showing what there is.
    }
  }, []);
  // The agent works while this is open, so what it logs and proposes arrives by looking again.
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), 2500);
    return () => clearInterval(timer);
  }, [refresh, activeSlug]);

  const run = async (name: string, work: () => Promise<unknown>) => {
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
    void run('import', async () => {
      const imported = await importApi.import(url);
      setUrl('');
      onChanged();
      onImported(imported.project.slug);
    });
  };

  return (
    <ImportPage
      url={url}
      busy={busy}
      error={error}
      view={view}
      rows={rows}
      notImported={notImported}
      onUrl={setUrl}
      onSubmit={submit}
      onApprove={() => void run('approve', importApi.approve)}
      onCancel={() => void run('cancel', importApi.cancel)}
      onInstall={() => void run('install', importApi.install)}
      onBaseline={() => void run('baseline', importApi.baseline)}
      onVerify={() => void run('verify', importApi.verify)}
    />
  );
}

export interface PageProps {
  url: string;
  /** What is being done now (`import`, `install`, …), or null. Buttons wait while it is. */
  busy: string | null;
  error: string | null;
  view: AdaptationView | null;
  rows: AccuracyRow[] | null;
  notImported: boolean;
  onUrl: (url: string) => void;
  onSubmit: (e: FormEvent) => void;
  onApprove: () => void;
  onCancel: () => void;
  onInstall: () => void;
  onBaseline: () => void;
  onVerify: () => void;
}

/** What the page shows, from what the server said. No state of its own, so it can be drawn from any state. */
export function ImportPage({ url, busy, error, view, rows, notImported, onUrl, onSubmit, onApprove, onCancel, onInstall, onBaseline, onVerify }: PageProps) {
  const can = view ? actions(view) : null;
  return (
    <div className="imp-root">
      <h1>Import a project</h1>
      <p className="imp-lede">
        Bring in an app from GitHub. It is kept out of git, and Doppelgänger never reads its code itself: the agent writes small adapters for it, and Doppelgänger reads only what they say.
        Where an adapter can't read something exactly, it says so instead of guessing.
      </p>

      <form className="imp-card imp-form" onSubmit={onSubmit} aria-label="Import from GitHub">
        <input type="url" value={url} placeholder="https://github.com/owner/repo" aria-label="GitHub address" onChange={(e) => onUrl(e.target.value)} disabled={busy !== null} />
        <button type="submit" className="imp-btn is-primary" disabled={busy !== null || url.trim() === ''}>
          {busy === 'import' ? 'Importing…' : 'Import'}
        </button>
      </form>
      {error ? <p className="imp-error" role="alert">{error}</p> : null}

      {view ? (
        <>
          <h2>Where it stands</h2>
          <div className="imp-card">
            <ol className="imp-steps">
              {steps(view).map((step) => (
                <li key={step.key} className={`imp-step is-${step.state}`}>
                  <span className="imp-mark" aria-hidden="true" />
                  <span>
                    {step.title}
                    <small>{step.note}</small>
                  </span>
                </li>
              ))}
            </ol>
          </div>

          {view.plan && view.plan.status !== 'cancelled' ? (
            <>
              <h2>The plan</h2>
              <div className="imp-card">
                <ul className="imp-plan">
                  {view.plan.lines.map((line, i) => (
                    <li key={i}>
                      <details>
                        <summary>{line.summary}</summary>
                        {line.details.length ? <ul>{line.details.map((detail, j) => <li key={j}>{detail}</li>)}</ul> : null}
                      </details>
                    </li>
                  ))}
                </ul>
                <p className="imp-warn">Installing and starting run the project's own code on this machine. Approving covers the whole plan, once.</p>
                <div className="imp-actions">
                  <button type="button" className="imp-btn is-primary" disabled={!can?.approve || busy !== null} onClick={onApprove}>Approve</button>
                  <button type="button" className="imp-btn" disabled={!can?.cancel || busy !== null} onClick={onCancel}>Cancel</button>
                </div>
              </div>
            </>
          ) : null}

          <h2>Next</h2>
          <div className="imp-card">
            <div className="imp-actions" style={{ marginTop: 0 }}>
              <button type="button" className="imp-btn" disabled={!can?.install || busy !== null} onClick={onInstall}>{busy === 'install' ? 'Installing…' : 'Install'}</button>
              <button type="button" className="imp-btn" disabled={!can?.baseline || busy !== null} onClick={onBaseline}>{busy === 'baseline' ? 'Running tests…' : 'Run tests (before)'}</button>
              <button type="button" className="imp-btn" disabled={!can?.verify || busy !== null} onClick={onVerify}>{busy === 'verify' ? 'Running tests…' : 'Run tests again (after)'}</button>
            </div>
            {view.install && !view.install.ok ? <p className="imp-error">{view.install.stopped}{view.install.steps.at(-1)?.tail ? ` — ${view.install.steps.at(-1)!.tail.split('\n').slice(-2).join(' ')}` : ''}</p> : null}
            {view.tests.comparison ? (
              <p className={view.tests.comparison.same ? 'imp-note imp-ok' : 'imp-note imp-bad'}>
                {view.tests.comparison.same
                  ? `The same ${view.tests.comparison.after.total} tests, with the same results, before and after.`
                  : `Not the same: ${differenceLines(view.tests.comparison).join('; ')}.`}
              </p>
            ) : null}
            {view.tests.comparison && ignoredLine(view.tests.comparison) ? <p className="imp-note">{ignoredLine(view.tests.comparison)}</p> : null}
          </div>

          <h2>What was done</h2>
          <div className="imp-card">
            {view.changes.length === 0 ? (
              <p className="imp-note" style={{ margin: 0 }}>Nothing yet. The agent logs each change here, with the files and why.</p>
            ) : (
              <ul className="imp-log">
                {view.changes.map((change) => (
                  <li key={change.id}>
                    <strong>{change.adapter}</strong>: {change.reason}
                    <br />
                    <code>{change.files.join(', ')}</code>
                  </li>
                ))}
              </ul>
            )}
            {problemLines(view.check).map((line) => <p key={line} className="imp-error" role="alert">{line}</p>)}
          </div>

          {rows && rows.length ? (
            <>
              <h2>How much it reads</h2>
              <div className="imp-card">
                <table className="imp-table">
                  <thead>
                    <tr><th>What</th><th>The app has</th><th>Found by its adapter</th><th>Counted by</th></tr>
                  </thead>
                  <tbody>
                    {rows.map((row) => (
                      <tr key={row.what}>
                        <th scope="row">{row.what}</th>
                        <td>{row.appHas}</td>
                        <td className={row.found === null ? 'imp-bad' : undefined}>{accuracyText(row)}</td>
                        <td className="method">{row.method}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className="imp-note">The app's numbers are counted straight from its code with a count of their own, not by the adapters, and are approximate.</p>
              </div>
            </>
          ) : null}
        </>
      ) : notImported ? (
        <p className="imp-note" style={{ marginTop: 24 }}>The open project was not imported. Import one above, or open an imported project from the switcher.</p>
      ) : null}
    </div>
  );
}
