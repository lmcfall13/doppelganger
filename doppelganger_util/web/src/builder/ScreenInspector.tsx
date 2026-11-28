import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import type { ProjectInfo, Screen, ScreenMap, ScreenStatus } from '../projects';
import { DataItems, DataUses, type DataActions } from './DataInspector';

// The Build tab's inspector: what the selected screen is, whether the code has it yet, what
// is on it and how it joins the rest of the app. A built screen's structure is read from the
// code; a proposed one is what was drawn. A proposed screen can be renamed here; a built
// one's title is in its code, so the agent changes it. A description someone writes is the
// truth about what the screen is for; one the agent writes is a guess until someone edits it.

export interface InspectorActions {
  rename: (name: string, title: string) => Promise<unknown>;
  describe: (name: string, text: string) => Promise<unknown>;
  setDesignNotes: (name: string, text: string) => Promise<unknown>;
  link: (from: string, to: string) => Promise<unknown>;
  /** Accepts a link the Design agent suggested. */
  acceptLink: (from: string, to: string) => Promise<unknown>;
  /** Asks the Design agent where and how the screen should be reached. */
  suggestNavigation: (name: string) => void;
  /** Hands a proposed screen to the Workstation's agent. */
  build: (name: string) => void;
  /** Hands a recorded link to the Workstation's agent, to write its button. */
  buildLink: (from: string, to: string) => void;
  /** Takes back a proposed screen, or lets go of a gone one. */
  cancel: (name: string) => Promise<unknown>;
  cancelLink: (from: string, to: string) => Promise<unknown>;
}

interface Props {
  project: ProjectInfo;
  map: ScreenMap | null;
  /** The features of the open project, for the buttons on a built screen. */
  features: FeatureView[];
  selected: Screen | null;
  onSelect: (name: string) => void;
  onOpenCode: (screen: Screen) => void;
  actions: InspectorActions;
  /** Records what moves between the screens: the same calls the agent's Build tools make. */
  dataActions: DataActions;
}

const STATUS_TEXT: Record<ScreenStatus, string> = {
  proposed: 'Proposed: drawn here, not in the code yet',
  built: 'Built: the code has it',
  gone: 'Gone: it was built, and has left the code',
};

export function ScreenInspector({ project, map, features, selected, onSelect, onOpenCode, actions, dataActions }: Props) {
  const screens = map?.screens ?? [];
  if (!selected) {
    const built = screens.filter(s => s.status === 'built');
    const proposed = screens.filter(s => s.status === 'proposed');
    return (
      <aside className="ws-bv-inspector" aria-label="Inspector">
        <div className="ws-eyebrow">Project</div>
        <h3 className="ws-bv-in-title">{project.name}</h3>
        <dl className="ws-bv-facts">
          <Fact label="Folder">
            <PathCopy path={project.root} />
          </Fact>
          {project.description ? <Fact label="What it’s for">{project.description}</Fact> : null}
          <Fact label="Screens">
            {built.length} built{proposed.length ? `, ${proposed.length} proposed` : ''}
          </Fact>
          {built[0] ? <Fact label="Opens on">{built[0].title}</Fact> : null}
        </dl>
        <p className="ws-bv-hint">Select a screen on the map to see its details. Propose screens and record links here; the agent builds them.</p>
        {map ? <DataItems map={map} actions={dataActions} /> : null}
      </aside>
    );
  }

  const status = selected.status;
  const live = screens.filter(s => s.status !== 'gone' && s.name !== selected.name);
  const opens = selected.links.map(name => screens.find(s => s.name === name) ?? { name, title: name, missing: true as const });
  const openedFrom = screens.filter(s => s.links.includes(selected.name));
  const linkOf = (from: string, to: string) => map?.links.find(link => link.from === from && link.to === to);
  const canOpen = live.filter(s => !selected.links.includes(s.name));
  const canOpenThis = live.filter(s => !s.links.includes(selected.name));
  const mine = status === 'built' && selected.file ? features.filter(f => f.triggers.some(t => t.file === selected.file)) : [];
  const buttons = mine.flatMap(f => f.triggers.filter(t => t.file === selected.file));

  return (
    <aside className="ws-bv-inspector" aria-label="Inspector">
      <div className="ws-eyebrow">Screen</div>
      {status === 'proposed' ? (
        <EditableTitle key={`title-${selected.name}`} title={selected.title} onSave={title => actions.rename(selected.name, title)} />
      ) : (
        <h3 className="ws-bv-in-title" title={status === 'built' ? 'Its title is in its code: ask the agent to change it' : undefined}>
          {selected.title}
        </h3>
      )}
      <p className={`ws-bv-status ws-bv-status-${status}`}>{STATUS_TEXT[status]}</p>
      <Description key={`about-${selected.name}`} screen={selected} actions={actions} />
      {selected.status !== 'gone' ? <DesignNotes key={`notes-${selected.name}`} screen={selected} actions={actions} /> : null}

      <dl className="ws-bv-facts">
        <Fact label="Route name">
          <code title="Links use this name, so it stays the same when the screen is renamed">{selected.name}</code>
        </Fact>
        {status === 'built' ? (
          <Fact label="File">{selected.file ? <PathCopy path={`${project.root}/${selected.file}`} /> : <span className="ws-bv-warn">Not found</span>}</Fact>
        ) : null}
        {status === 'built' ? (
          <Fact label={`Buttons (${buttons.length})`}>
            {buttons.length ? (
              <ul className="ws-bv-in-list">
                {buttons.map(b => (
                  <li key={b.key}>
                    {b.name} <span className="ws-muted">· {b.element}, line {b.line}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="ws-muted">None yet</span>
            )}
          </Fact>
        ) : null}
        <Fact label="Opens">
          <ul className="ws-bv-in-list">
            {opens.map(s => (
              <li key={s.name}>
                {'missing' in s ? (
                  <span className="ws-bv-warn">{s.name}, which doesn’t exist</span>
                ) : (
                  <LinkRow
                    title={`${s.title} →`}
                    link={linkOf(selected.name, s.name)}
                    onSelect={() => onSelect(s.name)}
                    onBuild={() => actions.buildLink(selected.name, s.name)}
                    onAccept={() => actions.acceptLink(selected.name, s.name)}
                    onCancel={() => actions.cancelLink(selected.name, s.name)}
                  />
                )}
              </li>
            ))}
            {!opens.length ? <li className="ws-muted">No record of a screen it opens</li> : null}
            {status !== 'gone' && canOpen.length ? (
              <li>
                <LinkPicker label="+ Add a link to…" options={canOpen} onPick={to => actions.link(selected.name, to)} />
              </li>
            ) : null}
          </ul>
        </Fact>
        <Fact label="Opened from">
          <ul className="ws-bv-in-list">
            {openedFrom.map(s => (
              <li key={s.name}>
                <LinkRow
                  title={`← ${s.title}`}
                  link={linkOf(s.name, selected.name)}
                  onSelect={() => onSelect(s.name)}
                  onBuild={() => actions.buildLink(s.name, selected.name)}
                  onAccept={() => actions.acceptLink(s.name, selected.name)}
                  onCancel={() => actions.cancelLink(s.name, selected.name)}
                />
              </li>
            ))}
            {!openedFrom.length ? <li className="ws-muted">No record of a screen that opens it</li> : null}
            {status !== 'gone' && canOpenThis.length ? (
              <li>
                <LinkPicker label="+ Add a link from…" options={canOpenThis} onPick={from => actions.link(from, selected.name)} />
              </li>
            ) : null}
            {status !== 'gone' ? (
              <li>
                <button type="button" className="ws-bv-in-link" onClick={() => actions.suggestNavigation(selected.name)}>
                  Ask the Design agent where it’s opened from
                </button>
              </li>
            ) : null}
          </ul>
        </Fact>
      </dl>
      {/* The data this screen works with: what it needs to show itself and where that comes
          from, and what it hands on. Shown only here, not on the map (vault/Decisions/0037). */}
      {map ? (
        <section className="ws-bv-in-data" aria-label="Data">
          <div className="ws-eyebrow">Data</div>
          <dl className="ws-bv-facts">
            <DataUses node={selected.name} needs={selected.needs ?? []} provides={selected.provides ?? []} map={map} actions={dataActions} onSelect={onSelect} editable={status !== 'gone'} />
          </dl>
        </section>
      ) : null}
      {status === 'proposed' ? (
        <div className="ws-bv-in-actions">
          <button type="button" className="ws-btn ws-primary" onClick={() => actions.build(selected.name)}>
            Design it with the agent →
          </button>
          <button type="button" className="ws-btn" onClick={() => void actions.cancel(selected.name).catch(() => undefined)}>
            Take it back
          </button>
        </div>
      ) : status === 'built' ? (
        <button type="button" className="ws-btn ws-bv-in-code" onClick={() => onOpenCode(selected)}>
          See its code in the Workstation →
        </button>
      ) : (
        <button type="button" className="ws-btn" onClick={() => void actions.cancel(selected.name).catch(() => undefined)}>
          Forget it
        </button>
      )}
    </aside>
  );
}

/**
 * A link in the inspector: select the other screen, and how it opens. A recorded one can go to the
 * Design agent to make its control, or be removed; a suggested one is accepted or dismissed.
 */
function LinkRow({
  title,
  link,
  onSelect,
  onBuild,
  onAccept,
  onCancel,
}: {
  title: string;
  link?: { how: string; suggested: boolean };
  onSelect: () => void;
  onBuild: () => void;
  onAccept: () => Promise<unknown>;
  onCancel: () => Promise<unknown>;
}) {
  return (
    <span className={`ws-bv-link-row${link?.suggested ? ' ws-bv-link-suggested' : ''}`}>
      <button type="button" className="ws-bv-in-link" onClick={onSelect}>
        {title}
      </button>
      {link?.suggested ? <span className="ws-bv-guess">Suggested</span> : null}
      {link?.suggested ? (
        <>
          <button type="button" className="ws-bv-in-link" onClick={() => void onAccept().catch(() => undefined)}>
            Accept
          </button>
          <button type="button" className="ws-bv-in-link" onClick={() => void onCancel().catch(() => undefined)}>
            Dismiss
          </button>
        </>
      ) : (
        <>
          <button type="button" className="ws-bv-in-link" onClick={onBuild}>
            Design
          </button>
          <button type="button" className="ws-bv-in-link" onClick={() => void onCancel().catch(() => undefined)}>
            Remove
          </button>
        </>
      )}
      {link?.how ? <span className="ws-bv-link-how">{link.how}</span> : null}
    </span>
  );
}

/** The screen's name. Click to edit; Return saves, Escape puts it back. */
function EditableTitle({ title, onSave }: { title: string; onSave: (title: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(title);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => setText(title), [title]);
  useEffect(() => {
    if (editing) input.current?.select();
  }, [editing]);

  const save = () => {
    const clean = text.trim();
    if (!clean || clean === title) {
      setText(title);
      setEditing(false);
      return;
    }
    onSave(clean).then(
      () => {
        setEditing(false);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  };

  return (
    <div>
      <h3 className="ws-bv-in-title">
        {editing ? (
          <input
            ref={input}
            className="ws-bv-in-edit"
            value={text}
            onChange={e => setText(e.target.value)}
            onBlur={save}
            onKeyDown={e => {
              if (e.key === 'Enter') save();
              if (e.key === 'Escape') {
                setText(title);
                setEditing(false);
              }
            }}
            aria-label="Screen name"
          />
        ) : (
          <button type="button" className="ws-bv-in-editable" onClick={() => setEditing(true)} title="Rename this screen">
            {title}
            <span className="ws-bv-pencil" aria-hidden="true">
              ✎
            </span>
          </button>
        )}
      </h3>
      {error ? <p className="ws-bv-warn">{error}</p> : null}
    </div>
  );
}

/** What the screen is for: shown with where it came from, and editable. A person's edit is the truth. */
function Description({ screen, actions }: { screen: Screen; actions: InspectorActions }) {
  const from = screen.descriptionFrom;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(screen.description);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!editing) setText(screen.description);
  }, [screen.description, editing]);

  const save = () =>
    actions.describe(screen.name, text).then(
      () => {
        setEditing(false);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );

  return (
    <section className={`ws-bv-about ws-bv-about-${from}`} aria-label="What this screen is for">
      <div className="ws-bv-about-head">
        <span className="ws-bv-about-label">What it’s for</span>
        {from === 'person' ? <span className="ws-bv-truth">✓ Written by you · kept as its purpose</span> : null}
        {from === 'generated' ? <span className="ws-bv-guess">Written by the agent · edit to confirm</span> : null}
      </div>
      {editing ? (
        <>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            rows={4}
            autoFocus
            placeholder="What a person uses this screen for"
            aria-label="Description"
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save();
              if (e.key === 'Escape') setEditing(false);
            }}
          />
          <div className="ws-bv-about-actions">
            <button type="button" className="ws-btn ws-primary" onClick={() => void save()}>
              Save as its purpose
            </button>
            <button type="button" className="ws-btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : screen.description ? (
        <>
          <p className="ws-bv-about-text">{screen.description}</p>
          <div className="ws-bv-about-actions">
            <button type="button" className="ws-btn" onClick={() => setEditing(true)}>
              Edit
            </button>
          </div>
        </>
      ) : (
        <>
          <p className="ws-bv-about-text ws-muted">No description yet.</p>
          <div className="ws-bv-about-actions">
            <button type="button" className="ws-btn" onClick={() => setEditing(true)}>
              Write one
            </button>
          </div>
        </>
      )}
      {error ? <p className="ws-bv-warn">{error}</p> : null}
    </section>
  );
}

/** How the person wants the screen to look and feel, for the Design agent: shown, and editable. */
function DesignNotes({ screen, actions }: { screen: Screen; actions: InspectorActions }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(screen.designNotes);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!editing) setText(screen.designNotes);
  }, [screen.designNotes, editing]);
  const save = () =>
    actions.setDesignNotes(screen.name, text).then(
      () => {
        setEditing(false);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  return (
    <section className="ws-bv-about ws-bv-about-notes" aria-label="Design notes">
      <div className="ws-bv-about-head">
        <span className="ws-bv-about-label">Design notes</span>
        <span className="ws-muted">For the Design agent</span>
      </div>
      {editing ? (
        <>
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            rows={4}
            autoFocus
            placeholder="How it should look and feel"
            aria-label="Design notes"
            onKeyDown={e => {
              if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save();
              if (e.key === 'Escape') setEditing(false);
            }}
          />
          <div className="ws-bv-about-actions">
            <button type="button" className="ws-btn ws-primary" onClick={() => void save()}>
              Save notes
            </button>
            <button type="button" className="ws-btn" onClick={() => setEditing(false)}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <>
          <p className={`ws-bv-about-text${screen.designNotes ? '' : ' ws-muted'}`}>{screen.designNotes || 'No design notes yet.'}</p>
          <div className="ws-bv-about-actions">
            <button type="button" className="ws-btn" onClick={() => setEditing(true)}>
              {screen.designNotes ? 'Edit' : 'Write some'}
            </button>
          </div>
        </>
      )}
      {error ? <p className="ws-bv-warn">{error}</p> : null}
    </section>
  );
}

/** Proposes a link without dragging: pick the other screen. */
function LinkPicker({ label, options, onPick }: { label: string; options: Screen[]; onPick: (name: string) => Promise<unknown> }) {
  return (
    <select
      className="ws-bv-link-pick"
      value=""
      onChange={e => {
        if (e.target.value) void onPick(e.target.value).catch(() => undefined);
      }}
      aria-label={label}
    >
      <option value="">{label}</option>
      {options.map(s => (
        <option key={s.name} value={s.name}>
          {s.title}
        </option>
      ))}
    </select>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function PathCopy({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <span className="ws-bv-path">
      <code>{path}</code>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard?.writeText(path).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          })
        }
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
    </span>
  );
}
