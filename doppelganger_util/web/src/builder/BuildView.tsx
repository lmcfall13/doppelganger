import {
  Background,
  Controls,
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
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { buildApi, useScreens, type ProjectInfo, type Screen, type ScreenMap, type UnlistedScreen } from '../projects';
import { useFeatures } from '../useFeatures';
import { ScreenInspector } from './ScreenInspector';
import { place } from './flow';
import { CARD_H, CARD_W, layoutMap, linkId, roundedPath, type MapLayout, type MapScreen } from './mapLayout';
import { showScreenIn } from './showScreen';
import { PhoneFrame } from '../workstation/phone/PhoneFrame';
import { Icon } from '../workstation/icons';
import '../workstation/workstation.css';
import './build.css';

// Build: design a project's screens and the buttons that open one from another
// (vault/Decisions/0033). The phone runs the real app. A screen or link drawn here is
// *proposed*: it is kept in Doppelgänger's database, and nothing is written to the code.
// Building it hands it to the Workstation's agent, which proposes the change over the graph
// and writes the code after Approve. Once the code has it, it shows as *built*. One that was
// built and has left the code shows as *gone*. A screen file the navigator doesn't use yet
// shows as a dashed card that can be added to the app.

const SAME_ORIGIN = !import.meta.env.DEV;
const APP_URL = SAME_ORIGIN ? '/app/' : 'http://localhost:4000/app/';

interface Props {
  project: ProjectInfo;
  /** The project's phone app answers, so the phone can load it. */
  ready: boolean;
  /** Double-clicking a built screen opens the code behind it in the Workstation. */
  onOpenScreen: (screen: Screen) => void;
  /** Building a proposed screen or link: send this message to the Workstation's agent. */
  onBuild: (message: string) => void;
}

export function BuildView({ project, ready, onOpenScreen, onBuild }: Props) {
  const map = useScreens();
  const features = useFeatures();
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);
  const selectedScreen = (selected && map?.screens.find(s => s.name === selected)) || null;

  // Selecting a built screen shows it in the phone, and keeps showing it after a reload.
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameLoads, setFrameLoads] = useState(0);
  const shown = selectedScreen?.status === 'built' ? selectedScreen.name : null;
  useEffect(() => showScreenIn(frameRef.current, shown), [shown, frameLoads]);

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
  const propose = (title: string, from: string | null) =>
    change(buildApi.propose(title, from)).then(screen => setSelected(screen.name));

  const build = useCallback(
    (handoff: Promise<{ message: string }>) => void change(handoff).then(({ message }) => onBuild(message), () => undefined),
    [change, onBuild],
  );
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
          ) : (
            <div className="ws-bv-wait">
              <span className="ws-s-spin" /> Starting {project.name}…
            </div>
          )}
        </PhoneFrame>
      </section>

      <section className="ws-bv-graph">
        <Toolbar onAdd={title => propose(title, selectedScreen && selectedScreen.status !== 'gone' ? selectedScreen.name : null)} selected={selectedScreen && selectedScreen.status !== 'gone' ? selectedScreen.title : null} />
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
        />
      </section>

      <ScreenInspector
        project={project}
        map={map}
        features={features}
        selected={selectedScreen}
        onSelect={setSelected}
        onOpenCode={onOpenScreen}
        actions={{
          rename: (name, title) => change(buildApi.rename(name, title)),
          describe: (name, text) => change(buildApi.describe(name, text)),
          link: (from, to) => change(buildApi.proposeLink(from, to)),
          build: name => build(buildApi.handoff(name)),
          buildLink: (from, to) => build(buildApi.handoffLink(from, to)),
          cancel: name => change(buildApi.remove(name)).then(() => setSelected(null)),
          cancelLink: (from, to) => change(buildApi.removeLink(from, to)),
        }}
      />
    </div>
  );
}

function Toolbar({ onAdd, selected }: { onAdd: (title: string) => Promise<unknown>; selected: string | null }) {
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    void onAdd(title.trim()).catch(() => undefined).finally(() => {
      setBusy(false);
      setTitle('');
    });
  };
  return (
    <form className="ws-bv-toolbar" onSubmit={submit}>
      <span className="ws-eyebrow">Screens</span>
      {/* The label stays the same whatever is selected, so the toolbar never changes height under a double-click. */}
      <input
        value={title}
        onChange={e => setTitle(e.target.value)}
        placeholder={selected ? `New screen opened from ${selected}` : 'New screen, e.g. Settings'}
        aria-label="New screen name"
      />
      <button type="submit" className="ws-btn ws-primary" disabled={!title.trim() || busy}>
        <Icon.plus /> Propose
      </button>
      <span className="ws-bv-hint">
        Drag a screen’s ⊕ onto another screen to propose a link, or onto empty space for a new linked screen. Nothing is written to the code until the agent builds it:
        double-click a proposed screen to build it, or a built one to see its code.
      </span>
    </form>
  );
}


type ScreenNode =
  | Node<{ screen: Screen; first: boolean; unlinked: boolean; target: boolean; onBuild: (name: string) => void; onForget: (name: string) => void }, 'screen'>
  | Node<{ screen: UnlistedScreen; onAdd: (name: string) => Promise<unknown> }, 'unlisted'>;

const nodeTypes = { screen: ScreenCard, unlisted: UnlistedCard };

type MapFlowEdge = Edge<{ points: { x: number; y: number }[] }, 'map'>;

/** A link drawn along the route the layout found for it, with rounded corners. */
function MapEdge({ id, data, markerEnd }: EdgeProps<MapFlowEdge>) {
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
}) {
  const screens = useMemo(() => map?.screens ?? [], [map]);
  const unlisted = useMemo(() => map?.unlisted ?? [], [map]);
  const linkStatus = useMemo(() => new Map((map?.links ?? []).map(link => [linkId(link.from, link.to), link.status])), [map]);
  // The map is laid out as a tree, with every link routed around the cards (mapLayout.ts).
  // Until it answers, a simple column layout stands in. Cards stay where the layout puts them, so routes stay right.
  const [layout, setLayout] = useState<MapLayout | null>(null);
  const all = useMemo<MapScreen[]>(() => [...screens, ...unlisted], [screens, unlisted]);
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

  const firstBuilt = screens.find(s => s.status === 'built')?.name;
  const [nodes, setNodes] = useState<ScreenNode[]>([]);
  useEffect(() => {
    setNodes([
      ...screens.map(
        (screen): ScreenNode => ({
          id: screen.name,
          type: 'screen',
          position: layout?.positions[screen.name] ?? placed[screen.name],
          width: CARD_W,
          height: CARD_H,
          data: {
            screen,
            first: screen.name === firstBuilt,
            unlinked: screen.status !== 'gone' && screen.name !== firstBuilt && !all.some(other => other.links.includes(screen.name)),
            target: !!linkingFrom && linkingFrom !== screen.name && linkable.has(screen.name),
            onBuild,
            onForget,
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
  }, [screens, unlisted, all, onAddUnlisted, onBuild, onForget, placed, layout, selected, linkingFrom, linkable, firstBuilt]);

  // Forward links are solid and run left to right. A return link (Back, Home) is muted and
  // dashed: it leaves from the left of its screen and arrives on the right of the one it
  // returns to, on pins of its own lower down the cards (mapLayout.ts). A proposed link is
  // dashed in the proposal colour until the code has it.
  const edges = useMemo<MapFlowEdge[]>(() => {
    if (!layout) return [];
    return all.flatMap(screen =>
      screen.links
        .filter(to => all.some(s => s.name === to) && to !== screen.name)
        .map(to => {
          const id = linkId(screen.name, to);
          const back = layout.returns.has(id);
          const proposed = linkStatus.get(id) === 'proposed';
          const unlistedEnd = !linkable.has(screen.name) || !linkable.has(to);
          return {
            id,
            source: screen.name,
            target: to,
            sourceHandle: back ? 'back' : 'out',
            targetHandle: back ? 'return' : 'in',
            type: 'map',
            data: { points: layout.routes[id] ?? [] },
            markerEnd: back ? { type: MarkerType.ArrowClosed, width: 12, height: 12, color: '#8e8e93' } : { type: MarkerType.ArrowClosed, width: 18, height: 18 },
            className: `${back ? 'ws-bv-edge-back' : 'ws-bv-edge'}${proposed ? ' ws-bv-edge-proposed' : ''}${unlistedEnd ? ' ws-bv-edge-unlisted' : ''}`,
            selectable: false,
          };
        }),
    );
  }, [all, linkable, linkStatus, layout]);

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
    (c: Connection | Edge) => c.sourceHandle === 'out' && c.targetHandle === 'in' && c.source !== c.target && linkable.has(c.target),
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
        <Controls showInteractive={false} />
      </ReactFlow>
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
      <div className="ws-bv-node-title">{screen.title}</div>
      <code className="ws-bv-node-file">{screen.file}</code>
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

function ScreenCard({ data }: NodeProps<Extract<ScreenNode, { type: 'screen' }>>) {
  const { screen, first, unlinked, target, onBuild, onForget } = data;
  const status = screen.status;
  return (
    <div className={`ws-bv-node ws-bv-node-${status}${unlinked ? ' ws-bv-unlinked' : ''}${target ? ' ws-bv-drop' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="ws-bv-pin ws-bv-pin-in" isConnectable={status !== 'gone'} />
      {/* Where return links leave and arrive: drawn to, never dragged from. */}
      <Handle type="source" position={Position.Left} id="back" className="ws-bv-pin-hidden ws-bv-pin-back" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="return" className="ws-bv-pin-hidden ws-bv-pin-return" isConnectable={false} />
      <div className="ws-bv-node-kind">
        {status === 'proposed' ? <span className="ws-bv-chip ws-bv-chip-proposed">Proposed</span> : status === 'gone' ? <span className="ws-bv-chip ws-bv-chip-gone">Gone from the code</span> : 'Screen'}
        {first ? <span className="ws-bv-first">opens first</span> : null}
      </div>
      <div className="ws-bv-node-title">{screen.title}</div>
      {status === 'built' ? <code className="ws-bv-node-file">{screen.file ?? 'file not found'}</code> : null}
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
            Build with the agent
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
          'Not linked yet: drag another screen’s ⊕ here'
        ) : screen.links.length ? (
          `Opens ${screen.links.length} screen${screen.links.length > 1 ? 's' : ''}`
        ) : (
          'Opens no screens yet'
        )}
      </div>
      {status !== 'gone' ? (
        <Handle type="source" position={Position.Right} id="out" className="ws-bv-pin ws-bv-pin-out" title="Drag onto another screen to propose a link">
          <span className="ws-bv-pin-label">⊕ link</span>
        </Handle>
      ) : (
        <Handle type="source" position={Position.Right} id="out" className="ws-bv-pin-hidden ws-bv-pin-out" isConnectable={false} />
      )}
    </div>
  );
}
