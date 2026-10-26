import { ReactFlowProvider } from '@xyflow/react'
import { useState } from 'react'

import { ModeContext } from './graph/context'
import type { Layout } from './graph/layout'
import type { DataType, GraphMode } from './graph/schema'
import { dataTypeColor } from './graph/theme'
import { Editor } from './Editor'

type View = Layout | 'both'

function Segmented<T extends string>(props: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div className="segmented" role="radiogroup" aria-label={props.label}>
      {props.options.map(([value, text]) => (
        <button key={value} role="radio" aria-checked={props.value === value} onClick={() => props.onChange(value)}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function App() {
  const [mode, setMode] = useState<GraphMode>('prototype')
  const [view, setView] = useState<View>('both')
  const panes: Layout[] = view === 'both' ? ['rows', 'columns'] : [view]

  return (
    <ModeContext.Provider value={mode}>
      <div className="app">
        <header className="topbar">
          <strong className="topbar__name">Doppelgänger</strong>
          <Segmented
            label="Layout"
            value={view}
            options={[
              ['rows', 'Rows'],
              ['columns', 'Columns'],
              ['both', 'Side by side'],
            ]}
            onChange={setView}
          />
          <Segmented
            label="Mode"
            value={mode}
            options={[
              ['prototype', 'Prototype'],
              ['production', 'Production'],
            ]}
            onChange={setMode}
          />
          <span className="topbar__hint">Click a button or field on a screen to see what it runs</span>
          <div className="legend">
            {(Object.entries(dataTypeColor) as [DataType, string][]).map(([type, color]) => (
              <span key={type}>
                <i style={{ background: color }} />
                {type}
              </span>
            ))}
          </div>
        </header>
        <main className="panes">
          {panes.map((layout) => (
            <ReactFlowProvider key={layout}>
              <Editor initialLayout={layout} onModeChange={setMode} />
            </ReactFlowProvider>
          ))}
        </main>
      </div>
    </ModeContext.Provider>
  )
}
