import { type NodeProps, useReactFlow } from '@xyflow/react'
import { type CSSProperties, type ReactNode, useContext } from 'react'

import { catalog, pinsFor } from '../graph/catalog'
import { ModeContext, TraceContext } from '../graph/context'
import { handleIds } from '../graph/rules'
import type { GraphEdge, GraphNode, IntentFlowNode } from '../graph/schema'
import { dataInHandle, dataOutHandle, EXEC_IN, execOutHandle } from '../graph/schema'
import { familyColor, optionColor } from '../graph/theme'
import { traceLook } from '../graph/trace'
import { Icon } from './icons'
import { DataPin, FlowPin } from './Pins'

/**
 * A catalog node, drawn as a card. The header says what kind of node it is before what it
 * is called: a large icon in its family's color, the kind ("Call server") with its settings
 * as badges (POST), then the title. Flow pins sit on the header row; a branch's labeled
 * outputs and the data pins take the rows below.
 */
export function IntentNode({ id, data, selected }: NodeProps<IntentFlowNode>) {
  const { updateNodeData, setEdges } = useReactFlow<GraphNode, GraphEdge>()
  const mode = useContext(ModeContext)
  const { trace } = useContext(TraceContext)
  const def = catalog[data.def]
  const pins = pinsFor(data)

  const setConfig = (key: string, value: string) => {
    const config = { ...data.config, [key]: value }
    updateNodeData(id, { config })
    // A setting can remove pins (a GET has no payload), and wires to those pins go with them.
    const valid = handleIds(def.pins(config))
    setEdges((eds) =>
      eds.filter(
        (e) => (e.source !== id || valid.has(e.sourceHandle ?? '')) && (e.target !== id || valid.has(e.targetHandle ?? '')),
      ),
    )
  }

  const topOut = pins.execOut.length === 1 && !pins.execOut[0].label ? pins.execOut[0] : null
  const left: ReactNode[] = pins.inputs.map((p) => (
    <DataPin key={p.id} side="in" handleId={dataInHandle(p.id)} label={p.label} type={p.type} />
  ))
  const right: ReactNode[] = [
    ...(topOut ? [] : pins.execOut).map((p) => <FlowPin key={p.id} side="out" handleId={execOutHandle(p.id)} label={p.label} />),
    ...pins.outputs.map((p) => <DataPin key={p.id} side="out" handleId={dataOutHandle(p.id)} label={p.label} type={p.type} />),
  ]
  const rows = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => (
    <div className="pin-row" key={i}>
      <div className="pin-row__in">{left[i]}</div>
      <div className="pin-row__out">{right[i]}</div>
    </div>
  ))

  const classes = ['card', `card--${data.status}`, selected && 'is-selected', traceLook(trace, id)]
  return (
    <div className={classes.filter(Boolean).join(' ')} style={{ '--kind': familyColor[def.family] } as CSSProperties}>
      <div className="card__head">
        {pins.execIn && <FlowPin side="in" handleId={EXEC_IN} />}
        <span className="card__icon">
          <Icon name={def.icon} size={20} />
        </span>
        <div className="card__heading">
          <div className="card__kindrow">
            <span className="card__kind">{def.name}</span>
            {def.config
              .filter((f) => f.options)
              .map((f) => (
                <select
                  key={f.key}
                  className="badge nodrag"
                  aria-label={f.label}
                  value={data.config[f.key]}
                  onChange={(e) => setConfig(f.key, e.target.value)}
                  style={{ '--badge': optionColor[data.config[f.key]] ?? familyColor[def.family] } as CSSProperties}
                >
                  {f.options!.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ))}
          </div>
          <input
            className="card__title nodrag"
            value={data.title}
            aria-label="Node title"
            onChange={(e) => updateNodeData(id, { title: e.target.value })}
          />
        </div>
        {topOut && <FlowPin side="out" handleId={execOutHandle(topOut.id)} />}
      </div>
      <input
        className="card__intent nodrag"
        value={data.intent}
        placeholder="What should this do?"
        aria-label="Node intent"
        onChange={(e) => updateNodeData(id, { intent: e.target.value })}
      />
      {def.config
        .filter((f) => !f.options)
        .map((f) => (
          <label className="card__setting" key={f.key}>
            <span>{f.label}</span>
            <input className="nodrag" value={data.config[f.key] ?? ''} onChange={(e) => setConfig(f.key, e.target.value)} />
          </label>
        ))}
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
