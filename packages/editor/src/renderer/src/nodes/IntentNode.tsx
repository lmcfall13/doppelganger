import { type NodeProps, useReactFlow } from '@xyflow/react'
import { type CSSProperties, type ReactNode, useContext } from 'react'

import { ModeContext, TraceContext } from '../graph/context'
import type { GraphEdge, GraphNode, IntentFlowNode } from '../graph/schema'
import { dataInHandle, dataOutHandle, EXEC_IN, execOutHandle } from '../graph/schema'
import { nodeKindColor, nodeKindLabel } from '../graph/theme'
import { traceLook } from '../graph/trace'
import { Icon } from './icons'
import { DataPin, FlowPin } from './Pins'

/**
 * A logic node, drawn as a card. Flow pins sit on the top row: in on the left, out on the
 * right. A branch's labeled outputs and the data pins take the rows below.
 */
export function IntentNode({ id, data, selected }: NodeProps<IntentFlowNode>) {
  const { updateNodeData } = useReactFlow<GraphNode, GraphEdge>()
  const mode = useContext(ModeContext)
  const { trace } = useContext(TraceContext)

  const topOut = data.execOut.length === 1 && !data.execOut[0].label ? data.execOut[0] : null
  const left: ReactNode[] = data.inputs.map((p) => (
    <DataPin key={p.id} side="in" handleId={dataInHandle(p.id)} label={p.label} type={p.type} />
  ))
  const right: ReactNode[] = [
    ...(topOut ? [] : data.execOut).map((p) => <FlowPin key={p.id} side="out" handleId={execOutHandle(p.id)} label={p.label} />),
    ...data.outputs.map((p) => <DataPin key={p.id} side="out" handleId={dataOutHandle(p.id)} label={p.label} type={p.type} />),
  ]
  const rows = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => (
    <div className="pin-row" key={i}>
      <div className="pin-row__in">{left[i]}</div>
      <div className="pin-row__out">{right[i]}</div>
    </div>
  ))

  const classes = ['card', `card--${data.status}`, selected && 'is-selected', traceLook(trace, id)]
  return (
    <div className={classes.filter(Boolean).join(' ')} style={{ '--kind': nodeKindColor[data.kind] } as CSSProperties}>
      <div className="card__top">
        {data.execIn && <FlowPin side="in" handleId={EXEC_IN} />}
        <span className="card__chip">
          <Icon name={data.kind} />
        </span>
        <span className="card__kind">{nodeKindLabel[data.kind]}</span>
        {topOut && <FlowPin side="out" handleId={execOutHandle(topOut.id)} />}
      </div>
      <div className="card__text">
        <input
          className="card__title nodrag"
          value={data.title}
          aria-label="Node title"
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        <input
          className="card__intent nodrag"
          value={data.intent}
          placeholder="What should this do?"
          aria-label="Node intent"
          onChange={(e) => updateNodeData(id, { intent: e.target.value })}
        />
      </div>
      {rows.length > 0 && <div className="card__pins">{rows}</div>}
      {data.fields && (
        <ul className="card__fields">
          {data.fields.map((f) => (
            <li key={f.name}>
              <span>{f.name}</span>
              <span className="card__type">{f.type}</span>
            </li>
          ))}
        </ul>
      )}
      {data.status === 'scaffold' && (
        <footer className="card__scaffold">
          Scaffold · {mode === 'prototype' ? 'the agent builds this' : 'you build this'}
        </footer>
      )}
    </div>
  )
}
