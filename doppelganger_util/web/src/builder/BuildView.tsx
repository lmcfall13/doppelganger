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
import { buildApi, useScreens, type DataItem, type ProjectInfo, type Screen, type ScreenMap, type UnlistedScreen } from '../projects';
import { useFeatures } from '../useFeatures';
import { ScreenInspector } from './ScreenInspector';
import { place } from './flow';
import { CARD_H, CARD_W, cardHeight, layoutMap, linkId, roundedPath, type MapLayout, type MapScreen, type MapStorage } from './mapLayout';
import { DataBar, DataEdge, itemOfHandle, PinRows, pinRows, StorageCard, wiredNeeds, wiredTo, type DataFlowEdge, type StorageFlowNode } from './dataPins';
import { showScreenIn } from './showScreen';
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
// With data showing, cards are drawn like Blueprint nodes (vault/Decisions/0036): the data
// each node needs is a pin row on its left, what it provides is on its right, and wires run
// from a provider to what needs it. Storage is a node of its own. These are records too, and
// the agent draws the same ones with Build's tools.

const SAME_ORIGIN = !import.meta.env.DEV;
const DATA_KEY = 'dg.build.data';

/** Whether data pins show, remembered in this browser. */
function useDataShown(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(DATA_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const set = (next: boolean) => {
    setOn(next);
    try {
      localStorage.setItem(DATA_KEY, next ? 'on' : 'off');
    } catch {
      // Storage may be blocked; it is only a convenience.
    }
  };
  return [on, set];
}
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
  const selectedStorage = (selected && map?.storage?.find(s => s.name === selected)) || null;
  const [dataOn, setDataOn] = useDataShown();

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
        <DataBar on={dataOn} onToggle={setDataOn} onAddStorage={input => change(buildApi.addStorage(input)).then(node => setSelected(node.name))} />
        <ScreenGraph
          map={map}
          dataOn={dataOn}
          onWire={(item, from, to) => void change(buildApi.wire(item, from, to)).catch(() => undefined)}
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
        selectedStorage={selectedStorage}
        onSelect={setSelected}
        onOpenCode={onOpenScreen}
        dataActions={{
          proposeItem: body => change(buildApi.proposeItem(body)),
          updateItem: (name, patch) => change(buildApi.updateItem(name, patch)),
          removeItem: name => change(buildApi.removeItem(name)),
          updateStorage: (name, patch) => change(buildApi.updateStorage(name, patch)),
          removeStorage: name => change(buildApi.removeStorage(name)).then(() => setSelected(null)),
          addUse: (node, item, side) => change(buildApi.addUse(node, item, side)),
          removeUse: (node, item, side) => change(buildApi.removeUse(node, item, side)),
          wire: (item, from, to) => change(buildApi.wire(item, from, to)),
          unwire: (item, from, to) => change(buildApi.unwire(item, from, to)),
        }}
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
        Drag a screen’s ⊕ onto another screen to record a link, or onto empty space for a new linked screen. Nothing is written to the code until the agent builds it:
        double-click a proposed screen to build it, or a built one to see its code.
      </span>
    </form>
  );
}


type ScreenNode =
  | Node<
      {
        screen: Screen;
        unlinked: boolean;
        /** A link or a data wire is being dragged, and could be dropped here. */
        target: false | 'link' | 'wire';
        onBuild: (name: string) => void;
        onForget: (name: string) => void;
        /** The project's data items and which of this screen's needs are wired; null hides the pins. */
        pins: { data: DataItem[]; wired: Set<string> } | null;
      },
      'screen'
    >
  | Node<{ screen: UnlistedScreen; onAdd: (name: string) => Promise<unknown> }, 'unlisted'>
  | StorageFlowNode;

const nodeTypes = { screen: ScreenCard, unlisted: UnlistedCard, storage: StorageCard };

type LinkFlowEdge = Edge<{ points: { x: number; y: number }[] }, 'map'>;
type MapFlowEdge = LinkFlowEdge | DataFlowEdge;

/** A link drawn along the route the layout found for it, with rounded corners. */
function MapEdge({ id, data, markerEnd }: EdgeProps<LinkFlowEdge>) {
  const points = data?.points ?? [];
  if (points.length < 2) return null;
  return <BaseEdge id={id} path={roundedPath(points)} markerEnd={markerEnd} />;
}

const edgeTypes = { map: MapEdge, data: DataEdge };

function ScreenGraph({
  map,
  dataOn,
  onWire,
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
  /** Show the data pins and wires. */
  dataOn: boolean;
  /** A wire drawn from `from`'s provides pin to `to`, which is given the need if it lacks it. */
  onWire: (item: string, from: string, to: string) => void;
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
  const storage = useMemo(() => map?.storage ?? [], [map]);
  const wires = useMemo(() => map?.wires ?? [], [map]);
  /** A card is as tall as its pin rows, when they show. */
  const heightOf = useCallback((node: { needs?: string[]; provides?: string[] }) => (dataOn ? cardHeight(pinRows({ needs: node.needs ?? [], provides: node.provides ?? [] })) : CARD_H), [dataOn]);
  // The map is laid out as a tree, with every link routed around the cards (mapLayout.ts).
  // Until it answers, a simple column layout stands in. Cards stay where the layout puts them, so routes stay right.
  const [layout, setLayout] = useState<MapLayout | null>(null);
  const all = useMemo<MapScreen[]>(() => [...screens.map(screen => ({ ...screen, height: heightOf(screen) })), ...unlisted.map(file => ({ ...file, links: [] }))], [screens, unlisted, heightOf]);
  const stores = useMemo<MapStorage[]>(() => storage.map(node => ({ name: node.name, height: heightOf(node), wiredTo: wiredTo(wires, node.name) })), [storage, wires, heightOf]);
  // Nodes a data wire can start from or end on: screens that aren't gone, and storage.
  const wireable = useMemo(() => new Set([...screens.filter(s => s.status !== 'gone').map(s => s.name), ...storage.map(s => s.name)]), [screens, storage]);
  // Screens a link can start from or go to: built and proposed ones, not gone ones or files not in the app.
  const linkable = useMemo(() => new Set(screens.filter(s => s.status !== 'gone').map(s => s.name)), [screens]);
  const shapeKey = [...all.map(s => `${s.name}:${s.links.join(',')}:${s.height ?? ''}`), ...stores.map(s => `${s.name}:${s.height}:${s.wiredTo.join(',')}`)].join('|');
  useEffect(() => {
    let alive = true;
    void layoutMap(all, stores).then(next => alive && setLayout(next));
    return () => {
      alive = false;
    };
    // Only a change to which screens exist or how they link changes the layout.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shapeKey]);
  const placed = useMemo(() => place(all), [all]);
  // The screen a link is being dragged from, so every other screen can show it is a target.
  const [linkingFrom, setLinkingFrom] = useState<string | null>(null);
  // A data wire being dragged from a provides pin: which item, and from which node.
  const [wiring, setWiring] = useState<{ from: string; item: string } | null>(null);
  // A link dropped on empty space: where, to ask for the new screen's name there.
  const [drop, setDrop] = useState<{ from: string; x: number; y: number } | null>(null);

  const [nodes, setNodes] = useState<ScreenNode[]>([]);
  useEffect(() => {
    setNodes([
      ...screens.map(
        (screen): ScreenNode => ({
          id: screen.name,
          type: 'screen',
          position: layout?.positions[screen.name] ?? placed[screen.name],
          width: CARD_W,
          height: heightOf(screen),
          data: {
            screen,
            pins: dataOn ? { data: map?.data ?? [], wired: wiredNeeds(map, screen.name) } : null,
            // Nothing recorded either way: it opens no screen, and no screen opens it.
            unlinked: screen.status !== 'gone' && !screen.links.length && !all.some(other => other.links.includes(screen.name)),
            target: linkingFrom && linkingFrom !== screen.name && linkable.has(screen.name) ? 'link' : wiring && wiring.from !== screen.name && wireable.has(screen.name) ? 'wire' : false,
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
      ...storage.map(
        (node): ScreenNode => ({
          id: node.name,
          type: 'storage',
          position: layout?.positions[node.name] ?? { x: 0, y: -CARD_H * 2 },
          width: CARD_W,
          height: heightOf(node),
          data: { storage: node, data: map?.data ?? [], wired: wiredNeeds(map, node.name), showPins: dataOn, target: !!wiring && wiring.from !== node.name },
          selected: node.name === selected,
        }),
      ),
    ]);
  }, [screens, unlisted, storage, map, all, onAddUnlisted, onBuild, onForget, placed, layout, selected, linkingFrom, linkable, wiring, wireable, dataOn, heightOf]);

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
          return {
            id,
            source: screen.name,
            target: to,
            sourceHandle: back ? 'back' : 'out',
            targetHandle: back ? 'return' : 'in',
            type: 'map',
            data: { points: layout.routes[id] ?? [] },
            markerEnd: back ? { type: MarkerType.ArrowClosed, width: 12, height: 12, color: '#8e8e93' } : { type: MarkerType.ArrowClosed, width: 18, height: 18 },
            className: `${back ? 'ws-bv-edge-back' : 'ws-bv-edge'}${unlistedEnd ? ' ws-bv-edge-unlisted' : ''}`,
            selectable: false,
          } satisfies LinkFlowEdge;
        }),
    );
  }, [all, linkable, layout]);
  // Data wires: curves between the pins themselves, drawn only while data shows.
  const dataEdges = useMemo<DataFlowEdge[]>(() => {
    if (!dataOn || !layout) return [];
    const kindOf = (item: string) => map?.data.find(d => d.name === item)?.kind ?? 'app';
    return wires.map(wire => ({
      id: `data:${wire.item}:${wire.from}->${wire.to}`,
      source: wire.from,
      target: wire.to,
      sourceHandle: `give:${wire.item}`,
      targetHandle: `need:${wire.item}`,
      type: 'data',
      data: { kind: kindOf(wire.item), item: wire.item },
      selectable: false,
    }));
  }, [dataOn, layout, wires, map]);
  const allEdges = useMemo<MapFlowEdge[]>(() => [...edges, ...dataEdges], [edges, dataEdges]);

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
    if (!c.source || !c.target || c.source === c.target) return;
    const item = itemOfHandle(c.sourceHandle);
    if (item) onWire(item, c.source, c.target);
    else onLink(c.source, c.target);
  }, [onLink, onWire]);
  // Only the ⊕ pin starts a link; the pins return links are drawn to are for show.
  // A screen not in the app yet can't be linked to: add it first. A data wire runs from a
  // provides pin to a needs pin for the same item, on another node.
  const isValidConnection = useCallback(
    (c: Connection | Edge) => {
      if (c.source === c.target) return false;
      const item = itemOfHandle(c.sourceHandle);
      if (item) return c.targetHandle === `need:${item}` && wireable.has(c.target);
      return c.sourceHandle === 'out' && c.targetHandle === 'in' && linkable.has(c.target);
    },
    [linkable, wireable],
  );

  // Dropping anywhere on a screen links to it, not only on its pin. Dropping on empty space
  // offers a new screen there, already linked.
  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: { isValid: boolean | null; fromNode?: { id: string } | null }) => {
      const from = state.fromNode?.id ?? linkingFrom;
      const wire = wiring;
      setLinkingFrom(null);
      setWiring(null);
      if (state.isValid || !from) return;
      const point = 'changedTouches' in event ? event.changedTouches[0] : event;
      const under = document.elementFromPoint(point.clientX, point.clientY);
      const card = under?.closest('.react-flow__node') as HTMLElement | null;
      // A wire dropped anywhere on a node gives it the need and wires it, as wire_data does.
      if (wire) {
        if (card?.dataset.id && card.dataset.id !== wire.from && wireable.has(card.dataset.id)) onWire(wire.item, wire.from, card.dataset.id);
        return;
      }
      if (card?.dataset.id) {
        if (card.dataset.id !== from && linkable.has(card.dataset.id)) onLink(from, card.dataset.id);
        return;
      }
      const box = canvas.current?.getBoundingClientRect();
      if (box && under?.closest('.react-flow__pane')) setDrop({ from, x: point.clientX - box.left, y: point.clientY - box.top });
    },
    [linkingFrom, wiring, onLink, onWire, linkable, wireable],
  );

  return (
    <div className={`ws-bv-canvas${linkingFrom || wiring ? ' ws-bv-linking' : ''}${dataOn ? ' ws-bv-data-on' : ''}`} ref={canvas}>
      <ReactFlow
        nodes={nodes}
        edges={allEdges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
        onNodesChange={onNodesChange}
        onConnect={onConnect}
        isValidConnection={isValidConnection}
        onConnectStart={(_, params) => {
          setDrop(null);
          const item = itemOfHandle(params.handleId);
          if (item && params.handleType === 'source' && params.nodeId) setWiring({ from: params.nodeId, item });
          else if (!item) setLinkingFrom(params.nodeId ?? null);
        }}
        onConnectEnd={onConnectEnd}
        connectionRadius={48}
        onInit={instance => (flow.current = instance)}
        // A file not in the app yet can't be selected or opened: its card's button adds it.
        onNodeClick={(_, node) => (screens.some(s => s.name === node.id) || storage.some(s => s.name === node.id)) && onSelect(node.id)}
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

function ScreenCard({ data }: NodeProps<Extract<ScreenNode, { type: 'screen' }>>) {
  const { screen, unlinked, target, onBuild, onForget, pins } = data;
  const status = screen.status;
  return (
    <div className={`ws-bv-node ws-bv-node-${status}${unlinked ? ' ws-bv-unlinked' : ''}${target ? ' ws-bv-drop' : ''}`}>
      <Handle type="target" position={Position.Left} id="in" className="ws-bv-pin ws-bv-pin-in" isConnectable={status !== 'gone'} />
      {/* Where return links leave and arrive: drawn to, never dragged from. */}
      <Handle type="source" position={Position.Left} id="back" className="ws-bv-pin-hidden ws-bv-pin-back" isConnectable={false} />
      <Handle type="target" position={Position.Right} id="return" className="ws-bv-pin-hidden ws-bv-pin-return" isConnectable={false} />
      <div className="ws-bv-node-kind">
        {status === 'proposed' ? <span className="ws-bv-chip ws-bv-chip-proposed">Proposed</span> : status === 'gone' ? <span className="ws-bv-chip ws-bv-chip-gone">Gone from the code</span> : 'Screen'}
      </div>
      <div className="ws-bv-node-body">
        <div className="ws-bv-node-title">{screen.title}</div>
        {status === 'built' ? <code className="ws-bv-node-file">{screen.file ?? 'file not found'}</code> : null}
      </div>
      {pins ? <PinRows needs={screen.needs ?? []} provides={screen.provides ?? []} data={pins.data} wired={pins.wired} connectable={status !== 'gone'} /> : null}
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
          target === 'wire' ? 'Drop to wire it here' : 'Drop to link here'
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
