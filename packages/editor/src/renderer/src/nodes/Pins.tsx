import { Handle, Position, useNodeConnections } from '@xyflow/react'
import type { ReactNode } from 'react'

import type { DataType } from '../graph/schema'
import { dataTypeColor, execColor } from '../graph/theme'

type PinProps = { side: 'in' | 'out'; handleId: string; label?: string }

/** Hollow until wired, then filled, so unwired pins stand out (Blueprints does the same). */
function useWired(side: PinProps['side'], handleId: string): boolean {
  return useNodeConnections({ handleType: side === 'in' ? 'target' : 'source', handleId }).length > 0
}

function PinCell({ side, handleId, label, className, children }: PinProps & { className: string; children: ReactNode }) {
  return (
    <div className={`pin-cell pin-cell--${side}`}>
      <Handle
        type={side === 'in' ? 'target' : 'source'}
        position={side === 'in' ? Position.Left : Position.Right}
        id={handleId}
        className={`pin ${className}`}
      >
        {children}
      </Handle>
      {label && <span className="pin-label">{label}</span>}
    </div>
  )
}

/** Control flow. Larger than a data pin and drawn as an arrow, like a Blueprints exec pin. */
export function ExecPin(props: PinProps) {
  const wired = useWired(props.side, props.handleId)
  return (
    <PinCell {...props} className="pin--exec">
      <svg viewBox="0 0 16 18" width="16" height="18" aria-hidden>
        <path
          d="M1.5 1.5 H8.5 L14.5 9 L8.5 16.5 H1.5 Z"
          fill={wired ? execColor : 'none'}
          stroke={execColor}
          strokeWidth="1.8"
          strokeLinejoin="round"
        />
      </svg>
    </PinCell>
  )
}

/** A typed value. Its color is its type. */
export function DataPin(props: PinProps & { type: DataType }) {
  const wired = useWired(props.side, props.handleId)
  const color = dataTypeColor[props.type]
  return (
    <PinCell {...props} className="pin--data">
      <svg viewBox="0 0 14 14" width="14" height="14" aria-hidden>
        <circle cx="7" cy="7" r="5.5" fill={wired ? color : 'none'} stroke={color} strokeWidth="2" />
      </svg>
    </PinCell>
  )
}
