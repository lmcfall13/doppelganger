import type { NodeProps } from '@xyflow/react'
import { useContext } from 'react'

import { TraceContext } from '../graph/context'
import type { ScreenElement, ScreenFlowNode } from '../graph/schema'
import { dataInHandle, dataOutHandle, EXEC_IN, execOutHandle } from '../graph/schema'
import { traceLook } from '../graph/trace'
import { Icon } from './icons'
import { DataPin, FlowPin } from './Pins'

/**
 * A screen in one state, drawn as a bare-bones phone. Its interactive elements carry the
 * pins, so a button wires straight to what it runs. Clicking an element traces its flow.
 * Flows that end on this state come in at the top-left pin.
 */
export function ScreenNode({ id, data, selected }: NodeProps<ScreenFlowNode>) {
  const { trace, startTrace } = useContext(TraceContext)
  const tracing = trace?.start.nodeId === id ? trace.start.handleId : undefined
  const dialog = data.elements.find((el) => el.kind === 'dialog')

  return (
    <div className={['screen', selected && 'is-selected', traceLook(trace, id)].filter(Boolean).join(' ')}>
      <div className="screen__top">
        <FlowPin side="in" handleId={EXEC_IN} />
        <span className="card__icon">
          <Icon name="screen" size={20} />
        </span>
        <span className="screen__title">{data.title}</span>
        {data.state && <span className="screen__state">{data.state}</span>}
      </div>
      <div className="phone">
        {data.elements
          .filter((el) => el.kind !== 'dialog')
          .map((el) => (
            <Element
              key={el.id}
              el={el}
              tracing={tracing}
              onTrace={(handleId) => startTrace({ nodeId: id, handleId })}
            />
          ))}
        {dialog && (
          <div className="phone__overlay">
            <div className="phone__dialog">
              <strong>{dialog.label}</strong>
              <span className="phone__button">OK</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

type ElementProps = { el: ScreenElement; tracing?: string; onTrace: (handleId: string) => void }

function Element({ el, tracing, onTrace }: ElementProps) {
  const traceable = (handleId: string) => ({
    className: `el el--${el.kind} is-traceable${tracing === handleId ? ' is-tracing' : ''}`,
    title: `See what ${el.label} runs`,
    onClick: () => onTrace(handleId),
  })

  switch (el.kind) {
    case 'heading':
      return <div className="el el--heading">{el.label}</div>
    case 'text':
      return <div className="el el--text">{el.label}</div>
    case 'input':
      return (
        <div {...traceable(dataOutHandle(el.id))}>
          <span className="phone__field">{el.placeholder ?? el.label}</span>
          <DataPin side="out" handleId={dataOutHandle(el.id)} type="string" />
        </div>
      )
    case 'button':
      return (
        <div {...traceable(execOutHandle(el.id))}>
          <span className="phone__button">{el.label}</span>
          <FlowPin side="out" handleId={execOutHandle(el.id)} />
        </div>
      )
    case 'list':
      return (
        <div {...traceable(dataOutHandle(el.id))}>
          <DataPin side="in" handleId={dataInHandle(el.id)} type="list" />
          {el.items?.map((item) => (
            <div className="phone__row" key={item}>
              <span className="phone__check" />
              {item}
            </div>
          ))}
          <DataPin side="out" handleId={dataOutHandle(el.id)} type="list" />
        </div>
      )
    default:
      return null
  }
}
