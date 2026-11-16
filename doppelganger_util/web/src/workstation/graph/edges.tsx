import { memo } from 'react';
import type { Edge, EdgeProps } from '@xyflow/react';
import type { ClientEdgeKind } from '@doppelganger/extractor/schema';
import type { EdgeKind } from '../../collapse';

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
}

export type CodeFlowEdge = Edge<CodeEdgeData, 'code'>;

export const CodeEdgeView = memo(function CodeEdgeView({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<CodeFlowEdge>) {
  const kind = data?.kind ?? 'calls';
  const on = !!data?.on;
  const client = data?.client;
  const dash = client === 'sets' || client === 'runs' ? '2 4' : EDGE_STYLES[kind].dash;
  const tx = targetX - 2;
  const dx = Math.max(34, (tx - sourceX) * 0.5);
  const d = `M${sourceX},${sourceY} C${sourceX + dx},${sourceY} ${tx - dx},${targetY} ${tx},${targetY}`;
  return (
    <path
      data-edge-id={id}
      className={`ws-edge ws-${kind}${client ? ` ws-c-${client}` : ''}${on ? ' ws-on' : ''}`}
      style={{ strokeDasharray: dash }}
      d={d}
      markerEnd={`url(#${on ? 'ws-arrow-lit' : 'ws-arrow'})`}
    />
  );
});
