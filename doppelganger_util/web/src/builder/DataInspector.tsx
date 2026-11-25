import { useState, type ReactNode } from 'react';
import type { DataItem, DataKind, DataSide, ScreenMap, StorageKind, StorageNode } from '../projects';
import { KIND_SHORT, KIND_TEXT, STORAGE_TEXT } from './dataPins';

// The inspector's data parts (vault/Decisions/0036): what the selected screen or storage needs
// and provides and where each comes from, a storage node's own details, and the project's data
// items. Every change here is one call to the same API the agent's Build tools use.

export interface DataActions {
  proposeItem: (body: { name: string; kind: DataKind; description?: string }) => Promise<unknown>;
  updateItem: (name: string, patch: { name?: string; kind?: DataKind; description?: string }) => Promise<unknown>;
  removeItem: (name: string) => Promise<unknown>;
  updateStorage: (name: string, patch: { title?: string; kind?: StorageKind; description?: string }) => Promise<unknown>;
  removeStorage: (name: string) => Promise<unknown>;
  addUse: (node: string, item: string, side: DataSide) => Promise<unknown>;
  removeUse: (node: string, item: string, side: DataSide) => Promise<unknown>;
  wire: (item: string, from: string, to: string) => Promise<unknown>;
  unwire: (item: string, from: string, to: string) => Promise<unknown>;
}

const quiet = (work: Promise<unknown>) => void work.catch(() => undefined);

/** A screen's or storage node's title, for naming the other end of a wire. */
function titleOf(map: ScreenMap, name: string): string {
  return map.screens.find(s => s.name === name)?.title ?? map.storage.find(s => s.name === name)?.title ?? name;
}

/** An item's name with its kind's colour. */
export function ItemChip({ item, data }: { item: string; data: DataItem[] }) {
  const kind = data.find(d => d.name === item)?.kind ?? 'app';
  return (
    <span className={`ws-bv-item ws-bv-dpin-${kind}`} title={KIND_TEXT[kind]}>
      <i /> {item}
    </span>
  );
}

/** What a node needs (fed by wires from providers) and provides (wired to what needs it). */
export function DataUses({ node, needs, provides, map, actions, onSelect, editable }: {
  node: string;
  needs: string[];
  provides: string[];
  map: ScreenMap;
  actions: DataActions;
  onSelect: (name: string) => void;
  editable: boolean;
}) {
  const wires = map.wires ?? [];
  const nodes = [...map.screens.filter(s => s.status !== 'gone'), ...map.storage];
  return (
    <>
      <Fact label={`Needs (${needs.length})`}>
        <ul className="ws-bv-in-list">
          {needs.map(item => {
            const from = wires.filter(w => w.item === item && w.to === node);
            const providers = nodes.filter(n => n.name !== node && n.provides.includes(item) && !from.some(w => w.from === n.name));
            return (
              <li key={item} className="ws-bv-use">
                <ItemChip item={item} data={map.data} />
                {from.map(w => (
                  <span key={w.from} className="ws-bv-link-row">
                    <button type="button" className="ws-bv-in-link" onClick={() => onSelect(w.from)}>
                      ← {titleOf(map, w.from)}
                    </button>
                    {editable ? <Remove label={`Unwire ${item} from ${titleOf(map, w.from)}`} onClick={() => quiet(actions.unwire(item, w.from, node))} /> : null}
                  </span>
                ))}
                {!from.length ? <span className="ws-bv-warn">Nothing provides it yet</span> : null}
                {editable && providers.length ? (
                  <Picker label="Wire from…" options={providers.map(n => ({ value: n.name, label: n.title }))} onPick={from => quiet(actions.wire(item, from, node))} />
                ) : null}
                {editable ? <Remove label={`It doesn't need ${item}`} onClick={() => quiet(actions.removeUse(node, item, 'needs'))} /> : null}
              </li>
            );
          })}
          {!needs.length ? <li className="ws-muted">No data recorded as needed</li> : null}
          {editable ? (
            <li>
              <AddUse map={map} taken={needs} label="+ Needs…" actions={actions} onAdd={item => actions.addUse(node, item, 'needs')} />
            </li>
          ) : null}
        </ul>
      </Fact>
      <Fact label={`Provides (${provides.length})`}>
        <ul className="ws-bv-in-list">
          {provides.map(item => {
            const to = wires.filter(w => w.item === item && w.from === node);
            const needers = nodes.filter(n => n.name !== node && !to.some(w => w.to === n.name));
            return (
              <li key={item} className="ws-bv-use">
                <ItemChip item={item} data={map.data} />
                {to.map(w => (
                  <span key={w.to} className="ws-bv-link-row">
                    <button type="button" className="ws-bv-in-link" onClick={() => onSelect(w.to)}>
                      → {titleOf(map, w.to)}
                    </button>
                    {editable ? <Remove label={`Unwire ${item} to ${titleOf(map, w.to)}`} onClick={() => quiet(actions.unwire(item, node, w.to))} /> : null}
                  </span>
                ))}
                {editable && needers.length ? (
                  <Picker label="Wire to…" options={needers.map(n => ({ value: n.name, label: n.title }))} onPick={to => quiet(actions.wire(item, node, to))} />
                ) : null}
                {editable ? <Remove label={`It doesn't provide ${item}`} onClick={() => quiet(actions.removeUse(node, item, 'provides'))} /> : null}
              </li>
            );
          })}
          {!provides.length ? <li className="ws-muted">No data recorded as provided</li> : null}
          {editable ? (
            <li>
              <AddUse map={map} taken={provides} label="+ Provides…" actions={actions} onAdd={item => actions.addUse(node, item, 'provides')} />
            </li>
          ) : null}
        </ul>
      </Fact>
    </>
  );
}

/** Picks an existing item, or makes a new one, then records the use. */
function AddUse({ map, taken, label, actions, onAdd }: { map: ScreenMap; taken: string[]; label: string; actions: DataActions; onAdd: (item: string) => Promise<unknown> }) {
  const [making, setMaking] = useState(false);
  const free = map.data.filter(d => !taken.includes(d.name));
  if (making) {
    return (
      <NewItem
        onCancel={() => setMaking(false)}
        onSave={body =>
          actions
            .proposeItem(body)
            .then(() => onAdd(body.name))
            .then(() => setMaking(false))
        }
      />
    );
  }
  return (
    <Picker
      label={label}
      options={[...free.map(d => ({ value: d.name, label: `${d.name} · ${KIND_SHORT[d.kind]}` })), { value: '\u0000new', label: 'New data item…' }]}
      onPick={value => (value === '\u0000new' ? setMaking(true) : quiet(onAdd(value)))}
    />
  );
}

/** A form for a new data item: its name, kind and one line. */
export function NewItem({ onSave, onCancel }: { onSave: (body: { name: string; kind: DataKind; description?: string }) => Promise<unknown>; onCancel?: () => void }) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<DataKind>('app');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="ws-bv-item-form"
      onSubmit={e => {
        e.preventDefault();
        if (!name.trim()) return;
        onSave({ name: name.trim(), kind, description: description.trim() || undefined }).then(
          () => {
            setName('');
            setDescription('');
            setError(null);
          },
          (err: Error) => setError(err.message),
        );
      }}
    >
      <input autoFocus value={name} onChange={e => setName(e.target.value)} placeholder="Name, e.g. Session" aria-label="Data item name" />
      <select value={kind} onChange={e => setKind(e.target.value as DataKind)} aria-label="Kind">
        {(Object.keys(KIND_TEXT) as DataKind[]).map(k => (
          <option key={k} value={k}>
            {KIND_SHORT[k]}: {KIND_TEXT[k]}
          </option>
        ))}
      </select>
      <input value={description} onChange={e => setDescription(e.target.value)} placeholder="What it is, in one line" aria-label="What it is" />
      <span className="ws-bv-about-actions">
        <button type="submit" className="ws-btn ws-primary" disabled={!name.trim()}>
          Add
        </button>
        {onCancel ? (
          <button type="button" className="ws-btn" onClick={onCancel}>
            Cancel
          </button>
        ) : null}
      </span>
      {error ? <p className="ws-bv-warn">{error}</p> : null}
    </form>
  );
}

/** A selected storage node: what it is, what it keeps, and where that goes. */
export function StorageInspector({ storage, map, actions, onSelect }: { storage: StorageNode; map: ScreenMap; actions: DataActions; onSelect: (name: string) => void }) {
  return (
    <aside className="ws-bv-inspector" aria-label="Inspector">
      <div className="ws-eyebrow">Storage</div>
      <InlineText key={`t-${storage.name}`} className="ws-bv-in-title" value={storage.title} label="Storage name" onSave={title => actions.updateStorage(storage.name, { title })} />
      <dl className="ws-bv-facts">
        <Fact label="Kind">
          <select className="ws-bv-link-pick" value={storage.kind} onChange={e => quiet(actions.updateStorage(storage.name, { kind: e.target.value as StorageKind }))} aria-label="Kind">
            {(Object.keys(STORAGE_TEXT) as StorageKind[]).map(k => (
              <option key={k} value={k}>
                {STORAGE_TEXT[k]}
              </option>
            ))}
          </select>
        </Fact>
        <Fact label="What it is">
          <InlineText key={`d-${storage.name}`} value={storage.description} placeholder="Add a line about it" label="What it is" onSave={description => actions.updateStorage(storage.name, { description })} />
        </Fact>
        <Fact label="Name">
          <code title="Wires and the agent use this name">{storage.name}</code>
        </Fact>
        <DataUses node={storage.name} needs={storage.needs} provides={storage.provides} map={map} actions={actions} onSelect={onSelect} editable />
      </dl>
      <button type="button" className="ws-btn" onClick={() => quiet(actions.removeStorage(storage.name))}>
        Remove this storage
      </button>
    </aside>
  );
}

/** The project's data items, for the inspector when nothing is selected. */
export function DataItems({ map, actions }: { map: ScreenMap; actions: DataActions }) {
  const [adding, setAdding] = useState(false);
  const uses = (item: string) => [...map.screens, ...map.storage].filter(n => n.needs.includes(item) || n.provides.includes(item)).length;
  return (
    <section className="ws-bv-data-items" aria-label="Data items">
      <div className="ws-eyebrow">Data</div>
      {map.data.length ? (
        <ul className="ws-bv-in-list">
          {map.data.map(item => (
            <li key={item.name} className="ws-bv-data-item">
              <span className="ws-bv-data-item-head">
                <ItemChip item={item.name} data={map.data} />
                <select value={item.kind} onChange={e => quiet(actions.updateItem(item.name, { kind: e.target.value as DataKind }))} aria-label={`${item.name}'s kind`}>
                  {(Object.keys(KIND_SHORT) as DataKind[]).map(k => (
                    <option key={k} value={k}>
                      {KIND_SHORT[k]}
                    </option>
                  ))}
                </select>
                <span className="ws-muted">{uses(item.name)} using it</span>
                <Remove label={`Remove ${item.name}`} onClick={() => quiet(actions.removeItem(item.name))} />
              </span>
              <InlineText key={`${item.name}-d`} value={item.description} placeholder="Add a line about it" label={`What ${item.name} is`} onSave={description => actions.updateItem(item.name, { description })} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="ws-muted">No data items yet. They record what moves between the screens, such as a session or a user profile.</p>
      )}
      {adding ? (
        <NewItem onCancel={() => setAdding(false)} onSave={body => actions.proposeItem(body).then(() => setAdding(false))} />
      ) : (
        <button type="button" className="ws-btn" onClick={() => setAdding(true)}>
          + New data item
        </button>
      )}
    </section>
  );
}

/** Text that is edited in place: click, type, Return or leaving it saves, Escape puts it back. */
function InlineText({ value, onSave, label, placeholder, className }: { value: string; onSave: (text: string) => Promise<unknown>; label: string; placeholder?: string; className?: string }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(value);
  const save = () => {
    setEditing(false);
    if (text.trim() !== value) quiet(onSave(text.trim()));
  };
  if (editing) {
    return (
      <input
        autoFocus
        className={`ws-bv-in-edit ${className ?? ''}`}
        value={text}
        onChange={e => setText(e.target.value)}
        onBlur={save}
        onKeyDown={e => {
          if (e.key === 'Enter') save();
          if (e.key === 'Escape') {
            setText(value);
            setEditing(false);
          }
        }}
        aria-label={label}
      />
    );
  }
  return (
    <button type="button" className={`ws-bv-in-editable ${className ?? ''}`} onClick={() => setEditing(true)} title={`Edit ${label.toLowerCase()}`}>
      {value || <span className="ws-muted">{placeholder}</span>}
      <span className="ws-bv-pencil" aria-hidden="true">
        ✎
      </span>
    </button>
  );
}

function Picker({ label, options, onPick }: { label: string; options: { value: string; label: string }[]; onPick: (value: string) => void }) {
  return (
    <select className="ws-bv-link-pick" value="" onChange={e => e.target.value && onPick(e.target.value)} aria-label={label}>
      <option value="">{label}</option>
      {options.map(o => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

function Remove({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="ws-bv-x" onClick={onClick} aria-label={label} title={label}>
      ×
    </button>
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
