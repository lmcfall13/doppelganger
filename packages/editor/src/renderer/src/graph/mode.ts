import { createContext } from 'react'

import type { GraphMode } from './schema'

/** The graph's mode, read by nodes to say who builds a scaffold. */
export const ModeContext = createContext<GraphMode>('prototype')
