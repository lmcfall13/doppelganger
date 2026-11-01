import { useState, type ReactNode } from 'react';
import { StackOverview } from './StackOverview';
import { useGraph, type Connection } from './useGraph';
import { ChatPanel } from './workstation/chat/ChatPanel';
import { Composer } from './workstation/composer/Composer';
import { Icon } from './workstation/icons';
import { Workstation, type WorkstationLayout } from './workstation/Workstation';

type Tab = 'stack' | 'workstation';

export function App() {
  const { graph, connection, updatedAt } = useGraph();
  // No tab yet: the page opens on the Composer, and the tabs appear once it hands off.
  const [tab, setTab] = useState<Tab | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [layout, setLayout] = useState<WorkstationLayout>({ app: true, graph: true, dock: true });
  const toggle = (pane: keyof WorkstationLayout) => setLayout(l => ({ ...l, [pane]: !l[pane] }));
  // The last open pane can't be closed, or the Workstation would be empty.
  const isLast = (pane: keyof WorkstationLayout) =>
    layout[pane] && Object.values(layout).filter(Boolean).length === 1;

  return (
    <div className="app">
      <header className="topbar">
        <span className="wordmark">Doppelgänger</span>
        {tab !== null ? (
          <nav className="tabs" aria-label="Views">
            <TabButton current={tab === 'stack'} onClick={() => setTab('stack')}>
              Stack Overview
            </TabButton>
            <TabButton current={tab === 'workstation'} onClick={() => setTab('workstation')}>
              Workstation
            </TabButton>
          </nav>
        ) : null}
        {/* {tab !== null ? <Status connection={connection} updatedAt={updatedAt} root={graph?.root} /> : null} */}
        {tab !== null ? (
          <div className="topbar-actions">
            {tab === 'workstation' ? (
              <>
                <PaneToggle on={layout.app} last={isLast('app')} label="app preview" onClick={() => toggle('app')}>
                  <Icon.panelLeft />
                </PaneToggle>
                <PaneToggle on={layout.graph} last={isLast('graph')} label="graph" onClick={() => toggle('graph')}>
                  <Icon.graph />
                </PaneToggle>
                <PaneToggle on={layout.dock} last={isLast('dock')} label="bottom panel" onClick={() => toggle('dock')}>
                  <Icon.panelBottom />
                </PaneToggle>
              </>
            ) : null}
            <button
              type="button"
              className={`pane-toggle chat-toggle${chatOpen ? ' is-on' : ''}`}
              aria-pressed={chatOpen}
              aria-label={chatOpen ? 'Close chat' : 'Edit with chat'}
              data-tip={chatOpen ? 'Close chat' : 'Edit with chat'}
              onClick={() => setChatOpen(o => !o)}
            >
              <Icon.chat />
            </button>
            <button
              type="button"
              className="exit"
              onClick={() => {
                setChatOpen(false);
                setTab(null);
              }}
            >
              Exit
            </button>
          </div>
        ) : null}
      </header>
      <div className="app-body">
        <main className="main">
          {tab === null ? (
            <Composer graph={graph} onDone={() => setTab('workstation')} onOpenExisting={() => setTab('stack')} />
          ) : !graph ? (
            <Waiting connection={connection} />
          ) : tab === 'stack' ? (
            <StackOverview graph={graph} />
          ) : (
            <Workstation
              graph={graph}
              layout={layout}
              onCloseDock={isLast('dock') ? undefined : () => toggle('dock')}
            />
          )}
        </main>
        {tab !== null && chatOpen ? <ChatPanel onClose={() => setChatOpen(false)} /> : null}
      </div>
    </div>
  );
}

function TabButton(props: { current: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      className={`tab${props.current ? ' is-current' : ''}`}
      aria-current={props.current ? 'page' : undefined}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function PaneToggle(props: { on: boolean; last: boolean; label: string; onClick: () => void; children: ReactNode }) {
  const title = `${props.on ? 'Hide' : 'Show'} ${props.label}`;
  return (
    <button
      type="button"
      className={`pane-toggle${props.on ? ' is-on' : ''}`}
      aria-pressed={props.on}
      aria-label={title}
      data-tip={props.last ? `The ${props.label} is the only pane open` : title}
      disabled={props.last}
      onClick={props.onClick}
    >
      {props.children}
    </button>
  );
}

function Status(props: { connection: Connection; updatedAt: Date | null; root?: string }) {
  const text = { connecting: 'Connecting', live: 'Live', reconnecting: 'Reconnecting' }[props.connection];
  return (
    <div className="status" role="status">
      {props.root ? <code className="status-root">{props.root}</code> : null}
      <span className={`status-dot is-${props.connection}`} aria-hidden="true" />
      <span>{text}</span>
      {props.updatedAt ? <span className="status-time">updated {props.updatedAt.toLocaleTimeString()}</span> : null}
    </div>
  );
}

function Waiting({ connection }: { connection: Connection }) {
  return (
    <div className="waiting">
      <h1>Waiting for the graph server</h1>
      <p>
        {connection === 'connecting' ? 'Connecting to port 4000.' : 'The graph server is not answering.'} Start it
        from the repo root with <code>npm run dg</code>. This page connects by itself once it is up.
      </p>
    </div>
  );
}
