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
import { appsApi, type AppInfo, type Screen, type ScreenMap, type UnlistedScreen } from '../apps';
import type { UnbuiltTarget } from '../workstation/inspect';
import { AgentPanel } from './AgentPanel';
import { LogicEditor } from './LogicEditor';
import { ScreenInspector } from './ScreenInspector';
import { place } from './flow';
import { CARD_H, CARD_W, layoutMap, linkId, roundedPath, type MapLayout } from './mapLayout';
import { showScreenIn } from './showScreen';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { PhoneFrame } from '../workstation/phone/PhoneFrame';
import { Icon } from '../workstation/icons';
import '../workstation/workstation.css';
import './build.css';

// Build: work on an app made in Doppelgänger. The phone runs the real app; the
// graph is its screens (level 1, app states) and the buttons that open one from
// another. Adding a screen or drawing a wire writes code in the app's folder, and
// the graph is read back from that code, so a hand edit shows up here too. A
// screen file written outside Doppelgänger's own flow, and not in the app's
// screen list yet, shows as a dashed card that can be added to the app.

const SAME_ORIGIN = !import.meta.env.DEV;
const APP_URL = SAME_ORIGIN ? '/app/' : 'http://localhost:4000/app/';
const READ_EVERY_MS = 2000;

interface Props {
  app: AppInfo;
  /** The app's dev server answers, so the phone can load it. */
  ready: boolean;
  /** The agent that can write a screen, or null. */
  agent: string | null;
  /** A button to start building: open its screen's logic graph with the button on it. */
  start?: UnbuiltTarget | null;
  onStarted?: () => void;
  /** Double-clicking a screen opens the code behind it in the Workstation. */
  onOpenScreen: (screen: Screen) => void;
  /** Tells the page which screen is selected, so the Workstation can open on it. */
  onSelectScreen?: (name: string | null) => void;
}

export function BuildView({ app, ready, agent, start, onStarted, onOpenScreen, onSelectScreen }: Props) {
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => onSelectScreen?.(selected), [selected, onSelectScreen]);
  // The screen whose logic graph is open, in place of the screen graph.
  const [logicFor, setLogicFor] = useState<string | null>(null);

  const [map, setMap] = useState<ScreenMap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const logicScreen = logicFor ? map?.screens.find(s => s.name === logicFor) : undefined;
  const [seed, setSeed] = useState<UnbuiltTarget | null>(null);
  const [reloads, setReloads] = useState(0);

  // Only a real change replaces the map, so polling never resets a drag.
  const last = useRef('');
  const keep = useCallback((next: ScreenMap) => {
    const text = JSON.stringify(next);
    if (text !== last.current) {
      last.current = text;
      setMap(next);
    }
  }, []);
  const read = useCallback(() => appsApi.screens(app.slug).then(keep, (e: Error) => setError(e.message)), [app.slug, keep]);
  useEffect(() => {
    if (!start) return;
    setSeed(start.text ? start : null);
    setLogicFor(start.screen);
    // The screen may have just been created, so read the screens again now.
    void read();
    onStarted?.();
  }, [start, onStarted, read]);
  // The open app's features, for the inspector's buttons and state.
  const [features, setFeatures] = useState<FeatureView[]>([]);
  const lastFeatures = useRef('');
  const readFeatures = useCallback(
    () =>
      fetch('/api/features', { cache: 'no-store' })
        .then(res => res.text())
        .then(text => {
          if (text === lastFeatures.current) return;
          lastFeatures.current = text;
          setFeatures(JSON.parse(text) as FeatureView[]);
        })
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    void read();
    void readFeatures();
    const timer = setInterval(() => {
      void read();
      void readFeatures();
    }, READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [read, readFeatures]);
  const selectedScreen = (selected && map?.screens.find(s => s.name === selected)) || null;

  // Selecting a screen shows it in the phone, and keeps showing it after a reload.
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [frameLoads, setFrameLoads] = useState(0);
  useEffect(() => showScreenIn(frameRef.current, selected), [selected, frameLoads]);

  const change = (write: Promise<ScreenMap>) =>
    write.then(
      next => {
        keep(next);
        setError(null);
        return next;
      },
      (e: Error) => {
        setError(e.message);
        throw e;
      },
    );

  /** Adds a screen, links it from `from` when given, and selects it so the inspector shows it. */
  const addThenSelect = (title: string, from: string | null) => {
    const before = new Set(map?.screens.map(s => s.name) ?? []);
    return change(appsApi.addScreen(app.slug, title)).then(async next => {
      const added = next.screens.find(s => !before.has(s.name));
      if (!added) return;
      if (from) await change(appsApi.addLink(app.slug, from, added.name));
      setSelected(added.name);
    });
  };

  return (
    <div className="ws-root ws-buildview">
      <section className="ws-bv-phone">
        <div className="ws-bv-head">
          <div>
            <div className="ws-bv-name">{app.name}</div>
            <code className="ws-bv-root">{app.root}</code>
          </div>
          <button type="button" className="ws-btn" onClick={() => setReloads(n => n + 1)} aria-label="Reload the app">
            <Icon.refresh /> Reload
          </button>
        </div>
        <PhoneFrame>
          {ready ? (
            <iframe
              key={`${app.slug}-${reloads}`}
              ref={frameRef}
              className="ws-app-frame"
              src={APP_URL}
              title={app.name}
              onLoad={() => setFrameLoads(n => n + 1)}
            />
          ) : (
            <div className="ws-bv-wait">
              <span className="ws-s-spin" /> Starting {app.name}…
            </div>
          )}
        </PhoneFrame>
      </section>

      <section className="ws-bv-graph">
        {logicScreen ? (
          <LogicEditor
            key={logicScreen.name}
            app={app}
            screen={logicScreen}
            screens={map?.screens ?? []}
            onBack={() => {
              setLogicFor(null);
              setSeed(null);
            }}
            onBuilt={keep}
            seed={seed?.screen === logicScreen.name ? seed.text : undefined}
          />
        ) : (
          <>
        <Toolbar onAdd={title => addThenSelect(title, selected)} selected={selectedScreen?.title ?? null} />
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
            {map.unlisted.length === 1 ? 'A screen file isn’t' : `${map.unlisted.length} screen files aren’t`} in the app yet: {map.unlisted.map(s => s.file).join(', ')}.
            Add {map.unlisted.length === 1 ? 'it' : 'them'} from the dashed card{map.unlisted.length === 1 ? '' : 's'} on the map.
          </p>
        ) : null}
        <ScreenGraph
          screens={map?.screens ?? []}
          unlisted={map?.unlisted ?? []}
          onAddUnlisted={name =>
            change(appsApi.addUnlisted(app.slug, name)).then(
              () => setSelected(name),
              () => undefined,
            )
          }
          onLink={(from, to) => void change(appsApi.addLink(app.slug, from, to)).catch(() => undefined)}
          onLinkNew={(from, title) => addThenSelect(title, from)}
          selected={selected}
          onSelect={setSelected}
          onOpen={name => {
            const screen = map?.screens.find(s => s.name === name);
            if (screen) onOpenScreen(screen);
          }}
        />
        {/* The agent prompt for the selected screen, docked under the map, apart from the inspector. */}
        {selectedScreen ? (
          <AgentPanel
            key={selectedScreen.name}
            app={app}
            agent={agent}
            screen={selectedScreen}
            onWritten={keep}
            onClose={() => setSelected(null)}
            onOpenCode={() => onOpenScreen(selectedScreen)}
          />
        ) : null}
          </>
        )}
      </section>

      <ScreenInspector
        app={app}
        map={map}
        features={features}
        selected={selectedScreen}
        onSelect={setSelected}
        onOpenCode={onOpenScreen}
        actions={{
          rename: (name, title) => change(appsApi.rename(app.slug, name, title)),
          describe: (name, text) => change(appsApi.setDescription(app.slug, name, text)),
          generate: (name, force) => change(appsApi.describe(app.slug, name, force)),
          link: (from, to) => change(appsApi.addLink(app.slug, from, to)),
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
      <input value={title} onChange={e => setTitle(e.target.value)} placeholder="New screen, e.g. Settings" aria-label="New screen name" />
      <button type="submit" className="ws-btn ws-primary" disabled={!title.trim() || busy}>
        <Icon.plus /> {selected ? `Add screen opened from ${selected}` : 'Add screen'}
      </button>
      <span className="ws-bv-hint">
        Drag a screen’s ⊕ onto another screen to link them, or onto empty space for a new linked screen. Double-click a screen to see its code.
      </span>
    </form>
  );
}

type ScreenNode =
  | Node<{ screen: Screen; first: boolean; unlinked: boolean; target: boolean }, 'screen'>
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
  screens,
  unlisted,
  onAddUnlisted,
  selected,
  onLink,
  onLinkNew,
  onSelect,
  onOpen,
}: {
  screens: Screen[];
  /** Screen files not in the app yet: laid out with the rest, with a button to add each. */
  unlisted: UnlistedScreen[];
  onAddUnlisted: (name: string) => Promise<unknown>;
  selected: string | null;
  onLink: (from: string, to: string) => void;
  /** A link dropped on empty space: make a new screen there, opened from `from`. */
  onLinkNew: (from: string, title: string) => Promise<unknown>;
  onSelect: (name: string | null) => void;
  onOpen: (name: string) => void;
}) {
  // The map is laid out as a tree, with every link routed around the cards (mapLayout.ts).
  // Until it answers, a simple column layout stands in. Cards stay where the layout puts them, so routes stay right.
  const [layout, setLayout] = useState<MapLayout | null>(null);
  const all = useMemo<Screen[]>(() => [...screens, ...unlisted], [screens, unlisted]);
  const listed = useMemo(() => new Set(screens.map(s => s.name)), [screens]);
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

  const [nodes, setNodes] = useState<ScreenNode[]>([]);
  useEffect(() => {
    setNodes([
      ...screens.map(
        (screen, i): ScreenNode => ({
          id: screen.name,
          type: 'screen',
          position: layout?.positions[screen.name] ?? placed[screen.name],
          width: CARD_W,
          height: CARD_H,
          data: {
            screen,
            first: i === 0,
            unlinked: i > 0 && !all.some(other => other.links.includes(screen.name)),
            target: !!linkingFrom && linkingFrom !== screen.name,
          },
          selected: screen.name === selected,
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
  }, [screens, unlisted, all, onAddUnlisted, placed, layout, selected, linkingFrom]);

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
          return {
            id,
            source: screen.name,
            target: to,
            sourceHandle: back ? 'back' : 'out',
            targetHandle: back ? 'return' : 'in',
            type: 'map',
            data: { points: layout.routes[id] ?? [] },
            markerEnd: back ? { type: MarkerType.ArrowClosed, width: 12, height: 12, color: '#8e8e93' } : { type: MarkerType.ArrowClosed, width: 18, height: 18 },
            className: `${back ? 'ws-bv-edge-back' : 'ws-bv-edge'}${listed.has(screen.name) && listed.has(to) ? '' : ' ws-bv-edge-unlisted'}`,
            selectable: false,
          };
        }),
    );
  }, [all, listed, layout]);

  const onNodesChange = useCallback((changes: NodeChange<ScreenNode>[]) => setNodes(ns => applyNodeChanges(changes, ns)), []);

  // A new screen or link can move every column, so bring them all back into view.
  const flow = useRef<ReactFlowInstance<ScreenNode, MapFlowEdge> | null>(null);
  // Wait a moment: React Flow can only fit nodes it has already measured.
  useEffect(() => {
    const timer = setTimeout(() => void flow.current?.fitView({ padding: 0.2, maxZoom: 1, duration: 250 }), 120);
    return () => clearTimeout(timer);
  }, [layout]);
  // So does the canvas changing size, such as when the agent panel opens under it.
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
    (c: Connection | Edge) => c.sourceHandle === 'out' && c.targetHandle === 'in' && c.source !== c.target && listed.has(c.target),
    [listed],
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
        if (card.dataset.id !== from && listed.has(card.dataset.id)) onLink(from, card.dataset.id);
        return;
      }
      const box = canvas.current?.getBoundingClientRect();
      if (box && under?.closest('.react-flow__pane')) setDrop({ from, x: point.clientX - box.left, y: point.clientY - box.top });
    },
    [linkingFrom, onLink, listed],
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
        // A screen not in the app yet can't be shown in the phone or opened: its card's button adds it.
        onNodeClick={(_, node) => listed.has(node.id) && onSelect(node.id)}
        onNodeDoubleClick={(_, node) => listed.has(node.id) && onOpen(node.id)}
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
          Create and link
        </button>
      </div>
    </form>
  );
}

/** A screen file the app's screen list doesn't include: the app can't open it until it is added. */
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
  const { screen, first, unlinked, target } = data;
  return (
    <div className={`ws-bv-node${unlinked ? ' ws-bv-unlinked' : ''}${target ? ' ws-bv-drop' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="ws-bv-pin ws-bv-pin-in" />
      {/* Where return links leave and arrive: drawn to, never dragged from. */}
      <Handle type="source" position={Position.Left} id="back" className="ws-bv-pin-hidden ws-bv-pin-back" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="return" className="ws-bv-pin-hidden ws-bv-pin-return" isConnectable={false} />
      <div className="ws-bv-node-kind">
        Screen{first ? <span className="ws-bv-first">opens first</span> : null}
      </div>
      <div className="ws-bv-node-title">{screen.title}</div>
      <code className="ws-bv-node-file">{screen.file ?? 'file not found'}</code>
      <div className="ws-bv-node-links">
        {target
          ? 'Drop to link here'
          : unlinked
            ? 'Not linked yet: drag another screen’s ⊕ here'
            : screen.links.length
              ? `Opens ${screen.links.length} screen${screen.links.length > 1 ? 's' : ''}`
              : 'Opens no screens yet'}
      </div>
      <Handle type="source" position={Position.Right} id="out" className="ws-bv-pin ws-bv-pin-out" title="Drag onto another screen to link them">
        <span className="ws-bv-pin-label">⊕ link</span>
      </Handle>
    </div>
  );
}
