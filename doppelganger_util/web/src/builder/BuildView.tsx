import {
  Background,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type NodeProps,
  type EdgeProps,
  BaseEdge,
  type ReactFlowInstance,
  applyNodeChanges,
} from '@xyflow/react';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type RefObject } from 'react';
import { buildApi, useScreens, type ProjectInfo, type Screen, type ScreenMap, type UnlistedScreen } from '../projects';
import { useFeatures } from '../useFeatures';
import { ScreenInspector } from './ScreenInspector';
import { AnnotateToolbar, AnnotationLayer, AnnotationList, type AnnotateActions, type Tool } from './Annotate';
import { place } from './flow';
import { planAreas, type AreaChip, type DrawnArea } from './areas';
import { BriefsDialog, waitingOnYou, type BriefActions } from './Briefs';
import { CARD_H, CARD_W, layoutMap, linkId, roundedPath, type MapLayout, type MapScreen } from './mapLayout';
import { showScreenIn, type ShowState } from './showScreen';
import { PhoneFrame } from '../workstation/phone/PhoneFrame';
import { Icon } from '../workstation/icons';
import '../workstation/workstation.css';
import './build.css';

// Build: design a project's screens and how one leads to another (vault/Decisions/0033). The
// phone runs the real app. A screen drawn here is *proposed*: it is kept in Doppelgänger's
// database, and nothing is written to the code. Building it hands it to the Workstation's
// agent, which proposes the change over the graph and writes the code after Approve. Once
// the navigator has it, it shows as *built*. One that was built and has left the code shows
// as *gone*. A screen file the navigator doesn't use yet shows as a dashed card that can be
// added to the app. Links are only records, drawn here or added by the agent: the code is
// never read for them, so a page with none recorded says so.
//
// The map shows only the flow between screens. What each screen needs and provides (the data
// in vault/Decisions/0037) is shown in the inspector, for the selected screen.
//
// Under the phone, the annotation tools: draw a box, pin a comment or sketch on the selected
// screen, saying what should change there (Annotate.tsx). A proposed screen isn't in the app
// yet, so the phone shows a blank page for it to be drawn on.

const SAME_ORIGIN = !import.meta.env.DEV;
// Build runs the app in build mode (vault/Decisions/0039): every screen registered, a fake user
// signed in, and fake data instead of the server. The Workstation's phone runs it for real.
const APP_URL = `${SAME_ORIGIN ? '/app/' : 'http://localhost:4000/app/'}?doppelganger=build`;

interface Props {
  project: ProjectInfo;
  /** The project's phone app answers, so the phone can load it. */
  ready: boolean;
  /** Double-clicking a built screen opens the code behind it in the Workstation. */
  onOpenScreen: (screen: Screen) => void;
  /** A drawn screen, a link or a screen's annotations: send this message to the Design agent (vault/Decisions/0040). */
  onDesign: (message: string) => void;
  /** A design brief handed off: send this message to the Build agent, in the Workstation. */
  onBuild: (message: string) => void;
  /** A built brief: send this message to the Test agent, in the Workstation. */
  onTest: (message: string) => void;
}

export function BuildView({ project, ready, onOpenScreen, onDesign, onBuild, onTest }: Props) {
  const map = useScreens();
  const features = useFeatures();
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const selectedScreen = (selected && map?.screens.find(s => s.name === selected)) || null;

  // Selecting a built screen shows it in the phone, and keeps showing it after a reload. An
  // app may register a screen only in some states (the to-do app has My todos only once logged
  // in), so the phone says when it can't open one yet, and opens it as soon as it can.
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameLoads, setFrameLoads] = useState(0);
  const shown = selectedScreen?.status === 'built' ? selectedScreen.name : null;
  const [showState, setShowState] = useState<ShowState>('idle');
  useEffect(() => showScreenIn(frameRef.current, shown, setShowState), [shown, frameLoads]);

  // Annotations on the selected screen. A built screen can be drawn on once the phone is on it.
  const [tool, setTool] = useState<Tool>('select');
  const [showResolved, setShowResolved] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    setTool('select');
    setNote(null);
  }, [selected]);
  const screenNotes = useMemo(() => (selectedScreen ? (map?.annotations ?? []).filter(n => n.screen === selectedScreen.name) : []), [map, selectedScreen]);
  const numbers = useMemo(() => new Map(screenNotes.map((n, i) => [n.id, i + 1])), [screenNotes]);
  const visibleNotes = useMemo(() => screenNotes.filter(n => showResolved || n.status !== 'resolved'), [screenNotes, showResolved]);
  const onScreen = !!selectedScreen && (selectedScreen.status === 'proposed' || (selectedScreen.status === 'built' && showState === 'shown'));
  const cantDraw = !ready
    ? 'The app is starting'
    : !selectedScreen
      ? 'Select a screen on the map to annotate it'
      : selectedScreen.status === 'gone'
        ? `${selectedScreen.title} has left the code`
        : !onScreen
          ? `The phone isn’t on ${selectedScreen.title} yet`
          : null;
  useEffect(() => {
    if (cantDraw) setTool('select');
  }, [cantDraw]);

  /** Runs a change and shows its error, if any. The map itself comes back on the live stream. */
  const change = useCallback(<T,>(write: Promise<T>) =>
    write.then(
      result => {
        setError(null);
        return result;
      },
      (e: Error) => {
        setError(e.message);
        throw e;
      },
    ), []);

  /** Draws a screen, linked from `from` when given, and selects it so the inspector shows it. */
  const propose = (title: string, from: string | null, description?: string, designNotes?: string) =>
    change(buildApi.propose(title, from, description, designNotes)).then(screen => setSelected(screen.name));
  const [adding, setAdding] = useState(false);
  const [briefsOpen, setBriefsOpen] = useState(false);

  /** Hands work to the Design agent: designing a screen or link, or the changes annotations ask for. */
  const build = useCallback(
    (handoff: Promise<{ message: string }>) => void change(handoff).then(({ message }) => onDesign(message), () => undefined),
    [change, onDesign],
  );
  /** Hands a design brief on, to the Build agent or the Test agent. */
  const handOff = useCallback(
    (handoff: Promise<{ message: string }>, to: (message: string) => void) => change(handoff).then(({ message }) => to(message)),
    [change],
  );
  const annotate: AnnotateActions = useMemo(
    () => ({
      create: body => change(buildApi.annotate({ screen: selected!, ...body })),
      update: (id, patch) => change(buildApi.updateAnnotation(id, patch)),
      remove: id => change(buildApi.removeAnnotation(id)).then(() => setNote(current => (current === id ? null : current))),
    }),
    [change, selected],
  );

  const briefActions: BriefActions = useMemo(
    () => ({
      draft: body => change(buildApi.draftBrief(body)),
      update: (id, body) => change(buildApi.updateBrief(id, body)),
      remove: id => change(buildApi.removeBrief(id)),
      build: id => handOff(buildApi.buildBrief(id), onBuild),
      test: id => handOff(buildApi.testBrief(id), onTest),
    }),
    [change, handOff, onBuild, onTest],
  );

  /**
   * Adds a screen, with a link from each screen that opens it, and asks the Design agent to
   * suggest where else it should be opened from, and how, when the person wants that.
   */
  const addScreen = async (title: string, froms: EntryPoint[], ask: boolean, description?: string, designNotes?: string) => {
    const screen = await change(buildApi.propose(title, null, description, designNotes));
    for (const entry of froms) await change(buildApi.proposeLink(entry.name, screen.name, entry.how.trim() || undefined));
    setSelected(screen.name);
    if (ask) build(buildApi.navigationHandoff(screen.name));
  };

  const open = useCallback(
    (name: string) => {
      const screen = map?.screens.find(s => s.name === name);
      if (!screen) return;
      if (screen.status === 'built') onOpenScreen(screen);
      else if (screen.status === 'proposed') build(buildApi.handoff(name));
    },
    [map, onOpenScreen, build],
  );

  return (
    <div className="ws-root ws-buildview">
      <section className="ws-bv-phone">
        <div className="ws-bv-head">
          <div>
            <div className="ws-bv-name">{project.name}</div>
            <code className="ws-bv-root">{project.root}</code>
          </div>
          <button type="button" className="ws-btn" onClick={() => setReloads(n => n + 1)} aria-label="Reload the app">
            <Icon.refresh /> Reload
          </button>
        </div>
        <PhoneFrame>
          {ready ? (
            <iframe
              key={`${project.slug}-${reloads}`}
              ref={frameRef}
              className="ws-app-frame"
              src={APP_URL}
              title={project.name}
              onLoad={() => setFrameLoads(n => n + 1)}
            />
          ) : null}
          {ready && selectedScreen?.status === 'proposed' ? (
            <div className="ws-bv-blank" aria-label={`${selectedScreen.title}, not built yet`}>
              <div className="ws-bv-blank-title">{selectedScreen.title}</div>
              <p>Proposed: not in the app yet. Sketch what goes on it.</p>
            </div>
          ) : null}
          {ready && selectedScreen && onScreen ? (
            <AnnotationLayer notes={visibleNotes} numbers={numbers} tool={tool} selected={note} onSelect={setNote} actions={annotate} onDrawn={() => undefined} />
          ) : null}
          {ready ? null : (
            <div className="ws-bv-wait">
              <span className="ws-s-spin" /> Starting {project.name}…
            </div>
          )}
        </PhoneFrame>
        {ready && selectedScreen && showState === 'unavailable' ? (
          <p className="ws-bv-phone-note" role="status">
            The app doesn’t have <strong>{selectedScreen.title}</strong> open to it right now: its navigator registers that screen only in some states, such as after logging in.
            Use the app to get there, and the phone moves to {selectedScreen.title} as soon as it can.
          </p>
        ) : null}
        <AnnotateToolbar tool={tool} onTool={setTool} count={screenNotes.filter(n => n.status === 'open').length} showResolved={showResolved} onShowResolved={setShowResolved} disabled={cantDraw} />
        {selectedScreen && selectedScreen.status !== 'gone' ? (
          <AnnotationList
            screen={selectedScreen}
            notes={screenNotes.filter(n => showResolved || n.status !== 'resolved')}
            numbers={numbers}
            selected={note}
            onSelect={setNote}
            actions={annotate}
            sendable={screenNotes.some(n => n.status === 'open')}
            onSend={() => build(buildApi.notesHandoff(selectedScreen.name))}
          />
        ) : null}
      </section>

      <section className="ws-bv-graph">
        {error ? (
          <div className="ws-bv-error" role="alert">
            {error}
            <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
              <Icon.x />
            </button>
          </div>
        ) : null}
        {map?.problems.length ? (
          <ul className="ws-bv-problems">
            {map.problems.map(p => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : null}
        {map?.unlisted?.length ? (
          <p className="ws-bv-unlisted-note">
            {map.unlisted.length === 1 ? 'A screen file isn’t' : `${map.unlisted.length} screen files aren’t`} in the app’s navigator yet: {map.unlisted.map(s => s.file).join(', ')}.
            Add {map.unlisted.length === 1 ? 'it' : 'them'} from the dashed card{map.unlisted.length === 1 ? '' : 's'} on the map.
          </p>
        ) : null}
        <ScreenGraph
          map={map}
          onAddUnlisted={name => change(buildApi.addUnlisted(name)).then(() => setSelected(name), () => undefined)}
          onLink={(from, to) => void change(buildApi.proposeLink(from, to)).catch(() => undefined)}
          onLinkNew={(from, title) => propose(title, from)}
          onBuild={name => build(buildApi.handoff(name))}
          onForget={name => void change(buildApi.remove(name)).then(() => setSelected(null), () => undefined)}
          selected={selected}
          onSelect={setSelected}
          onOpen={open}
          onAddScreen={() => setAdding(true)}
          onBriefs={() => setBriefsOpen(true)}
          waiting={waitingOnYou(map?.briefs ?? []).length}
        />
        {briefsOpen && map ? <BriefsDialog map={map} actions={briefActions} onClose={() => setBriefsOpen(false)} /> : null}
        {adding && map ? (
          <AddScreenDialog
            screens={map.screens.filter(s => s.status !== 'gone')}
            from={selectedScreen && selectedScreen.status !== 'gone' ? selectedScreen.name : null}
            onCancel={() => setAdding(false)}
            onAdd={(title, froms, ask, description, designNotes) => addScreen(title, froms, ask, description, designNotes).then(() => setAdding(false))}
          />
        ) : null}
      </section>

      <ScreenInspector
        project={project}
        map={map}
        features={features}
        selected={selectedScreen}
        onSelect={setSelected}
        onOpenCode={onOpenScreen}
        dataActions={{
          proposeItem: body => change(buildApi.proposeItem(body)),
          updateItem: (name, patch) => change(buildApi.updateItem(name, patch)),
          removeItem: name => change(buildApi.removeItem(name)),
          addUse: (node, item, side) => change(buildApi.addUse(node, item, side)),
          removeUse: (node, item, side) => change(buildApi.removeUse(node, item, side)),
          wire: (item, from, to) => change(buildApi.wire(item, from, to)),
          unwire: (item, from, to) => change(buildApi.unwire(item, from, to)),
        }}
        actions={{
          rename: (name, title) => change(buildApi.rename(name, title)),
          describe: (name, text) => change(buildApi.describe(name, text)),
          setDesignNotes: (name, text) => change(buildApi.setDesignNotes(name, text)),
          link: (from, to) => change(buildApi.proposeLink(from, to)),
          acceptLink: (from, to) => change(buildApi.acceptLink(from, to)),
          suggestNavigation: name => build(buildApi.navigationHandoff(name)),
          build: name => build(buildApi.handoff(name)),
          buildLink: (from, to) => build(buildApi.handoffLink(from, to)),
          cancel: name => change(buildApi.remove(name)).then(() => setSelected(null)),
          cancelLink: (from, to) => change(buildApi.removeLink(from, to)),
        }}
      />
    </div>
  );
}

/** A screen that opens the new one, and how: "a row in the friends list". */
export interface EntryPoint {
  name: string;
  how: string;
}

/**
 * The larger pop-up for a new screen: its name, what it is for, how it should look, and where it
 * is opened from. A screen can be opened from several others, and the Design agent can suggest
 * where and how instead.
 */
function AddScreenDialog({
  screens,
  from: initialFrom,
  onCancel,
  onAdd,
}: {
  screens: Screen[];
  from: string | null;
  onCancel: () => void;
  onAdd: (title: string, froms: EntryPoint[], ask: boolean, description?: string, designNotes?: string) => Promise<unknown>;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [designNotes, setDesignNotes] = useState('');
  const [froms, setFroms] = useState<EntryPoint[]>(initialFrom ? [{ name: initialFrom, how: '' }] : []);
  const [ask, setAsk] = useState(true);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onCancel();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);
  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    void onAdd(title.trim(), froms, ask, description.trim() || undefined, designNotes.trim() || undefined)
      .catch(() => undefined)
      .finally(() => setBusy(false));
  };
  const picked = (name: string) => froms.find(entry => entry.name === name);
  const toggle = (name: string, on: boolean) => setFroms(current => (on ? [...current, { name, how: '' }] : current.filter(entry => entry.name !== name)));
  const setHow = (name: string, how: string) => setFroms(current => current.map(entry => (entry.name === name ? { ...entry, how } : entry)));
  return (
    <div className="ws-bv-modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onCancel()}>
      <form className="ws-bv-modal" role="dialog" aria-modal="true" aria-labelledby="ws-bv-add-title" onSubmit={submit}>
        <h2 id="ws-bv-add-title">Add a screen</h2>
        <p className="ws-muted">It is proposed: nothing is written to the code until the agent builds it.</p>
        <label>
          <span>Name</span>
          <input autoFocus value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Settings" />
        </label>
        <label>
          <span>Description</span>
          <textarea
            rows={5}
            value={description}
            onChange={e => setDescription(e.target.value)}
            onKeyDown={e => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && submit()}
            placeholder="What the screen is for, and what someone does on it"
          />
        </label>
        <label>
          <span>Design notes</span>
          <textarea
            rows={4}
            value={designNotes}
            onChange={e => setDesignNotes(e.target.value)}
            onKeyDown={e => (e.metaKey || e.ctrlKey) && e.key === 'Enter' && submit()}
            placeholder="How it should look and feel: calm, lots of space, one big Add button"
            aria-describedby="ws-bv-add-notes-hint"
          />
          <small id="ws-bv-add-notes-hint" className="ws-muted">
            For the Design agent: it follows these when it designs the screen.
          </small>
        </label>
        <fieldset className="ws-bv-add-from">
          <legend>Opened from</legend>
          {screens.length ? (
            <ul>
              {screens.map(s => {
                const entry = picked(s.name);
                return (
                  <li key={s.name}>
                    <label className="ws-bv-brief-check">
                      <input type="checkbox" checked={!!entry} onChange={e => toggle(s.name, e.target.checked)} />
                      {s.title}
                    </label>
                    {entry ? (
                      <input
                        value={entry.how}
                        onChange={e => setHow(s.name, e.target.value)}
                        placeholder="How, if you know: a button, a row in a list, a tab"
                        aria-label={`How ${s.title} opens it`}
                      />
                    ) : null}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="ws-muted">It is the first screen.</p>
          )}
          <label className="ws-bv-brief-check">
            <input type="checkbox" checked={ask} onChange={e => setAsk(e.target.checked)} />
            {froms.length ? 'Ask the Design agent where else it should be opened from, and how' : 'Ask the Design agent where it should be opened from, and how'}
          </label>
          <small className="ws-muted">The agent suggests each way in as a dashed link on the map, for you to accept or dismiss.</small>
        </fieldset>
        <div className="ws-bv-modal-actions">
          <button type="button" className="ws-btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="ws-btn ws-primary" disabled={!title.trim() || busy}>
            <Icon.plus /> Add screen
          </button>
        </div>
      </form>
    </div>
  );
}

/** The bar along the bottom of the map: adding a screen, the design briefs, and moving around the map. */
function GraphBar({
  onAddScreen,
  onBriefs,
  waiting,
  flow,
}: {
  onAddScreen: () => void;
  onBriefs: () => void;
  /** Briefs waiting on the person: to hand off, to redesign, or to test. */
  waiting: number;
  flow: RefObject<ReactFlowInstance<ScreenNode, MapFlowEdge> | null>;
}) {
  return (
    <div className="ws-bv-bar" role="toolbar" aria-label="Map tools">
      <button type="button" className="ws-btn ws-primary" onClick={onAddScreen}>
        <Icon.plus /> Add screen
      </button>
      <button type="button" className="ws-btn" onClick={onBriefs} title="Hand a finished design to the Build agent">
        Briefs{waiting ? <span className="ws-bv-bar-count" aria-label={`${waiting} waiting on you`}>{waiting}</span> : null}
      </button>
      <span className="ws-bv-bar-sep" aria-hidden="true" />
      <button type="button" className="ws-bv-bar-icon" onClick={() => void flow.current?.zoomOut()} aria-label="Zoom out" title="Zoom out">
        <Icon.minus />
      </button>
      <button type="button" className="ws-bv-bar-icon" onClick={() => void flow.current?.zoomIn()} aria-label="Zoom in" title="Zoom in">
        <Icon.plus />
      </button>
      <button type="button" className="ws-bv-bar-icon" onClick={() => void flow.current?.fitView({ padding: 0.3, maxZoom: 1 })} aria-label="Fit the map" title="Fit the map">
        <Icon.fit />
      </button>
    </div>
  );
}

type ScreenNode =
  | Node<
      {
        screen: Screen;
        unlinked: boolean;
        /** A link is being dragged, and could be dropped here. */
        target: boolean;
        onBuild: (name: string) => void;
        onForget: (name: string) => void;
        /** Gates and scopes it is in that couldn't be drawn as areas (areas.ts). */
        chips: AreaChip[];
      },
      'screen'
    >
  | Node<{ screen: UnlistedScreen; onAdd: (name: string) => Promise<unknown> }, 'unlisted'>
  | Node<DrawnArea, 'area'>;

const nodeTypes = { screen: ScreenCard, unlisted: UnlistedCard, area: AreaCard };

type LinkFlowEdge = Edge<{ points: { x: number; y: number }[] }, 'map'>;
type MapFlowEdge = LinkFlowEdge;

/** A link drawn along the route the layout found for it, with rounded corners. */
function MapEdge({ id, data, markerEnd }: EdgeProps<LinkFlowEdge>) {
  const points = data?.points ?? [];
  if (points.length < 2) return null;
  return <BaseEdge id={id} path={roundedPath(points)} markerEnd={markerEnd} />;
}

const edgeTypes = { map: MapEdge };

function ScreenGraph({
  map,
  onAddUnlisted,
  selected,
  onLink,
  onLinkNew,
  onBuild,
  onForget,
  onSelect,
  onOpen,
  onAddScreen,
  onBriefs,
  waiting,
}: {
  map: ScreenMap | null;
  onAddUnlisted: (name: string) => Promise<unknown>;
  selected: string | null;
  onLink: (from: string, to: string) => void;
  /** A link dropped on empty space: propose a new screen there, opened from `from`. */
  onLinkNew: (from: string, title: string) => Promise<unknown>;
  onBuild: (name: string) => void;
  onForget: (name: string) => void;
  onSelect: (name: string | null) => void;
  onOpen: (name: string) => void;
  onAddScreen: () => void;
  onBriefs: () => void;
  waiting: number;
}) {
  const screens = useMemo(() => map?.screens ?? [], [map]);
  const unlisted = useMemo(() => map?.unlisted ?? [], [map]);
  // The map is laid out as a tree, with every link routed around the cards (mapLayout.ts).
  // Until it answers, a simple column layout stands in. Cards stay where the layout puts them, so routes stay right.
  const [layout, setLayout] = useState<MapLayout | null>(null);
  const all = useMemo<MapScreen[]>(() => [...screens, ...unlisted.map(file => ({ ...file, links: [] }))], [screens, unlisted]);
  // Screens a link can start from or go to: built and proposed ones, not gone ones or files not in the app.
  const linkable = useMemo(() => new Set(screens.filter(s => s.status !== 'gone').map(s => s.name)), [screens]);
  const shapeKey = all.map(s => `${s.name}:${s.links.join(',')}`).join('|');
  useEffect(() => {
    let alive = true;
    void layoutMap(all).then(next => alive && setLayout(next));
    return () => {
      alive = false;
    };
    // Only a change to which screens exist or how they link changes the layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeKey]);
  const placed = useMemo(() => place(all), [all]);
  // The screen a link is being dragged from, so every other screen can show it is a target.
  const [linkingFrom, setLinkingFrom] = useState<string | null>(null);
  // A link dropped on empty space: where, to ask for the new screen's name there.
  const [drop, setDrop] = useState<{ from: string; x: number; y: number } | null>(null);

  // Gates and scopes (vault/Decisions/0038), drawn once the layout has placed the cards.
  const plan = useMemo(() => planAreas(map?.data ?? [], screens, layout?.positions ?? {}, { w: CARD_W, h: CARD_H }), [map, screens, layout]);

  const [nodes, setNodes] = useState<ScreenNode[]>([]);
  useEffect(() => {
    setNodes([
      // Behind the cards, and never in the way of a click or a link being dragged.
      ...plan.areas.map(
        (area): ScreenNode => ({
          id: `area:${area.item}`,
          type: 'area',
          position: { x: area.x, y: area.y },
          width: area.w,
          height: area.h,
          data: area,
          zIndex: -1,
          selectable: false,
          draggable: false,
          connectable: false,
          focusable: false,
          style: { pointerEvents: 'none' },
        }),
      ),
      ...screens.map(
        (screen): ScreenNode => ({
          id: screen.name,
          type: 'screen',
          position: layout?.positions[screen.name] ?? placed[screen.name],
          width: CARD_W,
          height: CARD_H,
          data: {
            screen,
            // Nothing recorded either way: it opens no screen, and no screen opens it.
            unlinked: screen.status !== 'gone' && !screen.links.length && !all.some(other => other.links.includes(screen.name)),
            target: !!linkingFrom && linkingFrom !== screen.name && linkable.has(screen.name),
            onBuild,
            onForget,
            chips: plan.chips[screen.name] ?? [],
          },
          selected: screen.name === selected,
          connectable: screen.status !== 'gone',
        }),
      ),
      ...unlisted.map(
        (screen): ScreenNode => ({
          id: screen.name,
          type: 'unlisted',
          position: layout?.positions[screen.name] ?? placed[screen.name],
          width: CARD_W,
          height: CARD_H,
          data: { screen, onAdd: onAddUnlisted },
          selectable: false,
          connectable: false,
        }),
      ),
    ]);
  }, [screens, unlisted, all, onAddUnlisted, onBuild, onForget, placed, layout, selected, linkingFrom, linkable, plan]);

  // Forward links are solid and run left to right. A return link (Back, Home) is muted and
  // dashed: it leaves from the left of its screen and arrives on the right of the one it
  // returns to, on pins of its own lower down the cards (mapLayout.ts).
  const edges = useMemo<MapFlowEdge[]>(() => {
    if (!layout) return [];
    return all.flatMap(screen =>
      screen.links
        .filter(to => all.some(s => s.name === to) && to !== screen.name)
        .map(to => {
          const id = linkId(screen.name, to);
          const back = layout.returns.has(id);
          const unlistedEnd = !linkable.has(screen.name) || !linkable.has(to);
          const suggested = !!map?.links.some(link => link.from === screen.name && link.to === to && link.suggested);
          return {
            id,
            source: screen.name,
            target: to,
            sourceHandle: back ? 'back' : 'out',
            targetHandle: back ? 'return' : 'in',
            type: 'map',
            data: { points: layout.routes[id] ?? [] },
            markerEnd: back ? { type: MarkerType.ArrowClosed, width: 12, height: 12, color: '#8e8e93' } : { type: MarkerType.ArrowClosed, width: 18, height: 18 },
            className: `${back ? 'ws-bv-edge-back' : 'ws-bv-edge'}${unlistedEnd ? ' ws-bv-edge-unlisted' : ''}${suggested ? ' ws-bv-edge-suggested' : ''}`,
            selectable: false,
          } satisfies LinkFlowEdge;
        }),
    );
  }, [all, linkable, layout, map]);

  const onNodesChange = useCallback((changes: NodeChange<ScreenNode>[]) => setNodes(ns => applyNodeChanges(changes, ns)), []);

  // A new screen or link can move every column, so bring them all back into view.
  const flow = useRef<ReactFlowInstance<ScreenNode, MapFlowEdge> | null>(null);
  // Wait a moment: React Flow can only fit nodes it has already measured.
  useEffect(() => {
    const timer = setTimeout(() => void flow.current?.fitView({ padding: 0.2, maxZoom: 1, duration: 250 }), 120);
    return () => clearTimeout(timer);
  }, [layout]);
  // So does the canvas changing size.
  const canvas = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => void flow.current?.fitView({ padding: 0.3, maxZoom: 1 }), 120);
    });
    ro.observe(el);
    return () => {
      clearTimeout(timer);
      ro.disconnect();
    };
  }, []);

  const onConnect = useCallback((c: Connection) => {
    if (c.source && c.target && c.source !== c.target) onLink(c.source, c.target);
  }, [onLink]);
  // Only the ⊕ pin starts a link; the pins return links are drawn to are for show.
  // A screen not in the app yet can't be linked to: add it first.
  const isValidConnection = useCallback(
    (c: Connection | Edge) => c.source !== c.target && c.sourceHandle === 'out' && c.targetHandle === 'in' && linkable.has(c.target),
    [linkable],
  );

  // Dropping anywhere on a screen links to it, not only on its pin. Dropping on empty space
  // offers a new screen there, already linked.
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: { isValid: boolean | null; fromNode?: { id: string } | null }) => {
      const from = state.fromNode?.id ?? linkingFrom;
      setLinkingFrom(null);
      if (state.isValid || !from) return;
      const point = 'changedTouches' in event ? event.changedTouches[0] : event;
      const under = document.elementFromPoint(point.clientX, point.clientY);
      const card = under?.closest('.react-flow__node') as HTMLElement | null;
      if (card?.dataset.id) {
        if (card.dataset.id !== from && linkable.has(card.dataset.id)) onLink(from, card.dataset.id);
        return;
      }
      const box = canvas.current?.getBoundingClientRect();
      if (box && under?.closest('.react-flow__pane')) setDrop({ from, x: point.clientX - box.left, y: point.clientY - box.top });
    },
    [linkingFrom, onLink, linkable],
  );

  return (
    <div className={`ws-bv-canvas${linkingFrom ? ' ws-bv-linking' : ''}`} ref={canvas}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
        onNodesChange={onNodesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onConnectStart={(_, params) => {
          setDrop(null);
          setLinkingFrom(params.nodeId ?? null);
        }}
        onConnectEnd={onConnectEnd}
        connectionRadius={48}
        onInit={instance => (flow.current = instance)}
        // A file not in the app yet can't be selected or opened: its card's button adds it.
        onNodeClick={(_, node) => screens.some(s => s.name === node.id) && onSelect(node.id)}
        onNodeDoubleClick={(_, node) => onOpen(node.id)}
        zoomOnDoubleClick={false}
        onPaneClick={() => {
          onSelect(null);
          setDrop(null);
        }}
        colorMode="system"
        fitView
        fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
        nodesConnectable
        deleteKeyCode={null}
      >
        <Background gap={20} />
      </ReactFlow>
      <GraphBar onAddScreen={onAddScreen} onBriefs={onBriefs} waiting={waiting} flow={flow} />
      {drop ? (
        <NewLinkedScreen
          from={screens.find(s => s.name === drop.from)?.title ?? drop.from}
          x={drop.x}
          y={drop.y}
          onCancel={() => setDrop(null)}
          onCreate={title => onLinkNew(drop.from, title).then(() => setDrop(null))}
        />
      ) : null}
    </div>
  );
}

/** Asked where a link was dropped on empty space: the name of the screen it should open. */
function NewLinkedScreen({ from, x, y, onCancel, onCreate }: { from: string; x: number; y: number; onCancel: () => void; onCreate: (title: string) => Promise<unknown> }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="ws-bv-newlink"
      style={{ left: x, top: y }}
      onSubmit={e => {
        e.preventDefault();
        if (!title.trim() || busy) return;
        setBusy(true);
        void onCreate(title.trim())
          .catch(() => undefined)
          .finally(() => setBusy(false));
      }}
    >
      <div className="ws-eyebrow">New screen opened from {from}</div>
      <input
        autoFocus
        value={title}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => e.key === 'Escape' && onCancel()}
        placeholder="Name, e.g. Settings"
        aria-label="New screen name"
      />
      <div className="ws-bv-newlink-actions">
        <button type="button" className="ws-btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="ws-btn ws-primary" disabled={!title.trim() || busy}>
          Propose and link
        </button>
      </div>
    </form>
  );
}

/** A screen file the navigator doesn't use: the app can't open it until it is added. */
function UnlistedCard({ data }: NodeProps<Extract<ScreenNode, { type: 'unlisted' }>>) {
  const { screen, onAdd } = data;
  const [busy, setBusy] = useState(false);
  return (
    <div className="ws-bv-node ws-bv-node-unlisted">
      <Handle type="target" position={Position.Left} id="in" className="ws-bv-pin-hidden ws-bv-pin-in" isConnectable={false} />
      <Handle type="source" position={Position.Left} id="back" className="ws-bv-pin-hidden ws-bv-pin-back" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="return" className="ws-bv-pin-hidden ws-bv-pin-return" isConnectable={false} />
      <div className="ws-bv-node-kind">Not in the app yet</div>
      <div className="ws-bv-node-body">
        <div className="ws-bv-node-title">{screen.title}</div>
        <code className="ws-bv-node-file">{screen.file}</code>
      </div>
      <div className="ws-bv-node-links">
        <button
          type="button"
          className="ws-btn ws-primary nodrag"
          disabled={busy}
          onClick={e => {
            e.stopPropagation();
            setBusy(true);
            void onAdd(screen.name).finally(() => setBusy(false));
          }}
        >
          {busy ? 'Adding…' : 'Add to app'}
        </button>
      </div>
      <Handle type="source" position={Position.Right} id="out" className="ws-bv-pin-hidden ws-bv-pin-out" isConnectable={false} />
    </div>
  );
}

/** An area's label: its condition, as a name ("Signed in"). The border tells a gate from a scope. */
export function areaLabel(area: { condition: string }): string {
  return area.condition.charAt(0).toUpperCase() + area.condition.slice(1);
}

/** A gate or scope: a shaded area behind the screens that need its item. */
function AreaCard({ data }: NodeProps<Extract<ScreenNode, { type: 'area' }>>) {
  return (
    <div className={`ws-bv-area ws-bv-area-${data.area}`} title={`${data.area === 'gate' ? 'Gate' : 'Scope'}: ${data.item}`}>
      <span className="ws-bv-area-label">{areaLabel(data)}</span>
    </div>
  );
}

function ScreenCard({ data }: NodeProps<Extract<ScreenNode, { type: 'screen' }>>) {
  const { screen, unlinked, target, onBuild, onForget, chips } = data;
  const status = screen.status;
  return (
    <div className={`ws-bv-node ws-bv-node-${status}${unlinked ? ' ws-bv-unlinked' : ''}${target ? ' ws-bv-drop' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="ws-bv-pin ws-bv-pin-in" isConnectable={status !== 'gone'} />
      {/* Where return links leave and arrive: drawn to, never dragged from. */}
      <Handle type="source" position={Position.Left} id="back" className="ws-bv-pin-hidden ws-bv-pin-back" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="return" className="ws-bv-pin-hidden ws-bv-pin-return" isConnectable={false} />
      <div className="ws-bv-node-kind">
        {status === 'proposed' ? <span className="ws-bv-chip ws-bv-chip-proposed">Proposed</span> : status === 'gone' ? <span className="ws-bv-chip ws-bv-chip-gone">Gone from the code</span> : 'Screen'}
        {chips.length ? (
          <span className="ws-bv-area-chips">
            {chips.map(chip => (
              <span key={chip.item} className={`ws-bv-area-chip ws-bv-area-chip-${chip.area}`} title={areaLabel(chip)}>
                {chip.item}
              </span>
            ))}
          </span>
        ) : null}
      </div>
      <div className="ws-bv-node-body">
        <div className="ws-bv-node-title">{screen.title}</div>
        {status === 'built' ? <code className="ws-bv-node-file">{screen.file ?? 'file not found'}</code> : null}
      </div>
      <div className="ws-bv-node-links">
        {status === 'proposed' ? (
          <button
            type="button"
            className="ws-btn ws-primary nodrag"
            onClick={e => {
              e.stopPropagation();
              onBuild(screen.name);
            }}
          >
            Design with the agent
          </button>
        ) : status === 'gone' ? (
          <button
            type="button"
            className="ws-btn nodrag"
            onClick={e => {
              e.stopPropagation();
              onForget(screen.name);
            }}
          >
            Forget it
          </button>
        ) : target ? (
          'Drop to link here'
        ) : unlinked ? (
          'No record of how this page links to other pages'
        ) : screen.links.length ? (
          `Opens ${screen.links.length} screen${screen.links.length > 1 ? 's' : ''}`
        ) : (
          'Opens no screens yet'
        )}
      </div>
      {status !== 'gone' ? (
        <Handle type="source" position={Position.Right} id="out" className="ws-bv-pin ws-bv-pin-out" title="Drag onto another screen to record a link">
          <span className="ws-bv-pin-label">⊕ link</span>
        </Handle>
      ) : (
        <Handle type="source" position={Position.Right} id="out" className="ws-bv-pin-hidden ws-bv-pin-out" isConnectable={false} />
      )}
    </div>
  );
}
