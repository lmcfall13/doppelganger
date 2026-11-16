import { memo } from 'react';
import type { Edge, EdgeProps } from '@xyflow/react';
import type { ClientEdgeKind } from '@doppelganger/extractor/schema';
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
  /** Set on a client path's edge. Setting state and the effects it runs are dashed. */
  client?: ClientEdgeKind;
  /** A proposal adds this edge (drawn in its own colour) or removes it (struck through). */
  proposal?: ProposalMark;
  /** At the Story and Parts zooms: how many function edges this one stands for. */
  count?: number;

}

export type CodeFlowEdge = Edge<CodeEdgeData, 'code'>;

export const CodeEdgeView = memo(function CodeEdgeView({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<CodeFlowEdge>) {
  const kind = data?.kind ?? 'calls';
  const on = !!data?.on;
  const client = data?.client;
  const proposal = data?.proposal;
  const tx = targetX - 2;
  const dx = Math.max(34, (tx - sourceX) * 0.5);
  const d = `M${sourceX},${sourceY} C${sourceX + dx},${sourceY} ${tx - dx},${targetY} ${tx},${targetY}`;
  const cls = ['ws-edge', `ws-${kind}`, on && 'ws-on', proposal === 'add' && 'ws-e-add', proposal === 'remove' && 'ws-e-remove'].filter(Boolean).join(' ');
  const marker = proposal === 'add' ? 'ws-arrow-add' : proposal === 'remove' ? 'ws-arrow-remove' : on ? 'ws-arrow-lit' : 'ws-arrow';
  const count = data?.count ?? 1;
  // A removal is struck through; on a client path, setting state and the effects it runs are dashed.
  const dash = proposal === 'remove' ? '2 5' : client === 'sets' || client === 'runs' ? '2 4' : EDGE_STYLES[kind].dash;
  return (
    <g>
      <path data-edge-id={id} className={client ? `${cls} ws-c-${client}` : cls} style={{ strokeDasharray: dash }} d={d} markerEnd={`url(#${marker})`} />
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
