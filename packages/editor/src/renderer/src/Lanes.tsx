import { ViewportPortal } from '@xyflow/react'
import type { CSSProperties } from 'react'

import { type Layout, lanes } from './graph/layout'
import { sectionColor, sectionHint, sectionLabel } from './graph/theme'

/** The App, Server and Database sections, drawn under the graph. */
export function Lanes({ layout }: { layout: Layout }) {
  return (
    <ViewportPortal>
      {lanes[layout].map((l) => (
        <div
          key={l.section}
          className="lane"
          style={
            {
              transform: `translate(${l.x}px, ${l.y}px)`,
              width: l.width,
              height: l.height,
              '--section': sectionColor[l.section],
            } as CSSProperties
          }
        >
          <div className="lane__label">
            <strong>{sectionLabel[l.section]}</strong>
            <span>{sectionHint[l.section]}</span>
          </div>
        </div>
      ))}
    </ViewportPortal>
  )
}
