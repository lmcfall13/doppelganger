import { BaseEdge, EdgeLabelRenderer, type EdgeProps, getBezierPath, getSmoothStepPath, useStore } from '@xyflow/react'
import { useContext } from 'react'

import { TraceContext } from '../graph/context'
import type { GraphEdge, Section } from '../graph/schema'
import { dataTypeColor, flowColor, sectionLabel } from '../graph/theme'

const useSection = (nodeId: string) =>
  useStore((s) => (s.nodeLookup.get(nodeId)?.data as { section?: Section } | undefined)?.section)

/**
 * Flow wires are right-angled with an arrowhead, data wires are curves in their type's color.
 * A wire that crosses sections is dashed, and a flow wire that does says which hop it makes.
 */
export function Wire({ id, source, target, data, markerEnd, ...geometry }: EdgeProps<GraphEdge>) {
  const { trace } = useContext(TraceContext)
  const from = useSection(source)
  const to = useSection(target)
  const isFlow = data?.wire !== 'data'
  const hop = from && to && from !== to ? `${sectionLabel[from]} → ${sectionLabel[to]}` : null
  const lit = trace ? trace.edges.has(id) : null

  const g = {
    sourceX: geometry.sourceX,
    sourceY: geometry.sourceY,
    targetX: geometry.targetX,
    targetY: geometry.targetY,
    sourcePosition: geometry.sourcePosition,
    targetPosition: geometry.targetPosition,
  }
  const [path, labelX, labelY] = isFlow ? getSmoothStepPath({ ...g, borderRadius: 14, offset: 24 }) : getBezierPath(g)
  const opacity = lit === false ? 0.12 : 1

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        markerEnd={markerEnd}
        style={{
          stroke: data?.wire === 'data' ? dataTypeColor[data.type] : flowColor,
          strokeWidth: (isFlow ? 2 : 1.5) + (lit ? 1 : 0),
          strokeDasharray: hop ? '6 5' : undefined,
          opacity,
        }}
      />
      {hop && isFlow && (
        <EdgeLabelRenderer>
          <div className="hop" style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`, opacity }}>
            {hop}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}
