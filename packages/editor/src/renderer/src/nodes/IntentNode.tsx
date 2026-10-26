import { type NodeProps, useReactFlow } from '@xyflow/react'
import { type CSSProperties, type ReactNode, useContext } from 'react'

import { ModeContext } from '../graph/mode'
import type { GraphEdge, IntentFlowNode } from '../graph/schema'
import { dataInHandle, dataOutHandle, EXEC_IN, execOutHandle } from '../graph/schema'
import { nodeKindColor, nodeKindLabel } from '../graph/theme'
import { DataPin, ExecPin } from './Pins'

/**
 * One node in the graph. Exec pins take the top rows on each side, data pins the rows under
 * them, so control flow reads along the top of the graph as in Blueprints.
 */
export function IntentNode({ id, data, selected }: NodeProps<IntentFlowNode>) {
  const { updateNodeData } = useReactFlow<IntentFlowNode, GraphEdge>()
  const mode = useContext(ModeContext)

  const left: ReactNode[] = [
    ...(data.execIn ? [<ExecPin key={EXEC_IN} side="in" handleId={EXEC_IN} label={data.execIn.label} />] : []),
    ...data.inputs.map((p) => <DataPin key={p.id} side="in" handleId={dataInHandle(p.id)} label={p.label} type={p.type} />),
  ]
  const right: ReactNode[] = [
    ...data.execOut.map((p) => <ExecPin key={p.id} side="out" handleId={execOutHandle(p.id)} label={p.label} />),
    ...data.outputs.map((p) => <DataPin key={p.id} side="out" handleId={dataOutHandle(p.id)} label={p.label} type={p.type} />),
  ]
  const rows = Array.from({ length: Math.max(left.length, right.length) }, (_, i) => (
    <div className="pin-row" key={i}>
      {left[i] ?? <span />}
      {right[i] ?? <span />}
    </div>
  ))

  const classes = ['intent-node', `intent-node--${data.status}`, selected && 'is-selected'].filter(Boolean)
  return (
    <div className={classes.join(' ')} style={{ '--kind': nodeKindColor[data.kind] } as CSSProperties}>
      <header className="intent-node__header">
        <span className="intent-node__kind">{nodeKindLabel[data.kind]}</span>
        <input
          className="intent-node__title nodrag"
          value={data.title}
          aria-label="Node title"
          onChange={(e) => updateNodeData(id, { title: e.target.value })}
        />
        <input
          className="intent-node__intent nodrag"
          value={data.intent}
          placeholder="What should this do?"
          aria-label="Node intent"
          onChange={(e) => updateNodeData(id, { intent: e.target.value })}
        />
      </header>
      {rows.length > 0 && <div className="intent-node__pins">{rows}</div>}
      {data.status === 'scaffold' && (
        <footer className="intent-node__scaffold">
          Scaffold · {mode === 'prototype' ? 'the agent builds this' : 'you build this'}
        </footer>
      )}
    </div>
  )
}
