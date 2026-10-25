import { StackOverview } from './StackOverview';
import { useGraph, type Connection } from './useGraph';

export function App() {
  const { graph, connection, updatedAt } = useGraph();
  return (
    <div className="app">
      <header className="topbar">
        <span className="wordmark">Doppelgänger</span>
        <nav className="tabs" aria-label="Views">
          <button type="button" className="tab is-current" aria-current="page">
            Stack Overview
          </button>
          <button type="button" className="tab" disabled title="Not built yet">
            Workstation
          </button>
        </nav>
        <Status connection={connection} updatedAt={updatedAt} root={graph?.root} />
      </header>
      <main className="main">{graph ? <StackOverview graph={graph} /> : <Waiting connection={connection} />}</main>
    </div>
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
