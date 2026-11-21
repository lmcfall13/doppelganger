import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { appsApi, useApps, type AppInfo, type Screen } from './apps';
import { BuildView } from './builder/BuildView';
import { StackOverview } from './StackOverview';
import { useGraph, type Connection } from './useGraph';
import { subscribe } from './workstation/bus';
import { ChatPanel } from './workstation/chat/ChatPanel';
import { Composer } from './workstation/composer/Composer';
import type { UnbuiltTarget } from './workstation/inspect';
import { Icon } from './workstation/icons';
import { clamp, Splitter, useStoredSize } from './workstation/Splitter';
import { Workstation, type WorkstationLayout } from './workstation/Workstation';

type Tab = 'start' | 'build' | 'stack' | 'workstation';

export function App() {
  const { graph, connection, updatedAt } = useGraph();
  const apps = useApps();
  const [tab, setTab] = useState<Tab>('start');
  const [opening, setOpening] = useState<string | null>(null);
  // A button picked in the Workstation to start building: Build opens its screen's logic graph.
  const [startAt, setStartAt] = useState<UnbuiltTarget | null>(null);
  // A screen double-clicked on Build: the Workstation shows the code behind it.
  const [screenFocus, setScreenFocus] = useState<Screen | null>(null);
  // The screen selected on Build: the Workstation opens on it.
  const [buildSelected, setBuildSelected] = useState<string | null>(null);
  const [workstationOpened, setWorkstationOpened] = useState(false);
  useEffect(() => {
    if (tab === 'workstation') setWorkstationOpened(true);
  }, [tab]);
  useEffect(() => {
    setScreenFocus(null);
    setBuildSelected(null);
  }, [apps.state?.active]);
  const activeApp = apps.state?.apps.find(app => app.slug === apps.state?.active) ?? null;
  // The Workstation reads whichever app is open. Build is for apps made here, and the
  // Stack Overview only for an app with a server graph.
  const built = activeApp?.kind === 'built';
  // A built app's screens, so the Workstation can tell a button that opens a missing one.
  const [screens, setScreens] = useState<Screen[]>([]);
  const screenNames = useMemo(() => screens.map(s => s.name), [screens]);
  useEffect(() => {
    if (!built || !activeApp) return;
    let alive = true;
    const read = () =>
      appsApi.screens(activeApp.slug).then(
        map => alive && setScreens(current => (JSON.stringify(current) === JSON.stringify(map.screens) ? current : map.screens)),
        () => undefined,
      );
    void read();
    const timer = setInterval(read, 3000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [built, activeApp?.slug]);
  /**
   * Opens the Workstation on a screen: the one selected on Build, else the one it had, else the
   * first. The same screen as last time keeps the Workstation as it was left; another one opens
   * showing the code behind every button on it.
   */
  const enterWorkstation = () => {
    if (built) {
      const target = screens.find(s => s.name === buildSelected) ?? screens.find(s => s.name === screenFocus?.name) ?? screens[0] ?? null;
      setScreenFocus(current => (current?.name === target?.name ? current : target));
    }
    setTab('workstation');
  };
  const tabFor = (app: AppInfo): Tab => (app.kind === 'built' ? 'build' : 'workstation');
  const open = (app: AppInfo) => {
    setOpening(app.name);
    appsApi
      .open(app.slug)
      .then(() => apps.refresh())
      .then(() => setTab(tabFor(app)))
      .catch((e: Error) => window.alert(e.message))
      .finally(() => setOpening(null));
  };
  // The agent panel starts open, at the width it was last dragged to.
  const [chatOpen, setChatOpen] = useState(true);
  const [chatWidth, setChatWidth] = useStoredSize('dg.chatWidth', 420);

  const [layout, setLayout] = useState<WorkstationLayout>({ app: true, graph: true, dock: true });
  const toggle = (pane: keyof WorkstationLayout) => setLayout(l => ({ ...l, [pane]: !l[pane] }));
  // The last open pane can't be closed, or the Workstation would be empty.
  const isLast = (pane: keyof WorkstationLayout) =>
    layout[pane] && Object.values(layout).filter(Boolean).length === 1;

  useEffect(() => {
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

  // Approving a proposal sends the agent a message: show the panel, so its work is seen.
  useEffect(() => subscribe('approved', () => setChatOpen(true)), []);

  return (
    <div className="app">
      <header className="topbar">
        <span className="wordmark">Doppelgänger</span>
        <nav className="tabs" aria-label="Views">
          <TabButton current={tab === 'start'} onClick={() => setTab('start')}>
            New app
          </TabButton>
          {built ? (
            <TabButton current={tab === 'build'} onClick={() => setTab('build')}>
              Build
            </TabButton>
          ) : null}
          <TabButton current={tab === 'workstation'} onClick={enterWorkstation}>
            Workstation
          </TabButton>
          {built ? null : (
            <TabButton current={tab === 'stack'} onClick={() => setTab('stack')}>
              Stack Overview
            </TabButton>
          )}
        </nav>
        <Status connection={connection} updatedAt={updatedAt} root={opening ? `opening ${opening}…` : activeApp?.root ?? graph?.root} />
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
        </div>
      </header>
      <div className="app-body">
        <main className="main">
          {tab === 'start' ? (
            <Composer
              apps={apps.state}
              onOpen={open}
              onBuilt={() => void apps.refresh().then(() => setTab('build'))}
            />
          ) : tab === 'build' ? (
            activeApp && built ? <BuildView
                app={activeApp}
                ready={apps.state?.ready ?? false}
                agent={apps.state?.agent ?? null}
                start={startAt}
                onStarted={() => setStartAt(null)}
                onOpenScreen={screen => {
                  setScreenFocus(screen);
                  setTab('workstation');
                }}
                onSelectScreen={setBuildSelected}
              /> : <Waiting connection={connection} />
          ) : tab === 'stack' ? (
            graph ? <StackOverview graph={graph} /> : <Waiting connection={connection} />
          ) : !graph ? (
            <Waiting connection={connection} />
          ) : null}
          {/* The Workstation stays loaded once opened, so coming back on the same screen finds it as it was left. */}
          {graph && workstationOpened ? (
            <div style={{ display: tab === 'workstation' ? 'contents' : 'none' }}>
            <Workstation
              key={activeApp?.slug ?? 'none'}
              active={tab === 'workstation'}
              screenNames={built ? screenNames : undefined}
              screen={screenFocus}
              onCloseScreen={() => setScreenFocus(null)}
              alwaysInspect={built}
              screens={built ? screens : undefined}
              onPickScreen={name => setScreenFocus(screens.find(s => s.name === name) ?? null)}
              onStartBuilding={
                built && activeApp
                  ? target => {
                      // A button that opens a missing screen starts by creating that screen.
                      const ready = target.missingScreen ? appsApi.addScreen(activeApp.slug, target.missingScreen).then(() => undefined) : Promise.resolve();
                      ready.then(
                        () => {
                          setStartAt(target.missingScreen ? { ...target, screen: target.missingScreen, text: '' } : target);
                          setTab('build');
                        },
                        (e: Error) => window.alert(e.message),
                      );
                    }
                  : undefined
              }
              graph={graph}
              layout={layout}
            />
            </div>
          ) : null}
        </main>
        {chatOpen ? (
          <>
            <Splitter
              orientation="vertical"
              className="chat-splitter"
              label="Drag to resize the agent panel"
              onResize={(deltaX) => setChatWidth((width) => clamp(width - deltaX, CHAT_MIN, window.innerWidth - MAIN_MIN))}
            />
            <ChatPanel onClose={() => setChatOpen(false)} graph={graph} width={clamp(chatWidth, CHAT_MIN, window.innerWidth - MAIN_MIN)} />
          </>
        ) : null}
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

/** The agent panel's narrowest width, and the least the page beside it keeps. */
const CHAT_MIN = 300;
const MAIN_MIN = 640;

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
