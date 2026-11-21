import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import type { AppInfo, Screen, ScreenMap } from '../apps';

// The Build tab's inspector: what the selected screen is, where it lives, what is on it
// and how it joins the rest of the app. The structure is read from the code (the screen
// map and the features in its file). The name and the description can be edited here.
// A description someone writes is the truth about what the screen is for; a generated
// one is a guess until someone edits it (decision 0030).

export interface InspectorActions {
  rename: (name: string, title: string) => Promise<unknown>;
  describe: (name: string, text: string) => Promise<unknown>;
  generate: (name: string, force: boolean) => Promise<unknown>;
  link: (from: string, to: string) => Promise<unknown>;
}

interface Props {
  app: AppInfo;
  map: ScreenMap | null;
  /** The features of the open app, for the buttons and state on the screen. */
  features: FeatureView[];
  selected: Screen | null;
  onSelect: (name: string) => void;
  onOpenCode: (screen: Screen) => void;
  actions: InspectorActions;
}

export function ScreenInspector({ app, map, features, selected, onSelect, onOpenCode, actions }: Props) {
  const screens = map?.screens ?? [];
  if (!selected) {
    return (
      <aside className="ws-bv-inspector" aria-label="Inspector">
        <div className="ws-eyebrow">App</div>
        <h3 className="ws-bv-in-title">{app.name}</h3>
        <dl className="ws-bv-facts">
          <Fact label="Folder">
            <PathCopy path={app.root} />
          </Fact>
          {app.description ? <Fact label="Description">{app.description}</Fact> : null}
          <Fact label="Screens">{screens.length}</Fact>
          {screens[0] ? <Fact label="Opens on">{screens[0].title}</Fact> : null}
        </dl>
        <p className="ws-bv-hint">Select a screen on the map to see its details.</p>
      </aside>
    );
  }

  const first = screens[0]?.name === selected.name;
  const opens = selected.links.map(name => screens.find(s => s.name === name) ?? { name, title: name, missing: true as const });
  const openedFrom = screens.filter(s => s.links.includes(selected.name));
  const canOpen = screens.filter(s => s.name !== selected.name && !selected.links.includes(s.name));
  const canOpenThis = screens.filter(s => s.name !== selected.name && !s.links.includes(selected.name));
  const mine = selected.file ? features.filter(f => f.triggers.some(t => t.file === selected.file)) : [];
  const buttons = mine.flatMap(f => f.triggers.filter(t => t.file === selected.file));
  const states = [
    ...new Set(
      mine.flatMap(f =>
        Object.values(f.client.nodes)
          .filter(n => n.kind === 'state' && n.file === selected.file)
          .map(n => n.label),
      ),
    ),
  ];
  const unbuilt = mine.filter(f => f.routes.length === 0 && f.client.edges.length === 0).length;

  return (
    <aside className="ws-bv-inspector" aria-label="Inspector">
      <div className="ws-eyebrow">Screen</div>
      <EditableTitle key={`title-${selected.name}`} title={selected.title} first={first} onSave={title => actions.rename(selected.name, title)} />
      <Description key={`about-${selected.name}`} screen={selected} actions={actions} />

      <dl className="ws-bv-facts">
        <Fact label="Route name">
          <code title="Links use this name, so it stays the same when the screen is renamed">{selected.name}</code>
        </Fact>
        <Fact label="File">{selected.file ? <PathCopy path={`${app.root}/${selected.file}`} /> : <span className="ws-bv-warn">Not found</span>}</Fact>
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
          {unbuilt ? <span className="ws-bv-warn">{unbuilt} not built yet</span> : null}
        </Fact>
        <Fact label="State">{states.length ? states.map(s => <code key={s}>{s}</code>) : <span className="ws-muted">None</span>}</Fact>
        <Fact label="Opens">
          <ul className="ws-bv-in-list">
            {opens.map(s => (
              <li key={s.name}>
                {'missing' in s ? (
                  <span className="ws-bv-warn">{s.name}, which doesn’t exist</span>
                ) : (
                  <button type="button" className="ws-bv-in-link" onClick={() => onSelect(s.name)}>
                    {s.title} →
                  </button>
                )}
              </li>
            ))}
            {canOpen.length ? (
              <li>
                <LinkPicker label="+ Link to a screen…" options={canOpen} onPick={to => actions.link(selected.name, to)} />
              </li>
            ) : null}
          </ul>
        </Fact>
        <Fact label="Opened from">
          <ul className="ws-bv-in-list">
            {openedFrom.map(s => (
              <li key={s.name}>
                <button type="button" className="ws-bv-in-link" onClick={() => onSelect(s.name)}>
                  ← {s.title}
                </button>
              </li>
            ))}
            {!openedFrom.length ? <li className="ws-muted">{first ? 'Nothing: the app opens here' : 'No screen opens it yet'}</li> : null}
            {canOpenThis.length ? (
              <li>
                <LinkPicker label="+ Link from a screen…" options={canOpenThis} onPick={from => actions.link(from, selected.name)} />
              </li>
            ) : null}
          </ul>
        </Fact>
      </dl>
      <button type="button" className="ws-btn ws-bv-in-code" onClick={() => onOpenCode(selected)}>
        See its code in the Workstation →
      </button>
    </aside>
  );
}

/** The screen's name. Click to edit; Return saves, Escape puts it back. */
function EditableTitle({ title, first, onSave }: { title: string; first: boolean; onSave: (title: string) => Promise<unknown> }) {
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
        {first ? <span className="ws-bv-first-badge">opens first</span> : null}
      </h3>
      {error ? <p className="ws-bv-warn">{error}</p> : null}
    </div>
  );
}

/** What the screen is for: shown with where it came from, and editable. An edit is the truth. */
function Description({ screen, actions }: { screen: Screen; actions: InspectorActions }) {
  const from = screen.descriptionFrom ?? 'none';
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(screen.description ?? '');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!editing) setText(screen.description ?? '');
  }, [screen.description, editing]);

  const save = () =>
    actions.describe(screen.name, text).then(
      () => {
        setEditing(false);
        setError(null);
      },
      (e: Error) => setError(e.message),
    );
  const generate = (force: boolean) => actions.generate(screen.name, force).then(() => setError(null), (e: Error) => setError(e.message));

  return (
    <section className={`ws-bv-about ws-bv-about-${from}`} aria-label="What this screen is for">
      <div className="ws-bv-about-head">
        <span className="ws-bv-about-label">What it’s for</span>
        {from === 'person' ? <span className="ws-bv-truth">✓ Written by you · kept as its purpose</span> : null}
        {from === 'generated' ? <span className="ws-bv-guess">Generated · edit to confirm</span> : null}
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
      ) : from === 'generating' ? (
        <p className="ws-bv-about-text ws-muted">
          <span className="ws-s-spin" /> Writing a description…
        </p>
      ) : screen.description ? (
        <>
          <p className="ws-bv-about-text">{screen.description}</p>
          <div className="ws-bv-about-actions">
            <button type="button" className="ws-btn" onClick={() => setEditing(true)}>
              Edit
            </button>
            {from === 'generated' ? (
              <button type="button" className="ws-btn" onClick={() => void generate(false)}>
                Regenerate
              </button>
            ) : (
              <button
                type="button"
                className="ws-bv-in-link ws-bv-about-replace"
                onClick={() => {
                  if (window.confirm('Replace the description you wrote with a generated one?')) void generate(true);
                }}
              >
                Replace with a generated one
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <p className="ws-bv-about-text ws-muted">No description yet.</p>
          <div className="ws-bv-about-actions">
            <button type="button" className="ws-btn" onClick={() => setEditing(true)}>
              Write one
            </button>
            <button type="button" className="ws-btn" onClick={() => void generate(false)}>
              Generate
            </button>
          </div>
        </>
      )}
      {screen.descriptionError && from !== 'generating' ? <p className="ws-bv-warn">Couldn’t write one: {screen.descriptionError}</p> : null}
      {error ? <p className="ws-bv-warn">{error}</p> : null}
    </section>
  );
}

/** Adds a link without dragging: pick the other screen. */
function LinkPicker({ label, options, onPick }: { label: string; options: Screen[]; onPick: (name: string) => Promise<unknown> }) {
  return (
    <select
      className="ws-bv-link-pick"
      value=""
      onChange={e => {
        if (e.target.value) void onPick(e.target.value);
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
