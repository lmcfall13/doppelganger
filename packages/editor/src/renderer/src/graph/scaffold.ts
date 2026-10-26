import type { XYPosition } from '@xyflow/react'

import { type Layout, sectionAt } from './layout'
import type { Pin } from './rules'
import type { IntentFlowNode, IntentNodeData } from './schema'
import { dataInHandle, dataOutHandle, EXEC_IN, execOutHandle } from './schema'

const NODE_WIDTH = 240

/** A blank scaffold: placed by the user, with no code under it yet. Its lane sets its section. */
export function blankScaffold(layout: Layout, position: XYPosition): IntentFlowNode {
  const data: IntentNodeData = {
    kind: 'logic',
    section: sectionAt(layout, position),
    title: 'New node',
    intent: '',
    status: 'scaffold',
    execIn: { id: 'run' },
    execOut: [{ id: 'then' }],
    inputs: [],
    outputs: [],
  }
  return { id: crypto.randomUUID(), type: 'intent', position, data }
}

/**
 * The scaffold made by dragging a wire from a pin onto empty canvas. It gets the matching pin
 * on the other side: an output dragged out gives the new node an input, and an input dragged
 * out gives it an output. Returns the node and its handle to wire to.
 */
export function scaffoldFrom(layout: Layout, pin: Pin, fromOutput: boolean, drop: XYPosition) {
  // Dragging from an input means the new node feeds it, so it sits left of the drop point.
  const node = blankScaffold(layout, fromOutput ? drop : { x: drop.x - NODE_WIDTH, y: drop.y })
  if (pin.wire === 'exec') return { node, handle: fromOutput ? EXEC_IN : execOutHandle('then') }

  const value = { id: 'value', label: pin.type, type: pin.type }
  if (fromOutput) node.data.inputs = [value]
  else node.data.outputs = [value]
  return { node, handle: fromOutput ? dataInHandle('value') : dataOutHandle('value') }
}
