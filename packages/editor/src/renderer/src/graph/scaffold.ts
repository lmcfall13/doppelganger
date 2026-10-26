import type { XYPosition } from '@xyflow/react'

import { createNode } from './catalog'
import type { Pin } from './rules'
import type { Section } from './schema'
import { dataInHandle, dataOutHandle, EXEC_IN, execOutHandle } from './schema'

const NODE_WIDTH = 270

/**
 * The custom scaffold made by dragging a wire from a pin onto empty canvas. It gets the
 * matching pin on the other side: an output dragged out gives the new node an input, and an
 * input dragged out gives it an output. Returns the node and its handle to wire to.
 */
export function scaffoldFrom(pin: Pin, fromOutput: boolean, drop: XYPosition, sectionOf: (p: XYPosition) => Section) {
  // Dragging from an input means the new node feeds it, so it sits left of the drop point.
  const position = fromOutput ? drop : { x: drop.x - NODE_WIDTH, y: drop.y }
  const node = createNode('custom', position, sectionOf(position))
  if (pin.wire === 'exec') return { node, handle: fromOutput ? EXEC_IN : execOutHandle('then') }

  const value = { id: 'value', label: pin.type, type: pin.type }
  const pins = node.data.pins!
  if (fromOutput) pins.inputs = [value]
  else pins.outputs = [value]
  return { node, handle: fromOutput ? dataInHandle('value') : dataOutHandle('value') }
}
