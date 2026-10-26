import type { CSSProperties } from 'react'

import { paletteGroups } from './graph/catalog'
import type { NodeDefId } from './graph/schema'
import { familyColor, sectionColor, sectionLabel } from './graph/theme'
import { Icon } from './nodes/icons'

/** The drag-and-drop type a palette item carries onto the canvas. */
export const PALETTE_MIME = 'application/x-doppelganger-node'

/** Every node in the catalog, by section. Drag one onto the canvas, or click to add it. */
export function Palette({ onAdd }: { onAdd: (defId: NodeDefId) => void }) {
  return (
    <aside className="palette" aria-label="Nodes">
      {paletteGroups.map(({ section, defs }) => (
        <section key={section ?? 'any'}>
          <h3 style={section ? { color: sectionColor[section] } : undefined}>
            {section ? sectionLabel[section] : 'Anywhere'}
          </h3>
          {defs.map((def) => (
            <button
              key={def.id}
              className="palette__item"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(PALETTE_MIME, def.id)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onClick={() => onAdd(def.id)}
              style={{ '--kind': familyColor[def.family] } as CSSProperties}
            >
              <span className="palette__icon">
                <Icon name={def.icon} size={16} />
              </span>
              <span className="palette__text">
                <strong>{def.name}</strong>
                <small>{def.description}</small>
              </span>
            </button>
          ))}
        </section>
      ))}
    </aside>
  )
}
