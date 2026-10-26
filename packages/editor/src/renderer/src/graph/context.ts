import { createContext } from 'react'

import type { GraphMode } from './schema'
import type { Trace, TraceStart } from './trace'

/** The graph's mode, read by nodes to say who builds a scaffold. */
export const ModeContext = createContext<GraphMode>('prototype')

/** The flow being traced, if any, and a way for a node to start a trace from one of its pins. */
export const TraceContext = createContext<{ trace: Trace | null; startTrace: (start: TraceStart) => void }>({
  trace: null,
  startTrace: () => {},
})
