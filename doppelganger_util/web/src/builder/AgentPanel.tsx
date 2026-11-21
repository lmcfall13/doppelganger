import { useEffect, useState, type FormEvent } from 'react';
import { appsApi, type AppInfo, type Screen, type ScreenMap, type WriteResult } from '../apps';
import { Icon } from '../workstation/icons';

// The selected screen's panel: describe what the screen should do, and the
// agent rewrites that one file. It may also make new screens, which
// Doppelgänger adds to the app. Doppelgänger puts back anything else it
// touched, checks the screen still typechecks and keeps its links, and keeps
// one Undo.

interface Props {
  app: AppInfo;
  agent: string | null;
  screen: Screen;
  onWritten: (map: ScreenMap) => void;
  onClose: () => void;
  /** Opens the code behind this screen in the Workstation. */
  onOpenCode: () => void;
}

export function AgentPanel({ app, agent, screen, onWritten, onClose, onOpenCode }: Props) {
  const [instruction, setInstruction] = useState('');
  const [started, setStarted] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<WriteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (started === null) return;
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - started) / 1000)), 500);
    return () => clearInterval(timer);
  }, [started]);

  const write = (e: FormEvent) => {
    e.preventDefault();
    if (!instruction.trim() || started !== null) return;
    setStarted(Date.now());
    setElapsed(0);
    setError(null);
    setResult(null);
    appsApi
      .writeScreen(app.slug, screen.name, instruction.trim())
      .then(
        next => {
          setResult(next);
          onWritten(next.screens);
        },
        (err: Error) => setError(err.message),
      )
      .finally(() => setStarted(null));
  };

  const undo = () =>
    appsApi.undo(app.slug, screen.name).then(
      map => {
        onWritten(map);
        setResult(null);
      },
      (err: Error) => setError(err.message),
    );

  return (
    <aside className="ws-bv-agent" aria-label={`Write ${screen.title}`}>
      <div className="ws-bv-agent-head">
        <div>
          <div className="ws-eyebrow">{agent ? `Ask ${agent}` : 'Agent'}</div>
          <div className="ws-bv-agent-title">
            Write <strong>{screen.title}</strong> <code>{screen.file}</code>
          </div>
        </div>
        <button type="button" className="ws-btn" onClick={onOpenCode}>
          See its code in the Workstation →
        </button>
        <button type="button" className="ws-bv-icon" aria-label="Close" onClick={onClose}>
          <Icon.x />
        </button>
      </div>

      {!agent ? (
        <p className="ws-bv-agent-note">No agent is set up, so screens are written only from templates. Start Doppelgänger without DG_AGENT=none.</p>
      ) : (
        <form onSubmit={write}>
          <textarea
            value={instruction}
            onChange={e => setInstruction(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) write(e);
            }}
            rows={3}
            placeholder={`What should ${screen.title} show? e.g. today's habits as a checklist, with a streak count at the top`}
            aria-label={`What ${screen.title} should do`}
            disabled={started !== null}
          />
          <div className="ws-bv-agent-foot">
            <span className="ws-bv-hint">
              {started !== null ? (
                <>
                  <span className="ws-s-spin" /> Writing {screen.title}… {elapsed}s (usually 20–60s)
                </>
              ) : (
                'Changes only this screen’s file, and adds any new screen it needs. ⌘ Return to send.'
              )}
            </span>
            <button type="submit" className="ws-btn ws-primary" disabled={!instruction.trim() || started !== null}>
              Write it
            </button>
          </div>
        </form>
      )}

      {error ? (
        <p className="ws-bv-agent-error" role="alert">
          {error}
        </p>
      ) : null}

      {result ? (
        <div className="ws-bv-agent-result">
          <p>
            <Icon.check /> {result.run.summary || 'Done.'}{' '}
            <span className="ws-bv-hint">
              {Math.round(result.run.durationMs / 1000)}s{result.run.costUsd !== null ? ` · $${result.run.costUsd.toFixed(3)}` : ''}
            </span>
          </p>
          {result.added?.length ? (
            <p className="ws-bv-agent-added">
              <Icon.plus /> Added {result.added.length === 1 ? 'a new screen' : `${result.added.length} new screens`} to the app: {result.added.join(', ')}
            </p>
          ) : null}
          {result.restored.length ? (
            <p className="ws-bv-hint">Put back files it was not asked to change: {result.restored.join(', ')}</p>
          ) : null}
          {result.problems.length ? (
            <ul className="ws-bv-agent-problems">
              {result.problems.map(p => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : (
            <p className="ws-bv-hint">It typechecks and keeps its links.</p>
          )}
          {result.canUndo ? (
            <button type="button" className="ws-btn" onClick={() => void undo()}>
              Undo
            </button>
          ) : null}
        </div>
      ) : null}
    </aside>
  );
}
