import { useState, type ReactNode } from 'react';
import { StackOverview } from './StackOverview';
import { useGraph, type Connection } from './useGraph';
import { Composer } from './workstation/composer/Composer';
import { Workstation } from './workstation/Workstation';

type Tab = 'stack' | 'workstation';

export function App() {
  const { graph, connection, updatedAt } = useGraph();
  const [tab, setTab] = useState<Tab>('stack');
  const [composed, setComposed] = useState(false);
  return (
    <div className="app">
      <header className="topbar">
        <span className="wordmark">Doppelgänger</span>
        <nav className="tabs" aria-label="Views">
          <TabButton current={tab === 'stack'} onClick={() => setTab('stack')}>
            Stack Overview
          </TabButton>
          <TabButton current={tab === 'workstation'} onClick={() => setTab('workstation')}>
            Workstation
          </TabButton>
        </nav>
        <Status connection={connection} updatedAt={updatedAt} root={graph?.root} />
      </header>
      <main className="main">
        {!graph ? (
          <Waiting connection={connection} />
        ) : tab === 'stack' ? (
          <StackOverview graph={graph} />
        ) : composed ? (
          <Workstation graph={graph} />
        ) : (
          <Composer graph={graph} onDone={() => setComposed(true)} />
        )}
      </main>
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
