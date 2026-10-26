import { Panel } from '@xyflow/react'
import { Fragment } from 'react'

import { pinsOf } from './graph/rules'
import type { GraphNode } from './graph/schema'
import { sectionColor, sectionLabel } from './graph/theme'
import type { Trace } from './graph/trace'

type Props = { trace: Trace; nodes: GraphNode[]; onFocus: (nodeId: string) => void; onClose: () => void }

/** The traced flow as numbered steps, with each hop between App, Server and Database marked. */
export function TracePanel({ trace, nodes, onFocus, onClose }: Props) {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const name = (id: string) => {
    const n = byId.get(id)
    if (!n) return id
    return n.type === 'screen' && n.data.state ? `${n.data.title} · ${n.data.state}` : n.data.title
  }
  const section = (id: string) => byId.get(id)?.data.section

  const startNode = byId.get(trace.start.nodeId)
  const pinId = trace.start.handleId?.split(':')[1]
  const pins = startNode && pinsOf(startNode)
  const startPin = pins && [...pins.execOut, ...pins.outputs].find((p) => p.id === pinId)?.label

  return (
    <Panel position="top-right" className="trace">
      <header className="trace__head">
        <span>
          What <strong>{startPin ?? name(trace.start.nodeId)}</strong>
          {startPin && <> on {name(trace.start.nodeId)}</>} runs
        </span>
        <button onClick={onClose} aria-label="Close trace">
          ×
        </button>
      </header>
      {trace.steps.length === 0 && <p className="trace__empty">Nothing runs from here yet.</p>}
      <ol className="trace__steps">
        {trace.steps.map((s, i) => {
          const from = section(s.from)
          const to = section(s.nodeId)
          return (
            <Fragment key={s.nodeId}>
              {from && to && from !== to && (
                <li className="trace__hop">
                  {sectionLabel[from]} → {sectionLabel[to]}
                </li>
              )}
              <li>
                <button className="trace__step" onClick={() => onFocus(s.nodeId)}>
                  <span className="trace__n">{i + 1}</span>
                  <span className="trace__name">
                    {name(s.nodeId)}
                    {s.branch && <em>{s.branch === 'else' ? 'otherwise' : `if ${s.branch}`}</em>}
                  </span>
                  {to && (
                    <span className="trace__section" style={{ color: sectionColor[to] }}>
                      {sectionLabel[to]}
                    </span>
                  )}
                </button>
              </li>
            </Fragment>
          )
        })}
      </ol>
    </Panel>
  )
}
