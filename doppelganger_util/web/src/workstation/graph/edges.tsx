import { memo } from 'react';
import type { Edge, EdgeProps } from '@xyflow/react';
import type { EdgeKind } from '../../collapse';

/** Per-kind edge styling: `calls` is solid, `next` (Express handing the request on) is dashed. */
export const EDGE_STYLES: Record<EdgeKind, { dash?: string }> = {
  calls: {},
  next: { dash: '3 4' },
};

export interface CodeEdgeData extends Record<string, unknown> {
  kind: EdgeKind;
  on: boolean;
}

export type CodeFlowEdge = Edge<CodeEdgeData, 'code'>;

export const CodeEdgeView = memo(function CodeEdgeView({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<CodeFlowEdge>) {
  const kind = data?.kind ?? 'calls';
  const on = !!data?.on;
  const tx = targetX - 2;
  const dx = Math.max(34, (tx - sourceX) * 0.5);
  const d = `M${sourceX},${sourceY} C${sourceX + dx},${sourceY} ${tx - dx},${targetY} ${tx},${targetY}`;
  return (
    <path
      data-edge-id={id}
      className={`ws-edge ws-${kind}${on ? ' ws-on' : ''}`}
      style={{ strokeDasharray: EDGE_STYLES[kind].dash }}
      d={d}
      markerEnd={`url(#${on ? 'ws-arrow-lit' : 'ws-arrow'})`}
    />
  );
});
