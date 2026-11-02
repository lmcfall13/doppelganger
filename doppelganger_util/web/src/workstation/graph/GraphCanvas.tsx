import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import {
  Background,
  BackgroundVariant,
  Panel,
  ReactFlow,
  ViewportPortal,
  useReactFlow,
  type EdgeTypes,
  type NodeTypes,
} from '@xyflow/react';
import { layoutGraph, type Positions } from '../layout';
import type { NodeMark } from '../useTraceRunner';
import type { ConstraintStatus } from '../types';
import { Icon } from '../icons';
import { CodeNodeView, FrameNodeView, type CodeFlowNode, type FrameFlowNode } from './nodes';
import { CodeEdgeView, type CodeFlowEdge } from './edges';
import { FIT_OPTIONS, FIT_PAD, FIT_PAD_FOCUS } from './FlowDefs';
import { NODE_H, NODE_W, framesFor, type CanvasEdge, type CanvasNode } from './model';

const nodeTypes: NodeTypes = { code: CodeNodeView, frame: FrameNodeView };
const edgeTypes: EdgeTypes = { code: CodeEdgeView };

interface Props {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  highlight: { nodes: Set<string>; edges: Set<string> } | null;
  pathOnly: boolean;
  onPathOnly: (on: boolean) => void;
  marks: Record<string, NodeMark>;
  current: string | null;
  pulse: number;
  selectedNode: string | null;
  badges: Record<string, { count: number; status: ConstraintStatus }>;
  onNodeClick: (id: string) => void;
  onPaneClick: () => void;
  trailRef: RefObject<SVGPathElement | null>;
  dotRef: RefObject<SVGCircleElement | null>;
  toolbar?: ReactNode;
  children?: ReactNode;
}

export function GraphCanvas({
  nodes: codeNodes,
  edges: codeEdges,
  highlight,
  pathOnly,
  onPathOnly,
  marks,
  current,
  pulse,
  selectedNode,
  badges,
  onNodeClick,
  onPaneClick,
  trailRef,
  dotRef,
  toolbar,
  children,
}: Props) {
  const rf = useReactFlow();
  const wrapRef = useRef<HTMLDivElement>(null);
  const highlightRef = useRef(highlight);
  highlightRef.current = highlight;
  const [positions, setPositions] = useState<Positions | null>(null);

  useEffect(() => {
    let alive = true;
    layoutGraph(
      codeNodes.map(n => ({ id: n.id, width: NODE_W, height: NODE_H, group: `${n.node.package}/${n.folder}` })),
      codeEdges,
    ).then(p => alive && setPositions(p));
    return () => {
      alive = false;
    };
  }, [codeNodes, codeEdges]);

  const fitCurrent = useCallback(
    (duration = 500) => {
      const h = highlightRef.current;
      rf.fitView(
        h?.nodes.size
          ? { duration, padding: FIT_PAD_FOCUS, maxZoom: 1.08, nodes: [...h.nodes].map(id => ({ id })) }
          : { duration, padding: FIT_PAD },
      );
    },
    [rf],
  );

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(() => fitCurrent(0), 120);
    });
    ro.observe(el);
    return () => {
      clearTimeout(t);
      ro.disconnect();
    };
  }, [fitCurrent]);

  const frames = useMemo(() => (positions ? framesFor(codeNodes, positions) : []), [codeNodes, positions]);

  const nodes = useMemo<(CodeFlowNode | FrameFlowNode)[]>(() => {
    if (!positions) return [];
    const frameNodes: FrameFlowNode[] = frames.map(f => ({
      id: f.id,
      type: 'frame',
      position: { x: f.x, y: f.y },
      width: f.w,
      height: f.h,
      data: { frame: f },
      zIndex: -1,
      draggable: false,
      selectable: false,
      focusable: false,
    }));
    const code: CodeFlowNode[] = codeNodes
      .filter(n => positions.has(n.id))
      .map(n => {
        const on = !!highlight?.nodes.has(n.id);
        return {
          id: n.id,
          type: 'code',
          position: positions.get(n.id)!,
          width: NODE_W,
          height: NODE_H,
          draggable: false,
          className: highlight && !on ? 'ws-off' : undefined,
          data: {
            node: n.node,
            label: n.label,
            on,
            mark: marks[n.id],
            pulse: current === n.id ? pulse : 0,
            selected: selectedNode === n.id,
            constraints: badges[n.id],
          },
        };
      });
    return [...frameNodes, ...code];
  }, [positions, frames, codeNodes, highlight, marks, current, pulse, selectedNode, badges]);

  const edges = useMemo<CodeFlowEdge[]>(
    () =>
      codeEdges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'code',
        selectable: false,
        focusable: false,
        data: { kind: e.kind, on: !!highlight?.edges.has(e.id) },
      })),
    [codeEdges, highlight],
  );

  const cls = ['ws-canvas', highlight && 'ws-g-dim', highlight && pathOnly && 'ws-g-hide'].filter(Boolean).join(' ');

  return (
    <div className={cls} ref={wrapRef}>
      {positions && (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodeClick={(_, n) => n.type === 'code' && onNodeClick(n.id)}
          onPaneClick={onPaneClick}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnDoubleClick={false}
          minZoom={0.3}
          maxZoom={2.2}
          fitView
          fitViewOptions={FIT_OPTIONS}
        >
          <Background variant={BackgroundVariant.Dots} gap={24} size={1.1} color="var(--ws-grid)" />
          <ViewportPortal>
            <svg className="ws-fx" aria-hidden="true">
              <path ref={trailRef} className="ws-trail" filter="url(#ws-glow)" />
              <circle ref={dotRef} r={4.4} className="ws-trace-dot" filter="url(#ws-glow)" />
            </svg>
          </ViewportPortal>
          <Panel position="bottom-left" className="ws-corner">
            <div className="ws-ctrls ws-glass">
              <button onClick={() => rf.zoomIn({ duration: 250 })} aria-label="Zoom in">
                <Icon.plus />
              </button>
              <button onClick={() => rf.zoomOut({ duration: 250 })} aria-label="Zoom out">
                <Icon.minus />
              </button>
              <button onClick={() => fitCurrent()} aria-label="Fit to view">
                <Icon.fit />
              </button>
            </div>
            <label className="ws-switch ws-path-toggle ws-glass">
              <input type="checkbox" checked={pathOnly} onChange={e => onPathOnly(e.target.checked)} />
              Path only
            </label>
          </Panel>
          <Panel position="bottom-center" className="ws-canvas-hint">
            Drag to pan, scroll to zoom
          </Panel>
        </ReactFlow>
      )}
      {toolbar && <div className="ws-toolbar">{toolbar}</div>}
      {children}
    </div>
  );
}
