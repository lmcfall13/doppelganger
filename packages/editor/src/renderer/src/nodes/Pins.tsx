import { Handle, Position, useNodeConnections } from '@xyflow/react'
import type { CSSProperties } from 'react'

import type { DataType } from '../graph/schema'
import { dataTypeColor } from '../graph/theme'

type PinProps = { side: 'in' | 'out'; handleId: string; label?: string }

/** Hollow until wired, then filled, so an unwired pin stands out. */
function useWired(side: PinProps['side'], handleId: string): boolean {
  return useNodeConnections({ handleType: side === 'in' ? 'target' : 'source', handleId }).length > 0
}

function handleProps(side: PinProps['side'], handleId: string) {
  return {
    type: side === 'in' ? ('target' as const) : ('source' as const),
    position: side === 'in' ? Position.Left : Position.Right,
    id: handleId,
  }
}

/** Control flow: what runs next. Larger than a data pin, with a chevron for direction. */
export function FlowPin({ side, handleId, label }: PinProps) {
  const wired = useWired(side, handleId)
  return (
    <>
      <Handle {...handleProps(side, handleId)} className={`pin pin--flow${wired ? ' is-wired' : ''}`}>
        <svg viewBox="0 0 10 10" width="8" height="8" aria-hidden>
          <path d="M3.5 1.5 7 5 3.5 8.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </Handle>
      {label && <span className="pin-label">{label}</span>}
    </>
  )
}

/** A typed value. Its color is its type. */
export function DataPin({ side, handleId, label, type }: PinProps & { type: DataType }) {
  const wired = useWired(side, handleId)
  return (
    <>
      <Handle
        {...handleProps(side, handleId)}
        className={`pin pin--data${wired ? ' is-wired' : ''}`}
        style={{ '--pin': dataTypeColor[type] } as CSSProperties}
      />
      {label && <span className="pin-label">{label}</span>}
    </>
  )
}
