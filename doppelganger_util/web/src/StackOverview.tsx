import type { AppGraph } from '@doppelganger/extractor/schema';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type Node,
} from '@xyflow/react';
import { useEffect, useMemo, useState } from 'react';
import { buildView, expandedAt, groupPath, ROOT, type Gear, type View } from './collapse';
import { DetailLever } from './DetailLever';
import { DetailPanel } from './DetailPanel';
import { routeOf } from '@doppelganger/extractor/queries';
import { processDetail, processLabel } from './labels';
import { layout, SIZES, type Layout } from './layout';
import { ActionsContext, nodeTypes, type Actions } from './nodes';
import { edgeTypes } from './RoutedEdge';

const EDGE_COLORS = { calls: '#8592a3', next: '#8a55d0' };

export function StackOverview({ graph }: { graph: AppGraph }) {
  return (
    <ReactFlowProvider>
      <Overview graph={graph} />
    </ReactFlowProvider>
  );
}

function Overview({ graph }: { graph: AppGraph }) {
  const [gear, setGear] = useState<Gear>('process');
  // Groups clicked open or closed since the lever last moved. Moving it clears them.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [showSetup, setShowSetup] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [placed, setPlaced] = useState<{ view: View; at: Layout } | null>(null);
  const { fitView } = useReactFlow();

  // Kept across live updates, so the page stays where you left it.
  const open = useMemo(() => {
    const groups = expandedAt(graph, gear, showSetup);
    for (const id of opened) groups.add(id);
    for (const id of closed) groups.delete(id);
    return groups;
  }, [graph, gear, showSetup, opened, closed]);
  const view = useMemo(() => buildView(graph, { expanded: open, showSetup }), [graph, open, showSetup]);
  const current = selected && graph.nodes[selected] ? selected : null;

  useEffect(() => {
    let live = true;
    layout(view).then((at) => live && setPlaced({ view, at }));
    return () => {
      live = false;
    };
  }, [view]);

  useEffect(() => {
    if (!placed) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    requestAnimationFrame(() => fitView({ padding: 0.08, maxZoom: 1, duration: still ? 0 : 250 }));
  }, [placed, fitView]);

  const actions = useMemo<Actions>(
    () => ({
      toggle(groupId) {
        const opening = !open.has(groupId);
        setOpened((prev) => withOrWithout(prev, [groupId], opening));
        setClosed((prev) => withOrWithout(prev, [groupId], !opening));
      },
      // Selecting a process opens every group around it, so it is on screen.
      select(id) {
        const node = graph.nodes[id];
        if (!node) return;
        setSelected(id);
        if (node.phase === 'setup') setShowSetup(true);
        const path = [ROOT, ...groupPath(node)];
        setOpened((prev) => withOrWithout(prev, path, true));
        setClosed((prev) => withOrWithout(prev, path, false));
      },
    }),
    [graph, open],
  );

  const changeGear = (next: Gear) => {
    setGear(next);
    setOpened(new Set());
    setClosed(new Set());
  };

  const flow = useMemo(() => (placed ? toFlow(graph, placed.view, placed.at, current) : null), [graph, placed, current]);

  return (
    <ActionsContext.Provider value={actions}>
      <div className="overview">
        <div className="toolbar">
          <DetailLever value={gear} onChange={changeGear} />
          <label className="toggle">
            <input type="checkbox" checked={showSetup} onChange={(e) => setShowSetup(e.target.checked)} />
            Show setup code
          </label>
          <Legend />
        </div>
        <div className="workspace">
          <div className="canvas">
            {flow ? (
              <ReactFlow
                nodes={flow.nodes}
                edges={flow.edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                nodesDraggable={false}
                nodesConnectable={false}
                elementsSelectable={false}
                onPaneClick={() => setSelected(null)}
                colorMode="system"
                minZoom={0.15}
                maxZoom={2}
              >
                <Background variant={BackgroundVariant.Dots} gap={18} size={1.2} />
                <Controls showInteractive={false} />
              </ReactFlow>
            ) : null}
          </div>
          {current ? (
            <DetailPanel graph={graph} id={current} onSelect={actions.select} onClose={() => setSelected(null)} />
          ) : null}
        </div>
      </div>
    </ActionsContext.Provider>
  );
}

function toFlow(graph: AppGraph, view: View, at: Layout, selected: string | null) {
  const nodes: Node[] = [];
  const base = (id: string) => {
    const p = at.placed.get(id) ?? { x: 0, y: 0, width: 0, height: 0 };
    const parentId = view.parentOf.get(id);
    return { id, position: { x: p.x, y: p.y }, ...(parentId ? { parentId } : {}), draggable: false, selectable: false };
  };

  for (const id of view.frames) {
    const p = at.placed.get(id);
    nodes.push({
      ...base(id),
      type: 'frame',
      style: { width: p?.width, height: p?.height },
      data: { group: view.groups.get(id)! },
    });
  }
  for (const id of view.boxes) {
    nodes.push({ ...base(id), type: 'box', style: SIZES.box, data: { group: view.groups.get(id)!, inside: view.inside.get(id) ?? 0 } });
  }
  for (const id of view.processes) {
    const node = graph.nodes[id];
    nodes.push({
      ...base(id),
      type: 'process',
      style: SIZES.process,
      data: { node, label: processLabel(id, node, routeOf(graph, id)), detail: processDetail(id, node), selected: id === selected },
    });
  }

  const edges: Edge[] = view.edges.map((e) => {
    const active = selected !== null && (e.from === selected || e.to === selected);
    return {
      id: e.id,
      source: e.from,
      target: e.to,
      type: 'routed',
      data: { points: at.routes.get(e.id) ?? [], count: e.count },
      className: `edge-${e.kind}${active ? ' is-active' : ''}`,
      markerEnd: { type: MarkerType.ArrowClosed, width: 18, height: 18, color: EDGE_COLORS[e.kind] },
      zIndex: 5,
      selectable: false,
      focusable: false,
    };
  });
  return { nodes, edges };
}

function withOrWithout(set: ReadonlySet<string>, ids: string[], add: boolean): ReadonlySet<string> {
  const next = new Set(set);
  for (const id of ids) {
    if (add) next.add(id);
    else next.delete(id);
  }
  return next;
}

function Legend() {
  return (
    <ul className="legend" aria-label="Legend">
      <li>
        <span className="swatch role-handler" /> handler
      </li>
      <li>
        <span className="swatch role-middleware" /> middleware
      </li>
      <li>
        <span className="swatch role-implements" /> implements an interface
      </li>
      <li>
        <span className="swatch role-plain" /> plain
      </li>
      <li>
        <span className="line line-calls" /> calls
      </li>
      <li>
        <span className="line line-next" /> hands the request on
      </li>
    </ul>
  );
}
