import {
  Background,
  Controls,
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  applyEdgeChanges,
  applyNodeChanges,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps,
} from '@xyflow/react';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { FeatureView, LogicDraft, LogicNode, LogicNodeKind, StateChange } from '@doppelganger/extractor/schema';
import { appsApi, type AppInfo, type BuildResult, type Screen, type ScreenMap } from '../apps';
import { Icon } from '../workstation/icons';

// A screen's logic graph (level 2). Place nodes, wire them with execution wires (the
// thick pins along the top, as in Unreal Blueprints), then Build: Doppelgänger writes
// the known nodes into the screen's code from templates, and the agent writes each
// scaffold step. The panel under the graph then reads the screen back from its code.

interface KindInfo {
  name: string;
  hint: string;
  execIn: boolean;
  execOut: boolean;
}

const KINDS: Record<LogicNodeKind, KindInfo> = {
  button: { name: 'Button', hint: 'An element that starts a flow', execIn: false, execOut: true },
  setState: { name: 'Set state', hint: 'Change a value the screen keeps', execIn: true, execOut: true },
  show: { name: 'Show state', hint: 'An element that shows a value', execIn: false, execOut: false },
  navigate: { name: 'Go to screen', hint: 'Open another screen', execIn: true, execOut: false },
  scaffold: { name: 'Scaffold', hint: 'A step described in words; the agent writes it', execIn: true, execOut: true },
};

const ORDER: LogicNodeKind[] = ['button', 'setState', 'show', 'navigate', 'scaffold'];
const CHANGES: StateChange[] = ['add 1', 'subtract 1', 'toggle', 'set to'];

type LogicFlowNode = Node<{ logic: LogicNode }, 'logic'>;

/** What every node needs besides its own data: how to change itself, and the app's screens. */
const EditorContext = createContext<{ patch: (id: string, patch: Partial<LogicNode>) => void; screens: Screen[] }>({
  patch: () => {},
  screens: [],
});

const nodeTypes = { logic: LogicNodeView };

interface Props {
  app: AppInfo;
  screen: Screen;
  screens: Screen[];
  onBack: () => void;
  onBuilt: (map: ScreenMap) => void;
  /** The text of a button already on the screen to start from. It is placed and selected. */
  seed?: string;
}

export function LogicEditor({ app, screen, screens, onBack, onBuilt, seed }: Props) {
  const [nodes, setNodes] = useState<LogicFlowNode[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [saved, setSaved] = useState<'saved' | 'saving' | 'unsaved'>('saved');
  const [building, setBuilding] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [result, setResult] = useState<BuildResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    appsApi.draft(app.slug, screen.name).then(
      draft => {
        const nodes = draft.nodes.map(toFlowNode);
        // Starting from a button on the screen: place it, unless the draft already has it.
        if (seed && !draft.nodes.some(n => n.kind === 'button' && n.text === seed)) {
          seeded.current = true;
          nodes.push({ ...toFlowNode({ id: `button-${Date.now().toString(36)}`, kind: 'button', position: { x: 60, y: 60 + draft.nodes.length * 40 }, text: seed, existing: true }), selected: true });
        }
        setNodes(nodes);
        setEdges(draft.wires.map(wire => toFlowEdge(wire.from, wire.to)));
        setLoaded(true);
      },
      (e: Error) => setError(e.message),
    );
  }, [app.slug, screen.name, seed]);

  const draft = useMemo<LogicDraft>(
    () => ({
      nodes: nodes.map(node => ({ ...node.data.logic, position: { x: Math.round(node.position.x), y: Math.round(node.position.y) } })),
      wires: edges.map(edge => ({ from: edge.source, to: edge.target })),
    }),
    [nodes, edges],
  );

  // Save a moment after the last change, so a drag is one save.
  const text = JSON.stringify(draft);
  const lastSaved = useRef<string | null>(null);
  // A button placed from the Workstation is a change of its own, so it is saved straight away.
  const seeded = useRef(false);
  useEffect(() => {
    if (!loaded) return;
    if (lastSaved.current === null) {
      lastSaved.current = seeded.current ? '' : text;
      if (!seeded.current) return;
    }
    if (text === lastSaved.current) return;
    setSaved('unsaved');
    const timer = setTimeout(() => {
      setSaved('saving');
      appsApi.saveDraft(app.slug, screen.name, draft).then(
        () => {
          lastSaved.current = text;
          setSaved('saved');
        },
        (e: Error) => setError(e.message),
      );
    }, 500);
    return () => clearTimeout(timer);
  }, [text, loaded, app.slug, screen.name, draft]);

  useEffect(() => {
    if (building === null) return;
    const timer = setInterval(() => setElapsed(Math.round((Date.now() - building) / 1000)), 500);
    return () => clearInterval(timer);
  }, [building]);

  const patch = useCallback((id: string, change: Partial<LogicNode>) => {
    setNodes(ns => ns.map(n => (n.id === id ? { ...n, data: { logic: { ...n.data.logic, ...change } } } : n)));
  }, []);
  const context = useMemo(() => ({ patch, screens }), [patch, screens]);

  const add = (kind: LogicNodeKind) => {
    const logic = newNode(kind, nodes.length, screens.find(s => s.name !== screen.name)?.name);
    setNodes(ns => [...ns, toFlowNode(logic)]);
  };

  const onNodesChange = useCallback((changes: NodeChange<LogicFlowNode>[]) => {
    setNodes(ns => applyNodeChanges(changes, ns));
    const removed = new Set(changes.filter(c => c.type === 'remove').map(c => c.id));
    if (removed.size) setEdges(es => es.filter(e => !removed.has(e.source) && !removed.has(e.target)));
  }, []);
  const onEdgesChange = useCallback((changes: EdgeChange[]) => setEdges(es => applyEdgeChanges(changes, es)), []);
  const onConnect = useCallback((c: Connection) => {
    if (!c.source || !c.target || c.source === c.target) return;
    setEdges(es => (es.some(e => e.source === c.source && e.target === c.target) ? es : [...es, toFlowEdge(c.source!, c.target!)]));
  }, []);

  const build = () => {
    setBuilding(Date.now());
    setElapsed(0);
    setError(null);
    setResult(null);
    // Save first, so Build always builds what is on screen.
    appsApi
      .saveDraft(app.slug, screen.name, draft)
      .then(() => {
        lastSaved.current = text;
        setSaved('saved');
        return appsApi.build(app.slug, screen.name);
      })
      .then(
        next => {
          setResult(next);
          onBuilt(next.screens);
        },
        (e: Error) => setError(e.message),
      )
      .finally(() => setBuilding(null));
  };

  const scaffolds = nodes.filter(n => n.data.logic.kind === 'scaffold').length;

  return (
    <EditorContext.Provider value={context}>
      <div className="ws-lg">
        <div className="ws-bv-toolbar">
          <button type="button" className="ws-btn" onClick={onBack}>
            ← Screens
          </button>
          <span className="ws-lg-where">
            <span className="ws-eyebrow">Logic</span> <strong>{screen.title}</strong> <code>{screen.file}</code>
          </span>
          <span className="ws-lg-palette" role="group" aria-label="Add a node">
            {ORDER.map(kind => (
              <button key={kind} type="button" className={`ws-lg-add ws-lg-k-${kind}`} onClick={() => add(kind)} title={KINDS[kind].hint}>
                <Icon.plus /> {KINDS[kind].name}
              </button>
            ))}
          </span>
          <span className="ws-bv-hint">{saved === 'saved' ? 'Draft saved' : saved === 'saving' ? 'Saving…' : 'Unsaved'}</span>
          <button type="button" className="ws-btn ws-primary" onClick={build} disabled={building !== null || nodes.length === 0}>
            {building !== null ? `Building… ${elapsed}s` : scaffolds ? 'Build (agent writes scaffolds)' : 'Build'}
          </button>
        </div>

        <div className="ws-bv-canvas ws-lg-canvas">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            isValidConnection={c => c.source !== c.target}
            colorMode="system"
            fitView
            fitViewOptions={{ padding: 0.3, maxZoom: 1 }}
            proOptions={{ hideAttribution: true }}
          >
            <Background gap={20} />
            <Controls showInteractive={false} />
          </ReactFlow>
          {loaded && nodes.length === 0 ? (
            <div className="ws-lg-empty">
              Add a <strong>Button</strong>, then drag from its pin on the right to a <strong>Set state</strong>, a <strong>Scaffold</strong> or a{' '}
              <strong>Go to screen</strong>. Select a node or wire and press Backspace to remove it.
            </div>
          ) : null}
        </div>

        {error ? (
          <div className="ws-bv-error" role="alert">
            {error}
            <button type="button" aria-label="Dismiss" onClick={() => setError(null)}>
              <Icon.x />
            </button>
          </div>
        ) : null}
        {result ? <BuildReport result={result} app={app} screen={screen} /> : null}
      </div>
    </EditorContext.Provider>
  );
}

function LogicNodeView({ id, data, selected }: NodeProps<LogicFlowNode>) {
  const { patch, screens } = useContext(EditorContext);
  const node = data.logic;
  const kind = KINDS[node.kind];
  const set = (change: Partial<LogicNode>) => patch(id, change);
  return (
    <div className={`ws-lg-node ws-lg-k-${node.kind}${selected ? ' ws-sel' : ''}`}>
      <div className="ws-lg-head">
        {kind.execIn ? <Handle type="target" position={Position.Left} id="in" className="ws-lg-exec ws-lg-exec-in" /> : null}
        <span>{node.kind === 'button' && node.existing ? 'Button on the screen' : kind.name}</span>
        {node.kind === 'scaffold' ? <em>agent writes this</em> : null}
        {kind.execOut ? <Handle type="source" position={Position.Right} id="out" className="ws-lg-exec ws-lg-exec-out" /> : null}
      </div>
      <div className="ws-lg-body nodrag">
        {node.kind === 'button' && node.existing ? (
          <p className="ws-lg-existing">
            “{node.text}” <span>already on the screen. Build wires it.</span>
          </p>
        ) : node.kind === 'button' ? (
          <input value={node.text ?? ''} onChange={e => set({ text: e.target.value })} aria-label="Button text" />
        ) : null}
        {node.kind === 'setState' ? (
          <>
            <input value={node.state ?? ''} onChange={e => set({ state: e.target.value })} aria-label="State name" placeholder="state name" />
            <select value={node.change ?? 'add 1'} onChange={e => set({ change: e.target.value as StateChange })} aria-label="Change">
              {CHANGES.map(change => (
                <option key={change}>{change}</option>
              ))}
            </select>
            {node.change === 'set to' ? <input value={node.value ?? ''} onChange={e => set({ value: e.target.value })} aria-label="New value" placeholder="text" /> : null}
          </>
        ) : null}
        {node.kind === 'show' ? <input value={node.state ?? ''} onChange={e => set({ state: e.target.value })} aria-label="State to show" placeholder="state name" /> : null}
        {node.kind === 'navigate' ? (
          <select value={node.screen ?? ''} onChange={e => set({ screen: e.target.value })} aria-label="Screen">
            <option value="" disabled>
              Choose a screen
            </option>
            {screens.map(s => (
              <option key={s.name} value={s.name}>
                {s.title}
              </option>
            ))}
          </select>
        ) : null}
        {node.kind === 'scaffold' ? (
          <textarea value={node.text ?? ''} onChange={e => set({ text: e.target.value })} rows={2} aria-label="What this step does" placeholder="What should this step do?" />
        ) : null}
      </div>
    </div>
  );
}

/** What Build did, and the screen read back from its code: each button's client path (0028). */
function BuildReport({ result, app, screen }: { result: BuildResult; app: AppInfo; screen: Screen }) {
  const [features, setFeatures] = useState<FeatureView[] | null>(null);
  useEffect(() => {
    // The server re-reads the app about a second after the file changes.
    const timer = setTimeout(() => {
      fetch('/api/features', { cache: 'no-store' })
        .then(res => res.json() as Promise<FeatureView[]>)
        .then(setFeatures, () => setFeatures([]));
    }, 1500);
    return () => clearTimeout(timer);
  }, [result]);

  const mine = (features ?? []).filter(f => f.triggers.some(t => t.file === screen.file));
  return (
    <div className="ws-lg-report">
      <div>
        <p>
          <Icon.check /> Wrote the logic into <code>{app.root}/{screen.file}</code>.
          {result.agent ? ` The agent wrote ${result.scaffolds.map(s => `${s.name}()`).join(', ')}: ${result.agent.run.summary}` : ''}
        </p>
        {result.agentError ? <p className="ws-bv-hint">{result.agentError}</p> : null}
        {result.problems.length ? (
          <ul className="ws-bv-agent-problems">
            {result.problems.map(p => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        ) : (
          <p className="ws-bv-hint">It typechecks.</p>
        )}
      </div>
      <div>
        <div className="ws-eyebrow">Read back from the code</div>
        {features === null ? (
          <p className="ws-bv-hint">Reading…</p>
        ) : (
          <ul className="ws-lg-readback">
            {mine.map(f => (
              <li key={f.key}>{pathText(f)}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** "Add one → onAddOnePress → sets count → saveTheCount → opens Done". */
function pathText(feature: FeatureView): string {
  const { nodes, edges } = feature.client;
  const start = Object.keys(nodes).find(id => nodes[id].kind === 'event');
  if (!start) return feature.key;
  const verb: Record<string, string> = { sets: 'sets ', runs: 'runs ', navigates: 'opens ', requests: 'requests ', calls: '' };
  const parts = [nodes[start].label];
  const seen = new Set([start]);
  const queue = [start];
  while (queue.length) {
    const id = queue.shift()!;
    for (const edge of edges.filter(e => e.from === id && !seen.has(e.to))) {
      seen.add(edge.to);
      queue.push(edge.to);
      parts.push(`${verb[edge.kind]}${nodes[edge.to].label}`);
    }
  }
  return parts.join(' → ');
}

function newNode(kind: LogicNodeKind, count: number, otherScreen?: string): LogicNode {
  const position = { x: 60 + (count % 4) * 260, y: 60 + Math.floor(count / 4) * 170 };
  const id = `${kind}-${Date.now().toString(36)}-${count}`;
  if (kind === 'button') return { id, kind, position, text: 'Button' };
  if (kind === 'setState') return { id, kind, position, state: 'count', change: 'add 1' };
  if (kind === 'show') return { id, kind, position, state: 'count' };
  if (kind === 'navigate') return { id, kind, position, screen: otherScreen ?? '' };
  return { id, kind, position, text: '' };
}

function toFlowNode(logic: LogicNode): LogicFlowNode {
  return { id: logic.id, type: 'logic', position: logic.position, data: { logic } };
}

function toFlowEdge(source: string, target: string): Edge {
  return {
    id: `${source}->${target}`,
    source,
    target,
    sourceHandle: 'out',
    targetHandle: 'in',
    className: 'ws-lg-wire',
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
  };
}
