import { useEffect, useState, type ReactNode } from 'react';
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

  useEffect(() => {
    if (tab === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(IS_MAC ? e.metaKey : e.ctrlKey) || e.shiftKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === KEYS.agent) setChatOpen(o => !o);
      else if (tab !== 'workstation') return;
      else if (key === KEYS.app) toggleUnlessLast('app');
      else if (key === KEYS.graph) toggleUnlessLast('graph');
      else if (key === KEYS.dock) toggleUnlessLast('dock');
      else return;
      e.preventDefault();
    };
    const toggleUnlessLast = (pane: keyof WorkstationLayout) =>
      setLayout(l => (l[pane] && Object.values(l).filter(Boolean).length === 1 ? l : { ...l, [pane]: !l[pane] }));
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab]);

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
                <PaneToggle on={layout.app} last={isLast('app')} label="app preview" keyName={KEYS.app} onClick={() => toggle('app')}>
                  <Icon.panelLeft />
                </PaneToggle>
                <PaneToggle on={layout.graph} last={isLast('graph')} label="graph" keyName={KEYS.graph} onClick={() => toggle('graph')}>
                  <Icon.graph />
                </PaneToggle>
                <PaneToggle on={layout.dock} last={isLast('dock')} label="bottom panel" keyName={KEYS.dock} onClick={() => toggle('dock')}>
                  <Icon.panelBottom />
                </PaneToggle>
              </>
            ) : null}
            <button
              type="button"
              className={`pane-toggle chat-toggle${chatOpen ? ' is-on' : ''}`}
              aria-pressed={chatOpen}
              aria-label="Toggle agent"
              aria-keyshortcuts={ariaKeys(KEYS.agent)}
              onClick={() => setChatOpen(o => !o)}
            >
              <Icon.chat />
              <Tip label="Toggle agent" keyName={KEYS.agent} />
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

const IS_MAC = typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform);
// Cursor's keys where the browser lets a page take them; ⌥⌘J would open Chrome's console.
const KEYS = { app: 'b', graph: 'e', dock: 'j', agent: 'i' } as const;
const ariaKeys = (key: string) => `${IS_MAC ? 'Meta' : 'Control'}+${key.toUpperCase()}`;

function Tip({ label, keyName }: { label: string; keyName?: string }) {
  return (
    <span className="tip" role="tooltip">
      {label}
      {keyName ? <kbd>{IS_MAC ? `⌘${keyName.toUpperCase()}` : `Ctrl+${keyName.toUpperCase()}`}</kbd> : null}
    </span>
  );
}

function PaneToggle(props: {
  on: boolean;
  last: boolean;
  label: string;
  keyName: string;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={`pane-toggle${props.on ? ' is-on' : ''}`}
      aria-pressed={props.on}
      aria-label={`Toggle ${props.label}`}
      aria-keyshortcuts={ariaKeys(props.keyName)}
      aria-disabled={props.last}
      onClick={props.last ? undefined : props.onClick}
    >
      {props.children}
      {props.last ? (
        <Tip label={`The ${props.label} is the only pane open`} />
      ) : (
        <Tip label={`Toggle ${props.label}`} keyName={props.keyName} />
      )}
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
