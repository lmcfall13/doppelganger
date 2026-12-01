import { memo } from 'react';
import type { Edge, EdgeProps } from '@xyflow/react';
import type { EdgeKind } from '../../collapse';
import type { ProposalMark } from './nodes';

/** Per-kind edge styling: `calls` is solid, `next` (Express handing the request on) is dashed. */
export const EDGE_STYLES: Record<EdgeKind, { dash?: string }> = {
  calls: {},
  next: { dash: '3 4' },
};

export interface CodeEdgeData extends Record<string, unknown> {
  kind: EdgeKind;
  on: boolean;
  /** A proposal adds this edge (drawn in its own colour) or removes it (struck through). */
  proposal?: ProposalMark;
  /** At the Story and Parts zooms: how many function edges this one stands for. */
  count?: number;
}

export type CodeFlowEdge = Edge<CodeEdgeData, 'code'>;

export const CodeEdgeView = memo(function CodeEdgeView({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<CodeFlowEdge>) {
  const kind = data?.kind ?? 'calls';
  const on = !!data?.on;
  const proposal = data?.proposal;
  const tx = targetX - 2;
  const dx = Math.max(34, (tx - sourceX) * 0.5);
  const d = `M${sourceX},${sourceY} C${sourceX + dx},${sourceY} ${tx - dx},${targetY} ${tx},${targetY}`;
  const cls = ['ws-edge', `ws-${kind}`, on && 'ws-on', proposal === 'add' && 'ws-e-add', proposal === 'remove' && 'ws-e-remove'].filter(Boolean).join(' ');
  const marker = proposal === 'add' ? 'ws-arrow-add' : proposal === 'remove' ? 'ws-arrow-remove' : on ? 'ws-arrow-lit' : 'ws-arrow';
  const count = data?.count ?? 1;
  return (
    <g>
      <path data-edge-id={id} className={cls} style={{ strokeDasharray: proposal === 'remove' ? '2 5' : EDGE_STYLES[kind].dash }} d={d} markerEnd={`url(#${marker})`} />
      {proposal === 'remove' && (
        <text className="ws-elabel ws-e-remove-mark" x={(sourceX + tx) / 2} y={(sourceY + targetY) / 2}>
          ✕
        </text>
      )}
      {count > 1 && (
        <text className={`ws-elabel${on ? ' ws-on' : ''}`} x={(sourceX + tx) / 2} y={(sourceY + targetY) / 2}>
          ×{count}
        </text>
      )}
    </g>
  );
});
export interface TableEdgeData extends Record<string, unknown> {
  kind: 'changes' | 'reads';
  on: boolean;
}

export type TableFlowEdge = Edge<TableEdgeData, 'table'>;

/** A function's line to a table: solid when it changes the table, dotted when it only reads it. */
export const TableEdgeView = memo(function TableEdgeView({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<TableFlowEdge>) {
  const kind = data?.kind ?? 'reads';
  const on = !!data?.on;
  const tx = targetX - 2;
  const dx = Math.max(34, (tx - sourceX) * 0.5);
  const d = `M${sourceX},${sourceY} C${sourceX + dx},${sourceY} ${tx - dx},${targetY} ${tx},${targetY}`;
  return (
    <path
      data-edge-id={id}
      className={`ws-edge ws-t-${kind}${on ? ' ws-on' : ''}`}
      style={{ strokeDasharray: kind === 'reads' ? '1 4' : undefined }}
      d={d}
      markerEnd={`url(#${kind === 'changes' ? 'ws-arrow-table' : on ? 'ws-arrow-lit' : 'ws-arrow'})`}
    />
  );
});
