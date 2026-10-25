import { BaseEdge, EdgeLabelRenderer, type Edge, type EdgeProps } from '@xyflow/react';

export type RoutedFlowEdge = Edge<{ points: { x: number; y: number }[]; count: number }, 'routed'>;

// Draws the orthogonal route ELK computed, with the merged-edge count on its
// longest segment.
export function RoutedEdge({ id, data, markerEnd }: EdgeProps<RoutedFlowEdge>) {
  const points = data?.points ?? [];
  if (points.length < 2) return null;
  const path = `M ${points.map((p) => `${p.x},${p.y}`).join(' L ')}`;

  let mid = { x: points[0].x, y: points[0].y };
  let longest = -1;
  for (let i = 1; i < points.length; i++) {
    const length = Math.abs(points[i].x - points[i - 1].x) + Math.abs(points[i].y - points[i - 1].y);
    if (length > longest) {
      longest = length;
      mid = { x: (points[i].x + points[i - 1].x) / 2, y: (points[i].y + points[i - 1].y) / 2 };
    }
  }

  return (
    <>
      <BaseEdge id={id} path={path} markerEnd={markerEnd} />
      {data && data.count > 1 ? (
        <EdgeLabelRenderer>
          <div className="edge-count" style={{ transform: `translate(-50%, -50%) translate(${mid.x}px, ${mid.y}px)` }}>
            ×{data.count}
          </div>
        </EdgeLabelRenderer>
      ) : null}
    </>
  );
}

export const edgeTypes = { routed: RoutedEdge };
