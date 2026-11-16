import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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
  /** The Show all switch. Hidden when there is no feature to show. */
  showAll: boolean;
  onShowAll?: (on: boolean) => void;
  /** Shown over the canvas when there is nothing to draw. */
  message?: string | null;
  /** Fade what isn't highlighted, even without Show all. */
  dim?: boolean;
  /** Drawn in the graph's own coordinates, over the edges. */
  overlay?: ReactNode;
  selectedNode: string | null;
  onNodeClick: (id: string) => void;
  onPaneClick: () => void;
  children?: ReactNode;
}

export function GraphCanvas({
  nodes: codeNodes,
  edges: codeEdges,
  highlight,
  showAll,
  onShowAll,
  message,
  dim,
  overlay,
  selectedNode,
  onNodeClick,
  onPaneClick,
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
            selected: selectedNode === n.id,
            client: n.client,
          },
        };
      });
    return [...frameNodes, ...code];
  }, [positions, frames, codeNodes, highlight, selectedNode]);

  const edges = useMemo<CodeFlowEdge[]>(
    () =>
      codeEdges.map(e => ({
        id: e.id,
        source: e.source,
        target: e.target,
        type: 'code',
        selectable: false,
        focusable: false,
        data: { kind: e.kind, on: !!highlight?.edges.has(e.id), client: e.client },
      })),
    [codeEdges, highlight],
  );

  // A new set of nodes gets a new layout: fit the view to it once it is drawn.
  useEffect(() => {
    if (!positions || positions.size === 0) return;
    const timer = setTimeout(() => fitCurrent(400), 60);
    return () => clearTimeout(timer);
  }, [positions, fitCurrent]);

  const cls = ['ws-canvas', highlight && (showAll || dim) && 'ws-g-dim'].filter(Boolean).join(' ');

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
          {overlay && <ViewportPortal>{overlay}</ViewportPortal>}
          <Panel position="bottom-left" className="ws-corner">
            {codeNodes.length > 0 && (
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
            )}
            {onShowAll && (
              <label className="ws-switch ws-path-toggle ws-glass">
                <input type="checkbox" checked={showAll} onChange={e => onShowAll(e.target.checked)} />
                Show all
              </label>
            )}
          </Panel>
          {codeNodes.length > 0 && (
            <Panel position="bottom-center" className="ws-canvas-hint">
              Drag to pan, scroll to zoom
            </Panel>
          )}
        </ReactFlow>
      )}
      {message && <div className="ws-graph-message">{message}</div>}
      {children}
    </div>
  );
}
