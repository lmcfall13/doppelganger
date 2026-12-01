import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { featureNodes, featureSubgraph } from '@doppelganger/extractor/queries';
import type { EdgeRef, FeatureKey, Graph, Interaction, Proposal, TestId, TestInfo, TestList, TestResult, TestStep } from '@doppelganger/extractor/schema';
import { onEvent } from '../events';
import { useExplanations, useFeatures } from '../useFeatures';
import { api, seg } from './api';
import { publish, subscribe } from './bus';
import { FeatureExplained } from './FeatureExplained';
import type { CodeExplain } from './graph/nodes';
import { withProposals, type ProposalInput } from './graph/proposal';
import { zoomHighlight, zoomView, type Zoom } from './graph/zoom';
import { ProposalBar } from './ProposalBar';
import { GlossaryTab } from './dock/GlossaryTab';
import { AppPane } from './AppPane';
import { GraphCanvas } from './graph/GraphCanvas';
import { ReplayDot } from './graph/ReplayDot';
import { replayOrder, replayPlan, type ReplayPlan } from './replay';
import { nodeLabel } from './labels';
import { FIT_PAD, FIT_PAD_FOCUS, FlowDefs } from './graph/FlowDefs';
import { canvasEdges, canvasNodes, tableFunctions, tableLayer, visibleGraph } from './graph/model';
import { useTableUse } from './useTableUse';
import { Inspector } from './Inspector';
import { clamp, Splitter, useStoredSize } from './Splitter';
import { DatabaseTab } from './dock/DatabaseTab';
import { Dock } from './dock/Dock';
import { TestsTab } from './dock/TestsTab';
import { stepActual, type DockTab, type TestState } from './types';
import './workstation.css';

export interface WorkstationLayout {
  app: boolean;
  graph: boolean;
  dock: boolean;
}

interface WorkstationProps {
  graph: Graph;
  layout: WorkstationLayout;
}

const ZOOMS: { id: Zoom; label: string; hint: string }[] = [
  { id: 'story', label: 'Story', hint: 'One box per stage, for anyone' },
  { id: 'parts', label: 'Parts', hint: 'One box per part, inside its stage' },
  { id: 'code', label: 'Code', hint: 'Each function, with ★ on the key ones' },
];

export function Workstation(props: WorkstationProps) {
  return (
    <ReactFlowProvider>
      <WorkstationView {...props} />
    </ReactFlowProvider>
  );
}

function WorkstationView({ graph, layout }: WorkstationProps) {
  const rf = useReactFlow();
  const features = useFeatures();
  const explanations = useExplanations();

  const [featureKey, setFeatureKey] = useState<FeatureKey | null>(null);
  // Or the part of the graph the agent chose to show, when no feature covers its work (set_scope).
  const [scopeId, setScopeId] = useState<string | null>(null);
  // Only the open feature's path, until Show all is switched on.
  const [showAll, setShowAll] = useState(false);
  const [dockTab, setDockTab] = useState<DockTab>('tests');
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  // A table clicked in the graph: every function in the server that uses it is shown and lit.
  const [tableFocus, setTableFocus] = useState<string | null>(null);
  // Story, Parts or Code. Story and Parts need the feature to be explained.
  const [zoom, setZoom] = useState<Zoom>('code');
  // Nodes and edges lit up over the feature: a selection until clicked again, or a
  // citation from the agent, which fades after a moment.
  const [spot, setSpot] = useState<{ nodes: string[]; edges: EdgeRef[]; key: number; selection?: string; transient?: boolean } | null>(null);
  // show_feature from the agent: outline the feature's buttons in the app, then tell the server how many.
  const [outline, setOutline] = useState<{ request: number; triggers: Interaction[]; reply: string } | null>(null);
  const [testList, setTestList] = useState<TestList | null>(null);
  // Results last only as long as this page: they are never stored.
  const [results, setResults] = useState<Record<TestId, TestResult | undefined>>({});
  const [running, setRunning] = useState<TestId[]>([]);
  const [toast, setToast] = useState({ text: '', id: 0, show: false });
  // Replaying one step of a test over the graph, and how far the data has got.
  const [replay, setReplay] = useState<{ test: TestInfo; index: number; step: TestStep; actual: { status: number; body: unknown }; plan: ReplayPlan; run: number } | null>(null);
  const [reached, setReached] = useState<{ nodes: Set<string>; edges: Set<string>; done: boolean }>({ nodes: new Set(), edges: new Set(), done: false });

  const notify = useCallback((text: string) => setToast((t) => ({ text, id: t.id + 1, show: true })), []);

  useEffect(() => {
    if (!toast.show) return;
    const timer = setTimeout(() => setToast((t) => ({ ...t, show: false })), 2400);
    return () => clearTimeout(timer);
  }, [toast.id, toast.show]);

  /** Saves the open feature's description. The new text comes back over the live connection. */
  const saveDescription = useCallback(
    async (text: string): Promise<boolean> => {
      if (!featureKey) return false;
      try {
        const res = await fetch(`/api/features/${encodeURIComponent(featureKey)}`, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ description: text }),
        });
        if (!res.ok) {
          const body = (await res.json().catch(() => ({}))) as { error?: string };
          notify(body.error ?? 'The description could not be saved');
          return false;
        }
        notify('Description saved');
        return true;
      } catch {
        notify('The graph server did not answer');
        return false;
      }
    },
    [featureKey, notify],
  );

  const closeFeature = useCallback(() => {
    setFeatureKey(null);
    setScopeId(null);
    setSelectedNode(null);
    setShowAll(false);
    setSpot(null);
    setOutline(null);
    setTableFocus(null);
  }, []);

  // Escape closes the node details first, then a replay, then the feature.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (selectedNode) setSelectedNode(null);
      else if (tableFocus) setTableFocus(null);
      else if (spot) setSpot(null);
      else if (replay) setReplay(null);
      else if (featureKey || scopeId) closeFeature();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [selectedNode, tableFocus, spot, replay, featureKey, scopeId, closeFeature]);

  // The numbered tests come on the live `tests` stream, sent again whenever a test file changes.
  useEffect(() => onEvent('tests', (data) => setTestList(JSON.parse(data) as TestList)), []);

  const allNodes = useMemo(() => canvasNodes(graph), [graph]);
  const allEdges = useMemo(() => canvasEdges(graph, new Set(allNodes.map((node) => node.id))), [graph, allNodes]);
  const tableUse = useTableUse(graph);

  const subgraphs = useMemo(
    () => new Map(features.map((feature) => [feature.key, featureSubgraph(graph, feature.routes)])),
    [graph, features],
  );

  const feature = features.find((item) => item.key === featureKey);
  const featureSet = feature ? subgraphs.get(feature.key) : undefined;
  const explanation = featureKey ? explanations.features[featureKey] : undefined;
  const scope = scopeId && !feature ? explanations.scopes[scopeId] : undefined;
  const scopeSet = useMemo(() => (scope ? new Set(scope.nodes) : undefined), [scope]);
  // What the graph shows: the open feature's subgraph, worked out from the code, or the agent's scope.
  const openSet = featureSet ?? scopeSet;
  const liveProposals = useMemo(
    () => ((scope ? scope.proposals : explanation?.proposals) ?? []).filter((p) => p.status === 'open' || p.status === 'approved'),
    [explanation, scope],
  );
  const explained = !!explanation?.annotations.some((a) => a.status !== 'stale');

  // The graph and features are live: drop selections that no longer exist.
  useEffect(() => {
    if (featureKey && features.length > 0 && !features.some((item) => item.key === featureKey)) setFeatureKey(null);
    if (selectedNode && !graph.nodes[selectedNode]) setSelectedNode(null);
  }, [graph, features, featureKey, selectedNode]);

  // A replay shows its route's code, with only what ran lit up as the data reaches it.
  const replaySet = useMemo(() => {
    if (!replay) return undefined;
    const set = new Set(replay.plan.entry ? featureNodes(graph, replay.plan.entry) : []);
    for (const id of replay.plan.ran) set.add(id);
    return set;
  }, [replay, graph]);

  // The functions that use the clicked table, wherever they are in the server.
  const focusSet = useMemo(
    () => (tableFocus && openSet && !replay ? new Set(tableFunctions(tableFocus, tableUse).filter((id) => graph.nodes[id]?.phase === 'request')) : undefined),
    [tableFocus, openSet, replay, tableUse, graph],
  );
  // A different feature, or a table that is no longer used, ends it.
  useEffect(() => setTableFocus(null), [featureKey, scopeId]);
  useEffect(() => {
    if (focusSet && focusSet.size === 0) setTableFocus(null);
  }, [focusSet]);

  const visible = useMemo(() => {
    if (replaySet) return visibleGraph(allNodes, allEdges, replaySet, false);
    // With a table clicked, the graph is that table's functions, wherever they are in the server.
    if (focusSet) return visibleGraph(allNodes, allEdges, focusSet, false);
    return visibleGraph(allNodes, allEdges, openSet, showAll);
  }, [allNodes, allEdges, replaySet, openSet, focusSet, showAll]);

  // Live proposals are drawn over the open feature: ghosts, new edges, and marked removals.
  const shown = useMemo(
    () => ((feature || scope) && !replay && !focusSet ? withProposals(visible.nodes, visible.edges, liveProposals) : { ...visible, nodeMarks: new Map(), edgeMarks: new Map() }),
    [feature, scope, replay, focusSet, visible, liveProposals],
  );

  const currentZoom: Zoom = feature && !replay && !showAll && !focusSet && explained ? zoom : 'code';
  // The tables the drawn functions use. Story and Parts draw boxes, so tables are left to the Code zoom.
  const tables = useMemo(() => {
    if (currentZoom !== 'code') return undefined;
    const layer = tableLayer(shown.nodes.map((node) => node.id), tableUse);
    // With a table clicked, only that table is drawn.
    if (!focusSet || !tableFocus) return layer;
    return { tables: layer.tables.filter((table) => table.id === tableFocus), edges: layer.edges.filter((edge) => edge.target === tableFocus) };
  }, [currentZoom, shown, tableUse, focusSet, tableFocus]);
  const focusTable = tableFocus && focusSet ? tables?.tables.find((table) => table.id === tableFocus) : undefined;
  const zoomed = useMemo(
    () => (currentZoom === 'code' ? null : zoomView(shown.nodes, shown.edges, explanation, explanations.glossary, currentZoom)),
    [currentZoom, shown, explanation, explanations.glossary],
  );

  // How each function is explained in the open feature, for its node at the Code zoom.
  const explain = useMemo(() => {
    const out = new Map<string, CodeExplain>();
    if (!explanation) return out;
    const name = (id: string) => explanations.glossary.find((term) => term.id === id)?.name ?? id;
    for (const a of explanation.annotations) {
      if (a.status === 'stale') continue;
      out.set(a.node, { line: `${explanation.stageTitles[a.stage] || name(a.stage)} › ${explanation.partTitles[a.part] || name(a.part)}`, key: a.key, status: a.status });
    }
    return out;
  }, [explanation, explanations.glossary]);

  const fullHighlight = useMemo(() => {
    if (replay) return { nodes: reached.nodes, edges: reached.edges };
    if (!openSet) return null;
    if (focusSet) return { nodes: focusSet, edges: new Set<string>() };
    if (spot) {
      const byEnds = new Map(shown.edges.map((edge) => [`${edge.source}>${edge.target}`, edge.id]));
      const edges = new Set(spot.edges.map((edge) => byEnds.get(`${edge.from}>${edge.to}`)).filter((id): id is string => !!id));
      return { nodes: new Set(spot.nodes), edges };
    }
    const nodes = new Set([...openSet, ...shown.nodeMarks.keys()]);
    const edges = new Set(shown.edges.filter((edge) => nodes.has(edge.source) && nodes.has(edge.target)).map((edge) => edge.id));
    return { nodes, edges };
  }, [replay, reached, openSet, focusSet, spot, shown]);
  // At the Story and Parts zooms, what is lit is boxes and the edges between them.
  const highlight = useMemo(() => (zoomed && fullHighlight ? zoomHighlight(zoomed, shown.edges, fullHighlight) : fullHighlight), [zoomed, fullHighlight, shown]);

  const message = replay
    ? replay.plan.visits.length === 0
      ? 'No handler ran for this request, so there is nothing to replay.'
      : null
    : scope
      ? shown.nodes.length === 0
        ? 'Starting from scratch: what the agent proposes will show here.'
        : null
      : !feature
        ? 'Inspect something in the app to see the code it runs.'
        : shown.nodes.length === 0
          ? "This feature doesn't reach the server."
          : null;

  const startReplay = useCallback(
    (test: TestInfo, index: number) => {
      const step = test.spec?.kind === 'integration' ? test.spec.steps[index] : undefined;
      const actual = stepActual(results[test.id], index);
      if (!step || !actual?.ran) return;
      setSelectedNode(null);
      setReached({ nodes: new Set(), edges: new Set(), done: false });
      setReplay((current) => ({ test, index, step, actual, plan: replayPlan(graph, step.request, actual.ran!), run: (current?.run ?? 0) + 1 }));
    },
    [results, graph],
  );

  const arrive = useCallback((node: string, edge: string | null) => {
    setReached((current) => ({
      nodes: new Set(current.nodes).add(node),
      edges: edge ? new Set(current.edges).add(edge) : current.edges,
      done: false,
    }));
  }, []);

  const fitAll = useCallback(() => void rf.fitView({ duration: 500, padding: FIT_PAD }), [rf]);
  const fit = useCallback(
    (ids: string[]) => {
      if (ids.length === 0) return fitAll();
      void rf.fitView({ nodes: ids.map((id) => ({ id })), duration: 560, padding: FIT_PAD_FOCUS, maxZoom: 1.08 });
    },
    [rf, fitAll],
  );

  // Panes, the agent panel and the window all resize the canvas; refit once it settles.
  const graphPaneRef = useRef<HTMLElement>(null);
  // The bottom panel's height. The graph takes the rest.
  const [dockHeight, setDockHeight] = useStoredSize('dg.workstation.testsHeight', 272);
  const refit = useRef<() => void>(() => {});
  refit.current = () => fit(highlight ? [...highlight.nodes] : []);
  useEffect(() => {
    const canvas = graphPaneRef.current?.querySelector('.ws-canvas');
    if (!canvas) return;
    let last = '';
    let timer = 0;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      const size = `${Math.round(width)}x${Math.round(height)}`;
      if (!width || !height || size === last) return;
      const first = !last;
      last = size;
      if (first) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => refit.current(), 120);
    });
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      clearTimeout(timer);
    };
  }, []);

  /** Opens a feature, as picking an action in the app or a feature in the Inspector does. */
  const openFeature = useCallback(
    (key: FeatureKey) => {
      setSelectedNode(null);
      setShowAll(false);
      setSpot(null);
      setScopeId(null);
      setFeatureKey(key);
    },
    [],
  );

  /** Opens a scope the agent set, in place of a feature. */
  const openScope = useCallback((id: string) => {
    setSelectedNode(null);
    setShowAll(false);
    setSpot(null);
    setFeatureKey(null);
    setReplay(null);
    setScopeId(id);
  }, []);

  // A citation in the agent's message: open its feature and light up what it points at.
  useEffect(
    () =>
      subscribe('cite', ({ feature: key, scope: target, nodes, edges }) => {
        if (target !== undefined) {
          if (!explanations.scopes[target]) return;
          if (target !== scopeId) openScope(target);
        } else {
          if (!features.some((item) => item.key === key)) return;
          if (key !== featureKey) openFeature(key);
        }
        setReplay(null);
        setSpot({ nodes, edges, key: Date.now(), transient: true });
      }),
    [features, featureKey, openFeature, explanations.scopes, scopeId, openScope],
  );

  // The server's commands, such as show_feature, arrive over the live connection.
  useEffect(
    () =>
      onEvent('command', (data) => {
        const command = JSON.parse(data) as { id: string; type: string; key?: string; scope?: string };
        if (command.type === 'show-feature' && command.key) publish('show-feature', { id: command.id, key: command.key });
        if (command.type === 'show-scope' && command.scope) publish('show-scope', { id: command.id, scope: command.scope });
      }),
    [],
  );

  useEffect(
    () =>
      subscribe('show-feature', ({ id, key }) => {
        const target = features.find((item) => item.key === key);
        if (!target) {
          void api('POST', `/api/page/replies/${seg(id)}`, { onScreen: 0 });
          return;
        }
        if (key !== featureKey) openFeature(key);
        setReplay(null);
        setOutline({ request: Date.now(), triggers: target.triggers, reply: id });
      }),
    [features, featureKey, openFeature],
  );

  useEffect(
    () =>
      subscribe('show-scope', ({ id, scope: target }) => {
        openScope(target);
        void api('POST', `/api/page/replies/${seg(id)}`, {});
      }),
    [openScope],
  );

  // A citation fades; a selection stays until clicked again.
  useEffect(() => {
    if (!spot?.transient) return;
    const timer = setTimeout(() => setSpot((current) => (current?.key === spot.key ? null : current)), 2800);
    return () => clearTimeout(timer);
  }, [spot]);

  // Bring what was just lit up into view, once it is drawn.
  const litIds = useRef<string[]>([]);
  litIds.current = highlight ? [...highlight.nodes] : [];
  useEffect(() => {
    if (!spot) return;
    const timer = setTimeout(() => fit(litIds.current), 160);
    return () => clearTimeout(timer);
  }, [spot?.key, fit]);

  const toggleSelection = useCallback(
    (id: string) => {
      const selection = explanation?.selections.find((item) => item.id === id);
      if (!selection) return;
      setSpot((current) => (current?.selection === id ? null : { nodes: selection.nodes, edges: selection.edges, key: Date.now(), selection: id }));
    },
    [explanation],
  );

  const approve = useCallback(
    async (proposal: Proposal) => {
      const answer = await api<Proposal>('POST', `/api/proposals/${seg(proposal.id)}/approve`);
      if (!answer.ok) return notify(answer.error);
      publish('approved', { id: proposal.id, feature: proposal.feature });
      notify(`Approved ${proposal.id}. The agent will change the code to match.`);
    },
    [notify],
  );
  const cancel = useCallback(
    async (proposal: Proposal) => {
      const answer = await api<Proposal>('POST', `/api/proposals/${seg(proposal.id)}/cancel`);
      notify(answer.ok ? `Cancelled ${proposal.id}` : answer.error);
    },
    [notify],
  );
  const revise = useCallback(
    async (proposal: Proposal, input: ProposalInput) => {
      const answer = await api<Proposal>('PATCH', `/api/proposals/${seg(proposal.id)}`, input);
      notify(answer.ok ? `Saved ${proposal.id}` : answer.error);
      return answer.ok;
    },
    [notify],
  );

  // Every interaction in the app, and the feature each belongs to, for inspecting the app.
  const interactions = useMemo(() => features.flatMap((item) => item.triggers), [features]);
  const featureByTrigger = useMemo(() => {
    const out = new Map<string, (typeof features)[number]>();
    for (const item of features) for (const trigger of item.triggers) out.set(trigger.key, item);
    return out;
  }, [features]);
  const featureOf = useCallback((interactionKey: string) => featureByTrigger.get(interactionKey), [featureByTrigger]);


  const states = useMemo(() => {
    const out: Record<TestId, TestState | undefined> = {};
    for (const [id, result] of Object.entries(results)) out[id] = result?.status;
    for (const id of running) out[id] = 'running';
    return out;
  }, [results, running]);

  const scopedTests = useMemo(() => {
    const all = testList?.tests ?? [];
    if (!feature) return all;
    const wanted = new Set(feature.tests);
    return all.filter((test) => wanted.has(test.id));
  }, [testList, feature]);

  const busy = running.length > 0;

  const runTests = useCallback(
    async (ids: TestId[]) => {
      if (ids.length === 0) return;
      setRunning(ids);
      try {
        const res = await fetch('/api/tests/run', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ids }),
        });
        const body = (await res.json()) as { results?: TestResult[]; error?: string };
        if (!res.ok || !body.results) {
          notify(body.error ?? 'The tests could not run');
          return;
        }
        const finished = body.results;
        setResults((current) => ({ ...current, ...Object.fromEntries(finished.map((result) => [result.id, result])) }));
        notify(`${finished.filter((result) => result.status === 'passed').length} of ${finished.length} tests passing`);
      } catch {
        notify('The graph server did not answer');
      } finally {
        setRunning([]);
      }
    },
    [notify],
  );

  const failing = scopedTests.filter((test) => states[test.id] === 'failed').length;
  const passing = scopedTests.filter((test) => states[test.id] === 'passed').length;

  return (
    <div className={`ws-root${layout.app ? '' : ' ws-no-app'}${layout.graph ? '' : ' ws-no-graph'}${layout.dock ? '' : ' ws-no-dock'}`}>
      <FlowDefs />
      <AppPane
        interactions={interactions}
        featureOf={featureOf}
        onPick={openFeature}
        feature={feature}
        onCloseFeature={closeFeature}
        onSaveDescription={saveDescription}
        featureExtra={
          feature && <FeatureExplained explanation={explanation} functions={featureSet?.size ?? 0} activeSelection={spot?.selection ?? null} onSelection={toggleSelection} />
        }
        outline={
          outline && {
            request: outline.request,
            triggers: outline.triggers,
            onFound: (count) => void api('POST', `/api/page/replies/${seg(outline.reply)}`, { onScreen: count }),
          }
        }
      />

      <section className="ws-graph-pane" ref={graphPaneRef} style={{ ['--ws-dock-h' as string]: `${dockHeight}px` }}>
        <GraphCanvas
          nodes={shown.nodes}
          edges={shown.edges}
          tables={tables}
          tableFocus={focusSet ? tableFocus : null}
          onTableClick={(id) => {
            setSelectedNode(null);
            setSpot(null);
            setTableFocus((current) => (current === id ? null : id));
          }}
          zoom={zoomed}
          highlight={highlight}
          explain={currentZoom === 'code' ? explain : undefined}
          marks={{ nodes: shown.nodeMarks, edges: shown.edgeMarks }}
          showAll={showAll}
          onShowAll={feature ? setShowAll : undefined}
          message={message}
          dim={!!replay || !!spot}
          toolbar={
            feature && !replay && !showAll && !focusSet && shown.nodes.length > 0 ? (
              <div className="ws-seg ws-zoom ws-glass" role="tablist" aria-label="Zoom">
                {ZOOMS.map(({ id, label, hint }) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={currentZoom === id}
                    disabled={id !== 'code' && !explained}
                    title={id !== 'code' && !explained ? 'Not explained yet: ask the agent to explain this feature' : hint}
                    onClick={() => setZoom(id)}
                  >
                    {label}
                  </button>
                ))}
              </div>
            ) : null
          }
          onBoxClick={() => setZoom((z) => (z === 'story' ? 'parts' : 'code'))}
          overlay={
            replay && replay.plan.visits.length > 0 ? (
              <ReplayDot
                key={replay.run}
                start={replay.plan.visits[0]}
                hops={replay.plan.hops}
                onArrive={arrive}
                onDone={() => setReached((current) => ({ ...current, done: true }))}
              />
            ) : null
          }
          selectedNode={selectedNode}
          onNodeClick={setSelectedNode}
          onPaneClick={() => setSelectedNode(null)}
        >
          {focusTable && focusSet && (
            <div className="ws-table-banner" role="status">
              <span>
                Every function that uses <code>{focusTable.name}</code>: {focusTable.changedBy} change it, {focusTable.readBy} only read it.
              </span>
              <button type="button" onClick={() => setTableFocus(null)}>
                Back to the feature
              </button>
            </div>
          )}
          {replay && (
            <div className="ws-replay-banner" role="status">
              <div>
                <b>
                  {replay.test.id} · step {replay.index + 1}
                </b>{' '}
                {replay.step.as && <span className="ws-muted">as {replay.step.as} </span>}
                <code>
                  {replay.step.request.method} {replay.step.request.path}
                </code>
                {replay.step.request.body !== undefined && <code className="ws-muted"> {JSON.stringify(replay.step.request.body)}</code>}
              </div>
              <div>
                {reached.done ? (
                  <>
                    <span className="ws-muted">came back </span>
                    <b className={replay.actual.status === replay.step.expect.status ? undefined : 'ws-bad'}>{replay.actual.status}</b>{' '}
                    <code className="ws-muted">{JSON.stringify(replay.actual.body)}</code>
                  </>
                ) : (
                  <span className="ws-muted">travelling through {replay.plan.ran.size} functions that ran…</span>
                )}
              </div>
              {replay.plan.visits.length > 0 && (
                <div className="ws-replay-order" title="The order the data went through the code that ran">
                  {replayOrder(replay.plan, (id) => nodeLabel(id, graph.nodes[id]))}
                </div>
              )}
              <div className="ws-replay-actions">
                <button type="button" className="ws-btn ws-sm" onClick={() => startReplay(replay.test, replay.index)}>
                  Replay again
                </button>
                <button type="button" className="ws-btn ws-sm" onClick={() => setReplay(null)} aria-label="Close replay">
                  Close
                </button>
              </div>
            </div>
          )}
          {scope && !replay ? <ScopeBanner title={scope.title} screen={scope.screen} functions={scope.nodes.length} onClose={closeFeature} /> : null}
          {!feature && !scope && !replay && Object.keys(explanations.scopes).length > 0 ? (
            <ScopePicker scopes={Object.values(explanations.scopes)} onOpen={openScope} />
          ) : null}
          {(feature || scope) && !replay && <ProposalBar proposals={liveProposals} graph={graph} onApprove={approve} onCancel={cancel} onRevise={revise} />}
          {selectedNode && (
            <Inspector
              key={selectedNode}
              graph={graph}
              nodeId={selectedNode}
              features={features}
              subgraphs={subgraphs}
              onClose={() => setSelectedNode(null)}
              onOpenNode={setSelectedNode}
              onOpenFeature={openFeature}
              explanation={explanation}
              glossary={explanations.glossary}
            />
          )}
        </GraphCanvas>

        <Splitter
          className="ws-splitter-dock"
          label="Drag to resize the graph and the tests"
          onResize={(deltaY) => setDockHeight((height) => clamp(height - deltaY, 120, (graphPaneRef.current?.clientHeight ?? 800) - 180))}
        />

        <Dock
          tab={dockTab}
          onTab={setDockTab}
          feature={feature}
          testCount={
            scopedTests.length
              ? { label: failing ? `${failing} failing` : `${passing}/${scopedTests.length}`, bad: failing > 0 }
              : null
          }
          busy={busy}
          canRun={scopedTests.length > 0}
          onRunAll={() => void runTests(scopedTests.map((test) => test.id))}
        >
          {dockTab === 'tests' ? (
            <TestsTab
              tests={scopedTests}
              list={testList}
              scoped={!!feature}
              states={states}
              results={results}
              busy={busy}
              onRun={(id) => void runTests([id])}
              onReplay={startReplay}
            />
          ) : dockTab === 'database' ? (
            <DatabaseTab key={featureKey ?? 'all'} tables={feature ? feature.tables : null} />
          ) : (
            <GlossaryTab explanations={explanations} feature={featureKey ?? undefined} />
          )}
        </Dock>
      </section>

      <div className={`ws-toast${toast.show ? ' ws-show' : ''}`} role="status">
        {toast.text}
      </div>
    </div>
  );
}

/** Above the graph while a scope is open: what the agent chose to show, and why it isn't a feature. */
function ScopeBanner({ title, screen, functions, onClose }: { title: string; screen: string | null; functions: number; onClose: () => void }) {
  return (
    <div className="ws-scope-banner ws-glass" role="status">
      <div>
        <b>{title}</b>
        <span className="ws-muted">
          {' '}
          · chosen by the agent{screen ? ` for the ${screen} screen` : ''} · {functions ? `${functions} function${functions === 1 ? '' : 's'}` : 'starting from scratch'}
        </span>
      </div>
      <button type="button" className="ws-btn ws-sm" onClick={onClose} aria-label="Close the scope">
        Close
      </button>
    </div>
  );
}

/** With nothing open, the scopes the agent set before can be opened again. */
function ScopePicker({ scopes, onOpen }: { scopes: { id: string; title: string }[]; onOpen: (id: string) => void }) {
  return (
    <select
      className="ws-scope-pick ws-glass"
      value=""
      aria-label="Open a scope the agent set"
      onChange={(event) => event.target.value && onOpen(event.target.value)}
    >
      <option value="">Scopes the agent set…</option>
      {[...scopes].reverse().map((scope) => (
        <option key={scope.id} value={scope.id}>
          {scope.title}
        </option>
      ))}
    </select>
  );
}
