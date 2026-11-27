import { useEffect, useState } from 'react';
import type { BriefInput, BriefStatus, ContractRoute, DesignBrief, ScreenMap } from '../projects';
import { Icon } from '../workstation/icons';

// Design briefs on the Design tab (vault/Decisions/0040): how a design goes from the Design agent
// to the Build agent. The Design agent drafts one; here the person checks it and hands it off
// with Ready to build. Its contract is the fake routes no server route answers yet, worked out
// by the server, with what each takes and returns as the Design agent (or the person) wrote it.

export const STATUS_TEXT: Record<BriefStatus, string> = {
  draft: 'Draft',
  building: 'With the Build agent',
  needs_design: 'Back for design',
  testing: 'Ready to test',
  done: 'Done',
};

const same = (route: string) => route.trim().replace(/:[^/\s]+/g, ':').toUpperCase();

/**
 * The routes a brief can take on: each open route no other handed-off brief already carries, with
 * the brief's notes on it where there are some.
 */
export function contractRows(openRoutes: string[], notes: ContractRoute[], carried: string[] = []): ContractRoute[] {
  const taken = new Set(carried.map(same));
  return openRoutes
    .filter(route => !taken.has(same(route)) || notes.some(note => same(note.route) === same(route)))
    .map(route => notes.find(note => same(note.route) === same(route)) ?? { route, takes: '', returns: '', why: '' });
}

/** The rows the person or the Design agent wrote something on: the routes this brief claims. */
export function claimed(rows: ContractRoute[]): ContractRoute[] {
  return rows.filter(row => row.takes.trim() || row.returns.trim() || row.why.trim());
}

/** Briefs waiting on the person: drafts to hand off, ones sent back for design, and built ones to test. */
export function waitingOnYou(briefs: DesignBrief[]): DesignBrief[] {
  return briefs.filter(brief => brief.status === 'draft' || brief.status === 'needs_design' || brief.status === 'testing');
}

export interface BriefActions {
  draft: (body: BriefInput & { title: string }) => Promise<DesignBrief>;
  update: (id: string, body: BriefInput) => Promise<DesignBrief>;
  remove: (id: string) => Promise<unknown>;
  /** Hand it to the Build agent. */
  build: (id: string) => Promise<unknown>;
  /** Hand it to the Test agent. */
  test: (id: string) => Promise<unknown>;
}

/** The briefs, and the one being looked at: a draft to edit and hand off, or one handed off to follow. */
export function BriefsDialog({ map, actions, onClose }: { map: ScreenMap; actions: BriefActions; onClose: () => void }) {
  const [picked, setPicked] = useState<string>(() => waitingOnYou(map.briefs)[0]?.id ?? map.briefs.at(-1)?.id ?? 'new');
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const brief = map.briefs.find(each => each.id === picked) ?? null;
  return (
    <div className="ws-bv-modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="ws-bv-modal ws-bv-briefs" role="dialog" aria-modal="true" aria-labelledby="ws-bv-briefs-title">
        <div className="ws-bv-briefs-head">
          <h2 id="ws-bv-briefs-title">Design briefs</h2>
          <button type="button" className="ws-bv-bar-icon" onClick={onClose} aria-label="Close">
            <Icon.x />
          </button>
        </div>
        <p className="ws-muted">A brief hands a finished design to the Build agent. Its contract is what the design still needs from the server: the fake routes no server route answers yet.</p>
        <div className="ws-bv-briefs-body">
          <ul className="ws-bv-briefs-list" aria-label="Briefs">
            {map.briefs.map(each => (
              <li key={each.id}>
                <button type="button" className={each.id === picked ? 'is-on' : ''} onClick={() => setPicked(each.id)}>
                  <span>{each.title}</span>
                  <span className={`ws-bv-brief-status ws-bv-brief-${each.status}`}>{STATUS_TEXT[each.status]}</span>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className={picked === 'new' ? 'is-on' : ''} onClick={() => setPicked('new')}>
                <Icon.plus /> New brief
              </button>
            </li>
          </ul>
          {brief && brief.status !== 'draft' && brief.status !== 'needs_design' ? (
            <SentBrief key={brief.id} brief={brief} map={map} actions={actions} onClose={onClose} />
          ) : (
            <BriefEditor key={brief?.id ?? 'new'} brief={brief} map={map} actions={actions} onSaved={setPicked} onClose={onClose} />
          )}
        </div>
      </div>
    </div>
  );
}

/** A draft, or one sent back for design: what it covers and the contract, then Ready to build. */
function BriefEditor({ brief, map, actions, onSaved, onClose }: { brief: DesignBrief | null; map: ScreenMap; actions: BriefActions; onSaved: (id: string) => void; onClose: () => void }) {
  const [title, setTitle] = useState(brief?.title ?? '');
  const [summary, setSummary] = useState(brief?.summary ?? '');
  const [screens, setScreens] = useState<string[]>(brief?.screens ?? []);
  const [limits, setLimits] = useState(brief?.limits ?? '');
  const carried = map.briefs.filter(other => other.id !== brief?.id && other.status !== 'draft' && other.status !== 'done').flatMap(other => other.routes.map(route => route.route));
  const [routes, setRoutes] = useState<ContractRoute[]>(() => contractRows(map.openRoutes, brief?.routes ?? [], carried));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Only the routes with something written on them are this brief's. With none, it takes every open route left.
  const body = (): BriefInput & { title: string } => ({ title: title.trim(), summary, screens, limits, routes: claimed(routes) });

  const save = async () => {
    const saved = brief ? await actions.update(brief.id, body()) : await actions.draft(body());
    onSaved(saved.id);
    return saved;
  };
  const run = (work: () => Promise<unknown>) => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    work()
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  const setRoute = (index: number, field: keyof ContractRoute, value: string) => setRoutes(current => current.map((route, i) => (i === index ? { ...route, [field]: value } : route)));

  return (
    <form
      className="ws-bv-brief"
      onSubmit={e => {
        e.preventDefault();
        run(save);
      }}
    >
      {brief?.status === 'needs_design' ? <p className="ws-bv-warn">Sent back for design: {brief.note}</p> : null}
      <label>
        <span>Title</span>
        <input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="Adding and editing to-dos" />
      </label>
      <label>
        <span>What the design does</span>
        <textarea rows={2} value={summary} onChange={e => setSummary(e.target.value)} placeholder="Add a to-do from the list, and tick it off" />
      </label>
      <fieldset>
        <legend>Screens it covers</legend>
        <div className="ws-bv-brief-screens">
          {map.screens
            .filter(screen => screen.status !== 'gone')
            .map(screen => (
              <label key={screen.name} className="ws-bv-brief-check">
                <input
                  type="checkbox"
                  checked={screens.includes(screen.name)}
                  onChange={e => setScreens(current => (e.target.checked ? [...current, screen.name] : current.filter(name => name !== screen.name)))}
                />
                {screen.title}
              </label>
            ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>The contract: what the design needs from the server</legend>
        <p className="ws-muted">Write on the routes this brief covers. With none written on, it takes every route here.</p>
        {routes.length ? (
          <ul className="ws-bv-brief-routes">
            {routes.map((route, i) => (
              <li key={route.route}>
                <code>{route.route}</code>
                <input value={route.takes} onChange={e => setRoute(i, 'takes', e.target.value)} placeholder="Takes" aria-label={`What ${route.route} takes`} />
                <input value={route.returns} onChange={e => setRoute(i, 'returns', e.target.value)} placeholder="Returns" aria-label={`What ${route.route} returns`} />
                <input value={route.why} onChange={e => setRoute(i, 'why', e.target.value)} placeholder="For" aria-label={`What ${route.route} is for`} />
              </li>
            ))}
          </ul>
        ) : (
          <p className="ws-muted">Every fake route already has a server route, so the Build agent has nothing new to build on the server.</p>
        )}
      </fieldset>
      <label>
        <span>What the frontend couldn’t do alone</span>
        <input value={limits} onChange={e => setLimits(e.target.value)} placeholder="Optional" />
      </label>
      {error ? <p className="ws-bv-warn">{error}</p> : null}
      <div className="ws-bv-modal-actions">
        {brief?.status === 'draft' ? (
          <button type="button" className="ws-btn" disabled={busy} onClick={() => run(() => actions.remove(brief.id).then(() => onSaved('new')))}>
            Take it back
          </button>
        ) : null}
        <button type="submit" className="ws-btn" disabled={!title.trim() || busy}>
          Save draft
        </button>
        <button
          type="button"
          className="ws-btn ws-primary"
          disabled={!title.trim() || busy}
          onClick={() => run(() => save().then(saved => actions.build(saved.id)).then(onClose))}
        >
          Ready to build →
        </button>
      </div>
    </form>
  );
}

/** A brief handed off: its frozen contract and files, where it is, and handing it to the Test agent once built. */
function SentBrief({ brief, map, actions, onClose }: { brief: DesignBrief; map: ScreenMap; actions: BriefActions; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const titleOf = (name: string) => map.screens.find(screen => screen.name === name)?.title ?? name;
  return (
    <div className="ws-bv-brief">
      <p>
        <span className={`ws-bv-brief-status ws-bv-brief-${brief.status}`}>{STATUS_TEXT[brief.status]}</span>
        {brief.note ? <span className="ws-muted"> {brief.note}</span> : null}
      </p>
      <h3>{brief.title}</h3>
      {brief.summary ? <p>{brief.summary}</p> : null}
      {brief.screens.length ? <p className="ws-muted">Screens: {brief.screens.map(titleOf).join(', ')}</p> : null}
      <div className="ws-eyebrow">Contract</div>
      {brief.routes.length ? (
        <ul className="ws-bv-brief-sent-routes">
          {brief.routes.map(route => (
            <li key={route.route}>
              <code>{route.route}</code>
              {[route.takes && `takes ${route.takes}`, route.returns && `returns ${route.returns}`, route.why && `for ${route.why}`].filter(Boolean).join('; ')}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ws-muted">Nothing new on the server.</p>
      )}
      {brief.files.length ? <p className="ws-muted">Files the Design agent changed: {brief.files.join(', ')}</p> : null}
      {error ? <p className="ws-bv-warn">{error}</p> : null}
      <div className="ws-bv-modal-actions">
        {brief.status === 'testing' ? (
          <button type="button" className="ws-btn ws-primary" onClick={() => void actions.test(brief.id).then(onClose, (e: Error) => setError(e.message))}>
            Send to the Test agent →
          </button>
        ) : null}
      </div>
    </div>
  );
}
