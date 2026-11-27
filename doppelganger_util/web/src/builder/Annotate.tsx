import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import type { Annotation, AnnotationKind, AnnotationStatus, Screen } from '../projects';

// Annotations on Build's phone (vault/Specs/Build Agent Spec.md, Annotations): draw a box
// where something should go, pin a comment to a spot, or sketch freehand, and say what should
// change there. They are records kept with the screen, never written to the code. The agent
// reads the open ones when it builds or changes the screen, and can mark one addressed; only
// a person resolves one. Positions are fractions of the app's area in the phone, so they hold
// when the phone is drawn at another size.

export type Tool = 'select' | AnnotationKind;
type Pt = { x: number; y: number };

/** What the drawing layer needs to make, change and pick annotations. */
export interface AnnotateActions {
  create: (body: { kind: AnnotationKind; x?: number; y?: number; w?: number; h?: number; points?: Pt[]; text?: string }) => Promise<unknown>;
  update: (id: string, patch: { text?: string; status?: AnnotationStatus }) => Promise<unknown>;
  remove: (id: string) => Promise<unknown>;
}

const MIN_BOX = 0.03;
const MIN_STEP = 0.004;

const TOOLS: { id: Tool; label: string; hint: string; icon: ReactNode }[] = [
  {
    id: 'select',
    label: 'Use the app',
    hint: 'Click through the app, and pick an annotation to edit it',
    icon: <path d="M5 3l12 6-5 1.5L9.5 16z" />,
  },
  { id: 'box', label: 'Box', hint: 'Drag a box where something should go', icon: <rect x="3.5" y="5" width="13" height="10" rx="1.5" /> },
  { id: 'comment', label: 'Comment', hint: 'Click a spot and say what should change there', icon: <path d="M4 4.5h12v8H9l-3.5 3v-3H4z" /> },
  { id: 'sketch', label: 'Draw', hint: 'Draw freehand on the screen', icon: <path d="M3.5 15.5c2-1 2.5-4.5 5-4.5s1.5 3.5 4 3.5 2.5-6 4-9" /> },
];

/** The tools under the phone. */
export function AnnotateToolbar({ tool, onTool, count, showResolved, onShowResolved, disabled }: {
  tool: Tool;
  onTool: (tool: Tool) => void;
  /** Open annotations on the selected screen. */
  count: number;
  showResolved: boolean;
  onShowResolved: (on: boolean) => void;
  /** Why nothing can be drawn now, or null. */
  disabled: string | null;
}) {
  return (
    <div className="ws-bv-annot-bar" role="toolbar" aria-label="Annotate the screen">
      <div className="ws-seg">
        {TOOLS.map(t => (
          <button
            key={t.id}
            type="button"
            aria-pressed={tool === t.id}
            disabled={!!disabled && t.id !== 'select'}
            title={disabled && t.id !== 'select' ? disabled : t.hint}
            onClick={() => onTool(t.id)}
          >
            <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
              {t.icon}
            </svg>
            {t.label}
          </button>
        ))}
      </div>
      <span className="ws-bv-annot-count">{disabled ?? (count ? `${count} open` : 'No open annotations')}</span>
      <label className="ws-bv-annot-resolved">
        <input type="checkbox" checked={showResolved} onChange={e => onShowResolved(e.target.checked)} /> Show resolved
      </label>
    </div>
  );
}

/**
 * The drawing layer over the app in the phone. With a drawing tool chosen it takes every click,
 * so nothing reaches the app; with "Use the app" only the annotations themselves take clicks.
 */
export function AnnotationLayer({ notes, numbers, tool, selected, onSelect, actions, onDrawn }: {
  notes: Annotation[];
  /** The number each annotation shows, as in the list. */
  numbers: Map<string, number>;
  tool: Tool;
  selected: string | null;
  onSelect: (id: string | null) => void;
  actions: AnnotateActions;
  /** After a drawing is saved: go back to using the app if the tool should not stick. */
  onDrawn: () => void;
}) {
  const layer = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<{ kind: AnnotationKind; start: Pt; end: Pt; points: Pt[] } | null>(null);
  // A drawing waiting for its note, before it is saved.
  const [pending, setPending] = useState<{ kind: AnnotationKind; x: number; y: number; w: number; h: number; points: Pt[] } | null>(null);

  useEffect(() => {
    setDraft(null);
    setPending(null);
  }, [tool]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setDraft(null);
      setPending(null);
      onSelect(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onSelect]);

  const at = useCallback((e: { clientX: number; clientY: number }): Pt => {
    const box = layer.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - box.left) / box.width), y: clamp((e.clientY - box.top) / box.height) };
  }, []);

  const down = (e: ReactPointerEvent) => {
    if (tool === 'select' || pending) return;
    e.preventDefault();
    // Keeps a drag going when the pointer leaves the phone. It throws for a pointer the browser
    // no longer tracks, which must not stop the drawing.
    try {
      (e.currentTarget as Element).setPointerCapture(e.pointerId);
    } catch {
      // Drawing still works; the drag just ends at the phone's edge.
    }
    const p = at(e);
    if (tool === 'comment') {
      setPending({ kind: 'comment', x: p.x, y: p.y, w: 0, h: 0, points: [] });
      return;
    }
    setDraft({ kind: tool, start: p, end: p, points: [p] });
  };
  const move = (e: ReactPointerEvent) => {
    if (!draft) return;
    const p = at(e);
    setDraft(d => {
      if (!d) return d;
      const last = d.points[d.points.length - 1];
      const points = d.kind === 'sketch' && Math.hypot(p.x - last.x, p.y - last.y) > MIN_STEP ? [...d.points, p] : d.points;
      return { ...d, end: p, points };
    });
  };
  const up = () => {
    if (!draft) return;
    const d = draft;
    setDraft(null);
    if (d.kind === 'box') {
      const x = Math.min(d.start.x, d.end.x);
      const y = Math.min(d.start.y, d.end.y);
      const w = Math.abs(d.end.x - d.start.x);
      const h = Math.abs(d.end.y - d.start.y);
      if (w < MIN_BOX || h < MIN_BOX) return;
      setPending({ kind: 'box', x, y, w, h, points: [] });
    } else if (d.points.length > 1) {
      const b = bounds(d.points);
      setPending({ kind: 'sketch', ...b, points: d.points });
    }
  };

  const save = (text: string) => {
    if (!pending) return Promise.resolve();
    const body = pending.kind === 'sketch' ? { kind: pending.kind, points: pending.points, text } : { kind: pending.kind, x: pending.x, y: pending.y, w: pending.w, h: pending.h, text };
    return actions.create(body).then(() => {
      setPending(null);
      onDrawn();
    });
  };

  const drawing = tool !== 'select';
  return (
    <div
      ref={layer}
      className={`ws-bv-annot${drawing ? ' ws-bv-annot-drawing' : ''}${tool === 'comment' ? ' ws-bv-annot-pin' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
    >
      <svg className="ws-bv-annot-svg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {notes.map(note =>
          note.kind === 'box' ? (
            <rect
              key={note.id}
              className={shapeClass(note, selected)}
              x={note.x * 100}
              y={note.y * 100}
              width={note.w * 100}
              height={note.h * 100}
              vectorEffect="non-scaling-stroke"
              onPointerDown={pick(note.id)}
            />
          ) : note.kind === 'sketch' ? (
            <polyline key={note.id} className={shapeClass(note, selected)} points={note.points.map(p => `${p.x * 100},${p.y * 100}`).join(' ')} vectorEffect="non-scaling-stroke" onPointerDown={pick(note.id)} />
          ) : null,
        )}
        {draft?.kind === 'box' ? (
          <rect className="ws-bv-shape ws-bv-shape-draft" x={Math.min(draft.start.x, draft.end.x) * 100} y={Math.min(draft.start.y, draft.end.y) * 100} width={Math.abs(draft.end.x - draft.start.x) * 100} height={Math.abs(draft.end.y - draft.start.y) * 100} vectorEffect="non-scaling-stroke" />
        ) : null}
        {draft?.kind === 'sketch' ? <polyline className="ws-bv-shape ws-bv-shape-draft" points={draft.points.map(p => `${p.x * 100},${p.y * 100}`).join(' ')} vectorEffect="non-scaling-stroke" /> : null}
        {pending && pending.kind !== 'comment' ? (
          pending.kind === 'box' ? (
            <rect className="ws-bv-shape ws-bv-shape-draft" x={pending.x * 100} y={pending.y * 100} width={pending.w * 100} height={pending.h * 100} vectorEffect="non-scaling-stroke" />
          ) : (
            <polyline className="ws-bv-shape ws-bv-shape-draft" points={pending.points.map(p => `${p.x * 100},${p.y * 100}`).join(' ')} vectorEffect="non-scaling-stroke" />
          )
        ) : null}
      </svg>
      {/* Numbers and comment pins are HTML, so they stay round however the phone is scaled. */}
      {notes.map(note => (
        <button
          key={note.id}
          type="button"
          className={`ws-bv-annot-num${note.kind === 'comment' ? ' ws-bv-annot-num-pin' : ''} ws-bv-annot-${note.status}${selected === note.id ? ' ws-bv-annot-sel' : ''}`}
          style={{ left: `${note.x * 100}%`, top: `${note.y * 100}%` }}
          onPointerDown={pick(note.id)}
          title={note.text || 'No note'}
          aria-label={`Annotation ${numbers.get(note.id)}: ${note.text || 'no note'}`}
        >
          {numbers.get(note.id)}
        </button>
      ))}
      {pending ? (
        <NoteForm
          x={pending.kind === 'comment' ? pending.x : pending.x + pending.w}
          y={pending.kind === 'comment' ? pending.y : pending.y}
          required={pending.kind === 'comment'}
          placeholder={pending.kind === 'box' ? 'What goes here? e.g. a big Add button' : pending.kind === 'comment' ? 'What should change here?' : 'What does this mean? (optional)'}
          onCancel={() => setPending(null)}
          onSave={save}
        />
      ) : null}
    </div>
  );

  function pick(id: string) {
    return (e: ReactPointerEvent) => {
      if (tool !== 'select') return;
      e.stopPropagation();
      onSelect(id === selected ? null : id);
    };
  }
}

/** The note for a new annotation, next to it on the phone. */
function NoteForm({ x, y, required, placeholder, onCancel, onSave }: { x: number; y: number; required: boolean; placeholder: string; onCancel: () => void; onSave: (text: string) => Promise<unknown> }) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Kept inside the phone: on the right half, it opens to the left of the spot.
  const style = { [x > 0.55 ? 'right' : 'left']: `${(x > 0.55 ? 1 - x : x) * 100}%`, top: `${Math.min(y, 0.75) * 100}%` };
  const submit = () => {
    if (busy || (required && !text.trim())) return;
    setBusy(true);
    onSave(text.trim()).then(
      () => undefined,
      (e: Error) => {
        setError(e.message);
        setBusy(false);
      },
    );
  };
  return (
    <form
      className="ws-bv-annot-form"
      style={style}
      onPointerDown={e => e.stopPropagation()}
      onSubmit={e => {
        e.preventDefault();
        submit();
      }}
    >
      <textarea
        autoFocus
        rows={3}
        value={text}
        onChange={e => setText(e.target.value)}
        placeholder={placeholder}
        aria-label="Annotation"
        onKeyDown={e => {
          if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
          if (e.key === 'Escape') onCancel();
        }}
      />
      {error ? <p className="ws-bv-warn">{error}</p> : null}
      <div className="ws-bv-annot-form-actions">
        <button type="button" className="ws-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="ws-btn ws-primary" disabled={busy || (required && !text.trim())}>
          Save
        </button>
      </div>
    </form>
  );
}

/** The selected screen's annotations, numbered as on the phone. */
export function AnnotationList({ screen, notes, numbers, selected, onSelect, actions, onSend, sendable }: {
  screen: Screen;
  notes: Annotation[];
  numbers: Map<string, number>;
  selected: string | null;
  onSelect: (id: string | null) => void;
  actions: AnnotateActions;
  /** Hands the open annotations of a built screen to the agent. */
  onSend: () => void;
  sendable: boolean;
}) {
  const open = notes.filter(n => n.status === 'open').length;
  return (
    <section className="ws-bv-annot-list" aria-label={`Annotations on ${screen.title}`}>
      <div className="ws-bv-annot-list-head">
        <span className="ws-eyebrow">Annotations on {screen.title}</span>
        {screen.status === 'built' ? (
          <button type="button" className="ws-btn ws-primary" disabled={!sendable} onClick={onSend} title={sendable ? 'Ask the Design agent to make these changes' : 'No open annotations to send'}>
            {open ? `Send ${open} to the Design agent →` : 'Send to the Design agent →'}
          </button>
        ) : screen.status === 'proposed' && open ? (
          <span className="ws-muted">Designing it hands these to the Design agent too</span>
        ) : null}
      </div>
      {notes.length ? (
        <ol className="ws-bv-annot-items">
          {notes.map(note => (
            <li key={note.id} className={`ws-bv-annot-item ws-bv-annot-${note.status}${selected === note.id ? ' ws-bv-annot-sel' : ''}`} onClick={() => onSelect(note.id === selected ? null : note.id)}>
              <span className="ws-bv-annot-badge">{numbers.get(note.id)}</span>
              <div className="ws-bv-annot-body">
                <NoteText note={note} onSave={text => actions.update(note.id, { text })} />
                <div className="ws-bv-annot-meta">
                  {KIND_TEXT[note.kind]}
                  {note.author === 'agent' ? ' · from the agent' : ''} · <span className={`ws-bv-annot-status-${note.status}`}>{STATUS_TEXT[note.status]}</span>
                </div>
                {note.reply ? <p className="ws-bv-annot-reply">Agent: {note.reply}</p> : null}
              </div>
              <span className="ws-bv-annot-actions" onClick={e => e.stopPropagation()}>
                {note.status === 'resolved' ? (
                  <button type="button" className="ws-bv-in-link" onClick={() => void actions.update(note.id, { status: 'open' }).catch(() => undefined)}>
                    Reopen
                  </button>
                ) : (
                  <button type="button" className="ws-bv-in-link" onClick={() => void actions.update(note.id, { status: 'resolved' }).catch(() => undefined)}>
                    Resolve
                  </button>
                )}
                {note.status === 'addressed' ? (
                  <button type="button" className="ws-bv-in-link" onClick={() => void actions.update(note.id, { status: 'open' }).catch(() => undefined)}>
                    Not yet
                  </button>
                ) : null}
                <button type="button" className="ws-bv-x" aria-label={`Remove annotation ${numbers.get(note.id)}`} title="Remove" onClick={() => void actions.remove(note.id).catch(() => undefined)}>
                  ×
                </button>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="ws-muted">None yet. Pick Box, Comment or Draw under the phone, then draw on the screen.</p>
      )}
    </section>
  );
}

/** An annotation's text: click to edit, Return saves, Escape puts it back. */
function NoteText({ note, onSave }: { note: Annotation; onSave: (text: string) => Promise<unknown> }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note.text);
  useEffect(() => setText(note.text), [note.text]);
  if (editing) {
    return (
      <input
        autoFocus
        className="ws-bv-in-edit"
        value={text}
        onClick={e => e.stopPropagation()}
        onChange={e => setText(e.target.value)}
        onBlur={() => {
          setEditing(false);
          if (text.trim() !== note.text) void onSave(text.trim()).catch(() => setText(note.text));
        }}
        onKeyDown={e => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setText(note.text);
            setEditing(false);
          }
        }}
        aria-label="Annotation text"
      />
    );
  }
  return (
    <button
      type="button"
      className="ws-bv-annot-text"
      onClick={e => {
        e.stopPropagation();
        setEditing(true);
      }}
      title="Edit"
    >
      {note.text || <span className="ws-muted">No note</span>}
    </button>
  );
}

const KIND_TEXT: Record<AnnotationKind, string> = { box: 'Box', comment: 'Comment', sketch: 'Drawing' };
const STATUS_TEXT: Record<AnnotationStatus, string> = { open: 'open', addressed: 'the agent says it’s done', resolved: 'resolved' };

function shapeClass(note: Annotation, selected: string | null) {
  return `ws-bv-shape ws-bv-annot-${note.status}${selected === note.id ? ' ws-bv-annot-sel' : ''}`;
}

function clamp(n: number) {
  return Math.min(1, Math.max(0, n));
}

function bounds(points: Pt[]) {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}
