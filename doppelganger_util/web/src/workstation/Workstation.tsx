import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import type { Graph } from '@doppelganger/extractor/schema';
import { entryNodes, featureNodes, fileRef, findEntryNode, nodeLabel, parseEntry } from './feature';
import { CONSTRAINTS, DEVICE_ACTIONS, FEATURE_COPY, TESTS, type TestCase } from './features.data';
import { createMockBackend } from './mockBackend';
import { collect, useTraceRunner, type NodeMark } from './useTraceRunner';
import type { CallApi } from './phone/TodoApp';
import { AppPane } from './AppPane';
import { FeatureBar } from './FeatureBar';
import { GraphCanvas } from './graph/GraphCanvas';
import { FIT_PAD, FIT_PAD_FOCUS, FlowDefs } from './graph/FlowDefs';
import { canvasEdges, canvasNodes } from './graph/model';
import { Inspector } from './Inspector';
import { Dock } from './dock/Dock';
import { TraceTab } from './dock/TraceTab';
import { TestsTab } from './dock/TestsTab';
import { ConstraintsTab } from './dock/ConstraintsTab';
import {
  constraintStatus,
  featureStatus,
  fillPath,
  type ConstraintStatus,
  type DockTab,
  type Feature,
  type InteractionMode,
  type TestResult,
  type TraceMeta,
} from './types';
import './workstation.css';

export interface WorkstationLayout {
  app: boolean;
  graph: boolean;
  dock: boolean;
}

interface WorkstationProps {
  graph: Graph;
  layout: WorkstationLayout;
  onCloseDock?: () => void;
}

export function Workstation(props: WorkstationProps) {
  return (
    <ReactFlowProvider>
      <WorkstationView {...props} />
    </ReactFlowProvider>
  );
}

const masked = (body?: Record<string, unknown>) =>
  body && 'password' in body ? { ...body, password: '•'.repeat(Math.max(4, Math.min(10, String(body.password ?? '').length))) } : body;

function WorkstationView({ graph, layout, onCloseDock }: WorkstationProps) {
  const rf = useReactFlow();
  const runner = useTraceRunner<TraceMeta>(graph, { fitPadding: FIT_PAD_FOCUS });
  const { run, reset, mark, fit } = runner;
  const trace = runner.state;

  const graphRef = useRef(graph);
  graphRef.current = graph;
  const backendRef = useRef<ReturnType<typeof createMockBackend> | null>(null);
  const backend = () => (backendRef.current ??= createMockBackend(() => graphRef.current));

  const [appKey, setAppKey] = useState(0);
  const [featureId, setFeatureId] = useState<string | null>(null);
  const [pathOnly, setPathOnly] = useState(false);
  const [mode, setMode] = useState<InteractionMode>('run');
  const [dockTab, setDockTab] = useState<DockTab>('trace');
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [busy, setBusyState] = useState(false);
  const busyRef = useRef(false);
  const [allConstraints, setConstraints] = useState(CONSTRAINTS);
  const [results, setResults] = useState<Record<string, TestResult>>({});
  const [failNodes, setFailNodes] = useState<Record<string, string>>({});
  const [toast, setToast] = useState({ text: '', id: 0, show: false });

  const setBusy = (b: boolean) => {
    busyRef.current = b;
    setBusyState(b);
  };

  const notify = useCallback((text: string) => setToast(t => ({ text, id: t.id + 1, show: true })), []);

  useEffect(() => {
    if (!toast.show) return;
    const t = setTimeout(() => setToast(s => ({ ...s, show: false })), 2400);
    return () => clearTimeout(t);
  }, [toast.id, toast.show]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelectedNode(null);
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const shownNodes = useMemo(() => canvasNodes(graph), [graph]);
  const shownEdges = useMemo(() => canvasEdges(graph, new Set(shownNodes.map(n => n.id))), [graph, shownNodes]);

  const features = useMemo<Feature[]>(
    () => [
      ...entryNodes(graph).map(id => ({
        id,
        node: id,
        name: FEATURE_COPY[id]?.name ?? graph.nodes[id].entry!,
        description: FEATURE_COPY[id]?.description ?? fileRef(graph.nodes[id]),
      })),
      ...DEVICE_ACTIONS.map(a => ({ ...a, node: null })),
    ],
    [graph],
  );
  const featureSets = useMemo(
    () => new Map(features.filter(f => f.node).map(f => [f.id, featureNodes(graph, f.node!)])),
    [graph, features],
  );
  const tests = useMemo(() => TESTS.filter(t => graph.nodes[t.node]?.entry), [graph]);
  const constraints = useMemo(() => allConstraints.filter(c => graph.nodes[c.node]), [allConstraints, graph]);

  // The graph is live: drop selections that no longer exist.
  useEffect(() => {
    if (featureId && !features.some(f => f.id === featureId)) setFeatureId(null);
    if (selectedNode && !graph.nodes[selectedNode]) setSelectedNode(null);
  }, [graph, features, featureId, selectedNode]);

  const addConstraint = useCallback(
    (node: string, text: string) => {
      setConstraints(cs => [...cs, { id: `c${Date.now()}`, node, text, by: 'you', test: null }]);
      notify(`Constraint pinned to ${nodeLabel(node, graphRef.current.nodes[node])}`);
    },
    [notify],
  );

  const badges = useMemo(() => {
    const out: Record<string, { count: number; status: ConstraintStatus }> = {};
    for (const c of constraints) {
      const st = constraintStatus(c, results);
      const cur = out[c.node];
      if (!cur) out[c.node] = { count: 1, status: st };
      else {
        cur.count++;
        if (st === 'fail' || (cur.status === 'pass' && st !== 'pass')) cur.status = st;
      }
    }
    return out;
  }, [constraints, results]);

  const feature = featureId ? features.find(f => f.id === featureId) : undefined;
  const featureSet = feature ? featureSets.get(feature.id) : undefined;

  const highlight = useMemo(() => {
    if (!featureSet) return null;
    const lit = new Set(trace.litEdges);
    for (const e of shownEdges) if (featureSet.has(e.source) && featureSet.has(e.target)) lit.add(e.id);
    return { nodes: new Set([...featureSet, ...trace.steps.map(s => s.node)]), edges: lit };
  }, [featureSet, shownEdges, trace.steps, trace.litEdges]);

  const fitAll = useCallback(() => rf.fitView({ duration: 500, padding: FIT_PAD }), [rf]);

  // Panes, the chat panel and the window all resize the canvas; refit once it settles.
  const graphPaneRef = useRef<HTMLElement>(null);
  const refit = useRef<() => void>(() => {});
  refit.current = () => (featureSet?.size ? fit([...featureSet]) : fitAll());
  useEffect(() => {
    const canvas = graphPaneRef.current?.querySelector('.ws-canvas');
    if (!canvas) return;
    let last = '';
    let t = 0;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const size = `${Math.round(width)}x${Math.round(height)}`;
      if (!width || !height || size === last) return;
      const first = !last;
      last = size;
      if (first) return;
      clearTimeout(t);
      t = window.setTimeout(() => refit.current(), 120);
    });
    ro.observe(canvas);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, []);

  const showDeviceOnly = useCallback(
    (fid: string) => {
      reset({ featureId: fid, status: 'done', meta: { deviceOnly: true } });
      setDockTab('trace');
    },
    [reset],
  );

  /** Light up a feature's nodes without running anything. */
  const focusFeature = useCallback(
    (fid: string, tab: DockTab) => {
      const f = features.find(x => x.id === fid);
      if (!f || busyRef.current) return;
      setSelectedNode(null);
      setFeatureId(fid);
      if (!f.node) return showDeviceOnly(fid);
      if (trace.featureId !== fid) reset();
      setDockTab(tab);
      fit([...(featureSets.get(fid) ?? [])]);
    },
    [features, featureSets, trace.featureId, reset, fit, showDeviceOnly],
  );

  const toggleChip = (fid: string) => {
    if (busyRef.current) return;
    if (fid === featureId) {
      setFeatureId(null);
      reset();
      fitAll();
      return;
    }
    focusFeature(fid, dockTab === 'trace' && trace.featureId !== fid ? 'tests' : dockTab);
  };

  const call: CallApi = useCallback(
    async (method, path, req, { animate = true } = {}) => {
      if (!animate) return (await collect(backend().request(method, path, req))).reply;
      if (busyRef.current) return null;
      setBusy(true);
      try {
        const entry = findEntryNode(graphRef.current, method, path);
        setSelectedNode(null);
        setFeatureId(entry?.id ?? null);
        setDockTab('trace');
        const res = await run({
          featureId: entry?.id ?? `${method} ${path}`,
          entry: entry?.id ?? null,
          source: backend().request(method, path, req),
          meta: { request: { method, path, body: masked(req.body) } },
        });
        return res?.reply ?? null;
      } finally {
        setBusy(false);
      }
    },
    [run],
  );

  /** Names a phone control's `data-ws-target` the way the feature bar does. */
  const targetFeature = (target: string): Feature | undefined => {
    if (target.startsWith('device:')) return features.find(f => f.id === target);
    const { method, path } = parseEntry(target);
    const entry = findEntryNode(graph, method, path);
    return entry ? features.find(f => f.node === entry.id) : undefined;
  };

  const onLogout = useCallback(() => {
    setSelectedNode(null);
    setFeatureId('device:logout');
    showDeviceOnly('device:logout');
  }, [showDeviceOnly]);

  const resetApp = () => {
    if (busyRef.current) return;
    backendRef.current = createMockBackend(() => graphRef.current);
    setAppKey(k => k + 1);
    setFeatureId(null);
    reset();
    fitAll();
    notify('App reset to the demo data');
  };

  const runTest = async (t: TestCase, { fast = false, quiet = false } = {}) => {
    const entry = graphRef.current.nodes[t.node]?.entry;
    if (!entry) return null;
    setResults(r => ({ ...r, [t.id]: { status: 'running' } }));
    setSelectedNode(null);
    setFeatureId(t.node);
    if (!quiet) setDockTab('trace');

    const sandbox = createMockBackend(() => graphRef.current);
    const { method, path } = parseEntry(entry);
    const url = fillPath(path, t.request.params);
    const res = await run({
      featureId: t.node,
      entry: t.node,
      source: sandbox.request(method, url, { token: t.request.auth ? sandbox.demoToken : null, body: t.request.body }),
      meta: { test: t, request: { method, path: url, body: masked(t.request.body) } },
      stepMs: fast ? 200 : 400,
      pauseMs: fast ? 50 : 120,
    });
    if (!res?.reply) {
      setResults(r => ({ ...r, [t.id]: { status: 'idle' } }));
      return null;
    }

    const pass = res.reply.code === t.expect;
    setResults(r => ({ ...r, [t.id]: { status: pass ? 'pass' : 'fail', got: res.reply!.code } }));
    if (pass) {
      mark(Object.fromEntries(res.steps.filter(id => id !== res.stopAt).map(id => [id, 'pass' as NodeMark])));
    } else {
      const failAt = (t.failAt && graphRef.current.nodes[t.failAt] ? t.failAt : null) ?? res.stopAt ?? res.steps.at(-1);
      if (failAt) {
        mark({ [failAt]: 'fail' });
        setFailNodes(f => ({ ...f, [t.id]: failAt }));
      }
    }
    return pass;
  };

  const runSingle = async (t: TestCase) => {
    if (busyRef.current) return;
    setBusy(true);
    await runTest(t);
    setBusy(false);
  };

  const runAll = async () => {
    if (busyRef.current) return;
    setBusy(true);
    const list = feature ? tests.filter(t => t.node === feature.node) : tests;
    let passed = 0;
    for (const t of list) if (await runTest(t, { fast: true, quiet: true })) passed++;
    setBusy(false);
    notify(`${passed} of ${list.length} tests passing`);
  };

  const scopeTests = feature ? tests.filter(t => t.node === feature.node) : tests;
  const failing = scopeTests.filter(t => results[t.id]?.status === 'fail').length;
  const passing = scopeTests.filter(t => results[t.id]?.status === 'pass').length;
  const scopeCons = featureSet ? constraints.filter(c => featureSet.has(c.node)) : feature ? [] : constraints;
  const broken = scopeCons.filter(c => constraintStatus(c, results) === 'fail').length;

  return (
    <div
      className={`ws-root${layout.app ? '' : ' ws-no-app'}${layout.graph ? '' : ' ws-no-graph'}${layout.dock ? '' : ' ws-no-dock'}`}
    >
      <FlowDefs />
      <AppPane
        mode={mode}
        onMode={setMode}
        busy={busy}
        appKey={appKey}
        call={call}
        targetName={target => targetFeature(target)?.name ?? `${target} (not in the code graph)`}
        onInspect={target => {
          const f = targetFeature(target);
          if (f) focusFeature(f.id, 'tests');
          else notify(`${target} isn't in the code graph`);
        }}
        onLogout={onLogout}
        onReset={resetApp}
      />

      <section className="ws-graph-pane" ref={graphPaneRef}>
        <GraphCanvas
          nodes={shownNodes}
          edges={shownEdges}
          highlight={highlight}
          pathOnly={pathOnly}
          marks={trace.marks}
          current={trace.current}
          pulse={trace.pulse}
          selectedNode={selectedNode}
          badges={badges}
          onNodeClick={setSelectedNode}
          onPaneClick={() => setSelectedNode(null)}
          trailRef={runner.trailRef}
          dotRef={runner.dotRef}
          toolbar={
            <FeatureBar
              features={features}
              selected={featureId}
              status={f => featureStatus(f, tests, results)}
              pathOnly={pathOnly}
              onSelect={toggleChip}
              onPathOnly={on => {
                setPathOnly(on);
                if (featureSet?.size) fit([...featureSet]);
              }}
            />
          }
        >
          {selectedNode && (
            <Inspector
              key={selectedNode}
              graph={graph}
              nodeId={selectedNode}
              features={features}
              featureSets={featureSets}
              constraints={constraints}
              tests={tests}
              results={results}
              onClose={() => setSelectedNode(null)}
              onOpenNode={setSelectedNode}
              onOpenFeature={fid => focusFeature(fid, 'tests')}
              onAddConstraint={addConstraint}
            />
          )}
        </GraphCanvas>

        <Dock
          tab={dockTab}
          onTab={setDockTab}
          feature={feature}
          testCount={
            scopeTests.length ? { label: failing ? `${failing} failing` : `${passing}/${scopeTests.length}`, bad: failing > 0 } : null
          }
          consCount={scopeCons.length ? { label: broken ? `${broken} broken` : String(scopeCons.length), bad: broken > 0 } : null}
          isTestTrace={!!trace.meta?.test}
          busy={busy}
          onRunAll={runAll}
          onClose={onCloseDock}
        >
          {dockTab === 'trace' && <TraceTab graph={graph} trace={trace} onOpenNode={setSelectedNode} />}
          {dockTab === 'tests' && (
            <TestsTab
              graph={graph}
              features={features}
              tests={tests}
              results={results}
              failNodes={failNodes}
              feature={feature}
              busy={busy}
              onRun={runSingle}
              onOpenNode={setSelectedNode}
            />
          )}
          {dockTab === 'constraints' && (
            <ConstraintsTab
              graph={graph}
              features={features}
              featureSets={featureSets}
              constraints={constraints}
              tests={tests}
              results={results}
              feature={feature}
              onAdd={addConstraint}
              onOpenNode={setSelectedNode}
            />
          )}
        </Dock>
      </section>

      <div className={`ws-toast${toast.show ? ' ws-show' : ''}`} role="status">
        {toast.text}
      </div>
    </div>
  );
}
