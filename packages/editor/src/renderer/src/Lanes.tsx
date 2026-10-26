import { useNodes, ViewportPortal } from '@xyflow/react'
import { type CSSProperties, useMemo } from 'react'

import { boxesOf, laneShapes, shapesBounds } from './graph/layout'
import type { GraphNode } from './graph/schema'
import { sectionColor, sectionHint, sectionLabel } from './graph/theme'

/**
 * The App, Server and Database sections, drawn under the graph. They are recomputed from the
 * nodes on every change, so a lane follows its nodes while they are dragged.
 */
export function Lanes() {
  const nodes = useNodes<GraphNode>()
  const shapes = useMemo(() => laneShapes(boxesOf(nodes)), [nodes])
  const b = shapesBounds(shapes)

  return (
    <ViewportPortal>
      <svg
        className="lanes"
        width={b.width}
        height={b.height}
        viewBox={`${b.x} ${b.y} ${b.width} ${b.height}`}
        style={{ transform: `translate(${b.x}px, ${b.y}px)` }}
        aria-hidden
      >
        {shapes.map((s) => (
          <path key={s.section} className="lane" d={s.path} style={{ '--section': sectionColor[s.section] } as CSSProperties} />
        ))}
      </svg>
      {shapes.map((s) => (
        <div
          key={s.section}
          className="lane__label"
          style={{ transform: `translate(${s.label.x}px, ${s.label.y}px)`, '--section': sectionColor[s.section] } as CSSProperties}
        >
          <strong>{sectionLabel[s.section]}</strong>
          <span>{sectionHint[s.section]}</span>
        </div>
      ))}
    </ViewportPortal>
  )
}
