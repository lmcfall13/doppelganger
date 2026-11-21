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
import { BoxNodeView, CodeNodeView, FrameNodeView, type BoxFlowNode, type CodeExplain, type CodeFlowNode, type FrameFlowNode, type ProposalMark } from './nodes';
import { CodeEdgeView, type CodeFlowEdge } from './edges';
import { FIT_OPTIONS, FIT_PAD, FIT_PAD_FOCUS } from './FlowDefs';
import { NODE_H, NODE_W, framesFor, type CanvasEdge, type CanvasNode, type Frame } from './model';
import { BOX_H, BOX_W, type ZoomView } from './zoom';

const nodeTypes: NodeTypes = { code: CodeNodeView, frame: FrameNodeView, box: BoxNodeView };
const edgeTypes: EdgeTypes = { code: CodeEdgeView };

interface Props {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  /** At the Story and Parts zooms, boxes are drawn instead of functions. */
  zoom?: ZoomView | null;
  /** IDs of what is lit: functions and edges, or at a zoom, boxes and merged edges. */
  highlight: { nodes: Set<string>; edges: Set<string> } | null;
  /** How each function is explained in the open feature. */
  explain?: Map<string, CodeExplain>;
  /** Proposals drawn over the graph. */
  marks?: { nodes: Map<string, ProposalMark>; edges: Map<string, ProposalMark> };
  /** The Show all switch. Hidden when there is no feature to show. */
  showAll: boolean;
  onShowAll?: (on: boolean) => void;
  /** Shown over the canvas when there is nothing to draw. */
  message?: string | null;
  /** Fade what isn't highlighted, even without Show all. */
  dim?: boolean;
  /** Drawn in the graph's own coordinates, over the edges. */
  overlay?: ReactNode;
  /** Controls along the top-left edge, such as the zoom switch. */
  toolbar?: ReactNode;
  selectedNode: string | null;
  onNodeClick: (id: string) => void;
  onBoxClick?: (id: string) => void;
  onPaneClick: () => void;
  children?: ReactNode;
}

export function GraphCanvas({
  nodes: codeNodes,
  edges: codeEdges,
  zoom,
  highlight,
  explain,
  marks,
  showAll,
  onShowAll,
  message,
  dim,
  overlay,
  toolbar,
  selectedNode,
  onNodeClick,
  onBoxClick,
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
    const laidOut = zoom
      ? layoutGraph(
          zoom.boxes.map((b) => ({ id: b.id, width: BOX_W, height: BOX_H, group: b.group ?? b.id })),
          zoom.edges,
        )
      : layoutGraph(
          codeNodes.map((n) => ({ id: n.id, width: NODE_W, height: NODE_H, group: `${n.node.package}/${n.folder}` })),
          codeEdges,
        );
    laidOut.then((p) => alive && setPositions(p));
    return () => {
      alive = false;
    };
  }, [codeNodes, codeEdges, zoom]);

  const fitCurrent = useCallback(
    (duration = 500) => {
      const h = highlightRef.current;
      rf.fitView(
        h?.nodes.size
          ? { duration, padding: FIT_PAD_FOCUS, maxZoom: 1.08, nodes: [...h.nodes].map((id) => ({ id })) }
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

  const frames = useMemo<Frame[]>(() => {
    if (!positions) return [];
    if (!zoom) return framesFor(codeNodes, positions);
    // At the Parts zoom, a frame around each stage's parts.
    const out: Frame[] = [];
    const groups = new Map<string, { label: string; ids: string[] }>();
    for (const box of zoom.boxes) {
      if (!box.group || !positions.has(box.id)) continue;
      const entry = groups.get(box.group) ?? { label: box.groupLabel ?? '', ids: [] };
      entry.ids.push(box.id);
      groups.set(box.group, entry);
    }
    for (const [id, { label, ids }] of groups) {
      const ps = ids.map((box) => positions.get(box)!);
      const x0 = Math.min(...ps.map((p) => p.x));
      const y0 = Math.min(...ps.map((p) => p.y));
      const x1 = Math.max(...ps.map((p) => p.x + BOX_W));
      const y1 = Math.max(...ps.map((p) => p.y + BOX_H));
      out.push({ id: `frame:${id}`, label, kind: 'stage', outer: false, x: x0 - 18, y: y0 - 40, w: x1 - x0 + 36, h: y1 - y0 + 58 });
    }
    return out;
  }, [codeNodes, positions, zoom]);

  const nodes = useMemo<(CodeFlowNode | FrameFlowNode | BoxFlowNode)[]>(() => {
    if (!positions) return [];
    const frameNodes: FrameFlowNode[] = frames.map((f) => ({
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
    if (zoom) {
      const boxes: BoxFlowNode[] = zoom.boxes
        .filter((b) => positions.has(b.id))
        .map((b) => {
          const on = !!highlight?.nodes.has(b.id);
          return {
            id: b.id,
            type: 'box',
            position: positions.get(b.id)!,
            width: BOX_W,
            height: BOX_H,
            draggable: false,
            className: highlight && !on ? 'ws-off' : undefined,
            data: { box: b, on },
          };
        });
      return [...frameNodes, ...boxes];
    }
    const code: CodeFlowNode[] = codeNodes
      .filter((n) => positions.has(n.id))
      .map((n) => {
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
            explain: explain?.get(n.id),
            proposal: marks?.nodes.get(n.id),

          },
        };
      });
    return [...frameNodes, ...code];
  }, [positions, frames, codeNodes, zoom, highlight, selectedNode, explain, marks]);

  const edges = useMemo<CodeFlowEdge[]>(
    () =>
      zoom
        ? zoom.edges.map((e) => ({
            id: e.id,
            source: e.source,
            target: e.target,
            type: 'code',
            selectable: false,
            focusable: false,
            data: { kind: e.kind, on: !!highlight?.edges.has(e.id), count: e.count },
          }))
        : codeEdges.map((e) => ({
            id: e.id,
            source: e.source,
            target: e.target,
            type: 'code',
            selectable: false,
            focusable: false,
            data: { kind: e.kind, on: !!highlight?.edges.has(e.id), proposal: marks?.edges.get(e.id), client: e.client },
          })),
    [codeEdges, zoom, highlight, marks],
  );

  // A new set of nodes gets a new layout: fit the view to it once it is drawn.
  useEffect(() => {
    if (!positions || positions.size === 0) return;
    const timer = setTimeout(() => fitCurrent(400), 60);
    return () => clearTimeout(timer);
  }, [positions, fitCurrent]);

  const cls = ['ws-canvas', highlight && (showAll || dim) && 'ws-g-dim'].filter(Boolean).join(' ');
  const drawn = zoom ? zoom.boxes.length : codeNodes.length;

  return (
    <div className={cls} ref={wrapRef}>
      {positions && (
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodeClick={(_, n) => {
            if (n.type === 'code') onNodeClick(n.id);
            else if (n.type === 'box') onBoxClick?.(n.id);
          }}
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
          {toolbar && (
            <Panel position="top-left" className="ws-corner ws-corner-top">
              {toolbar}
            </Panel>
          )}
          <Panel position="bottom-left" className="ws-corner">
            {drawn > 0 && (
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
                <input type="checkbox" checked={showAll} onChange={(e) => onShowAll(e.target.checked)} />
                Show all
              </label>
            )}
          </Panel>
          {drawn > 0 && (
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
