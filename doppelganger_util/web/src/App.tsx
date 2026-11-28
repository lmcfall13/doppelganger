import { useEffect, useState, type ReactNode } from 'react';
import { BuildView } from './builder/BuildView';
import { ImportView } from './ImportView';
import { projectsApi, useProjects, type ProjectInfo } from './projects';
import { StackOverview } from './StackOverview';
import { useGraph, type Connection } from './useGraph';
import { subscribe } from './workstation/bus';
import { ChatPanel } from './workstation/chat/ChatPanel';
import { chats, type AgentName } from './workstation/chat/store';
import { Composer } from './workstation/composer/Composer';
import { Icon } from './workstation/icons';
import { clamp, Splitter, useStoredSize } from './workstation/Splitter';
import { Workstation, type WorkstationLayout } from './workstation/Workstation';

type Tab = 'start' | 'design' | 'stack' | 'workstation' | 'import';

export function App() {
  const { graph, connection, updatedAt } = useGraph();
  const projects = useProjects();
  // Doppelgänger opens on the list of projects.
  const [tab, setTab] = useState<Tab>('start');
  // The front page opens on the list, or on New project when the switcher asks for it.
  const [startView, setStartView] = useState<{ view: 'projects' | 'new'; n: number }>({ view: 'projects', n: 0 });
  const [opening, setOpening] = useState<string | null>(null);
  const [workstationOpened, setWorkstationOpened] = useState(false);
  useEffect(() => {
    if (tab === 'workstation') setWorkstationOpened(true);
  }, [tab]);
  // Every tab reads whichever project is open.
  const active = projects.state?.projects.find(project => project.slug === projects.state?.active) ?? null;
  /** Opens a project that exists, on the Workstation. A new one opens on Design instead (Composer's onBuilt). */
  const open = (project: ProjectInfo) => {
    if (project.slug === active?.slug) {
      setTab('workstation');
      return;
    }
    setOpening(project.name);
    projectsApi
      .open(project.slug)
      .then(() => projects.refresh())
      .then(() => setTab('workstation'))
      .catch((e: Error) => window.alert(e.message))
      .finally(() => setOpening(null));
  };
  const showStart = (view: 'projects' | 'new') => {
    setStartView(current => ({ view, n: current.n + 1 }));
    setTab('start');
  };
  // Each tab has its own agent (vault/Decisions/0040): Design on the Design tab, and the Build or
  // Test agent elsewhere, switched in the panel.
  const [workAgent, setWorkAgent] = useState<Exclude<AgentName, 'design'>>('build');
  const panelAgent: AgentName = tab === 'design' ? 'design' : workAgent;
  /** Work on a screen, a link or annotations goes to the Design agent, on the Design tab. */
  const design = (message: string) => {
    setChatOpen(true);
    void chats.design.send(message);
  };
  /** A design brief goes to the Build agent, in the Workstation. */
  const build = (message: string) => {
    setTab('workstation');
    setWorkAgent('build');
    setChatOpen(true);
    void chats.build.send(message);
  };
  /** A built brief goes to the Test agent, in the Workstation. */
  const test = (message: string) => {
    setTab('workstation');
    setWorkAgent('test');
    setChatOpen(true);
    void chats.test.send(message);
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

  // Approving a proposal sends the Build agent a message: show its panel, so its work is seen.
  useEffect(
    () =>
      subscribe('approved', () => {
        setWorkAgent('build');
        setChatOpen(true);
      }),
    [],
  );

  return (
    <div className="app">
      <header className="topbar">
        <span className="wordmark">Doppelgänger</span>
        <ProjectSwitcher
          projects={projects.state?.projects ?? []}
          active={active}
          opening={opening}
          onOpen={open}
          onAll={() => showStart('projects')}
          onNew={() => showStart('new')}
        />
        <nav className="tabs" aria-label="Views">
          <TabButton current={tab === 'start'} onClick={() => showStart('projects')}>
            Projects
          </TabButton>
          <TabButton current={tab === 'import'} onClick={() => setTab('import')}>
            Import
          </TabButton>
          <TabButton current={tab === 'design'} onClick={() => setTab('design')}>
            Design
          </TabButton>
          <TabButton current={tab === 'workstation'} onClick={() => setTab('workstation')}>
            Workstation
          </TabButton>
          <TabButton current={tab === 'stack'} onClick={() => setTab('stack')}>
            Stack Overview
          </TabButton>
        </nav>
        <Status connection={connection} updatedAt={updatedAt} root={opening ? `opening ${opening}…` : active?.root ?? graph?.root} />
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
              key={startView.n}
              initialView={startView.view}
              projects={projects.state}
              onOpen={open}
              onBuilt={() => void projects.refresh().then(() => setTab('design'))}
            />
          ) : tab === 'import' ? (
            <ImportView
              activeSlug={active?.slug ?? null}
              activeName={active?.name ?? null}
              onChanged={() => void projects.refresh()}
              onImported={(slug, handoff) => {
                // The agent works on the project that is open, so the imported one is opened here, the agent panel is shown,
                // and the agent is sent its first message: the person types nothing.
                setOpening(slug);
                projectsApi
                  .open(slug)
                  .then(() => projects.refresh())
                  .then(() => {
                    setWorkAgent('build');
                    setChatOpen(true);
                    void chats.build.send(handoff);
                  })
                  .catch((e: Error) => window.alert(e.message))
                  .finally(() => setOpening(null));
              }}
              onApproved={(handoff) => {
                setWorkAgent('build');
                setChatOpen(true);
                void chats.build.send(handoff);
              }}
              onOpen={() => setTab('workstation')}
            />
          ) : tab === 'design' ? (
            active ? (
              <BuildView project={active} ready={projects.state?.ready ?? false} onOpenScreen={() => setTab('workstation')} onDesign={design} onBuild={build} onTest={test} />
            ) : (
              <Waiting connection={connection} />
            )
          ) : tab === 'stack' ? (
            graph ? <StackOverview graph={graph} /> : <Waiting connection={connection} />
          ) : !graph ? (
            <Waiting connection={connection} />
          ) : null}
          {/* The Workstation stays loaded once opened, so coming back finds it as it was left. Another project gets a fresh one. */}
          {graph && workstationOpened ? (
            <div style={{ display: tab === 'workstation' ? 'contents' : 'none' }}>
            <Workstation
              key={active?.slug ?? 'none'}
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
            <ChatPanel
              key={panelAgent}
              agent={panelAgent}
              agents={tab === 'design' ? undefined : ['build', 'test']}
              onAgent={agent => agent !== 'design' && setWorkAgent(agent)}
              onClose={() => setChatOpen(false)}
              graph={graph}
              width={clamp(chatWidth, CHAT_MIN, window.innerWidth - MAIN_MIN)}
            />
          </>
        ) : null}
      </div>
    </div>
  );
}

/** The open project, at the top left: pick another, see them all, or make a new one. */
function ProjectSwitcher(props: {
  projects: ProjectInfo[];
  active: ProjectInfo | null;
  opening: string | null;
  onOpen: (project: ProjectInfo) => void;
  onAll: () => void;
  onNew: () => void;
}) {
  return (
    <select
      className="project-switcher"
      aria-label="Open project"
      value={props.active?.slug ?? ''}
      disabled={!!props.opening}
      onChange={e => {
        const value = e.target.value;
        if (value === '__all') props.onAll();
        else if (value === '__new') props.onNew();
        else {
          const project = props.projects.find(each => each.slug === value);
          if (project) props.onOpen(project);
        }
      }}
    >
      {props.active ? null : <option value="">No project open</option>}
      {props.projects.map(project => (
        <option key={project.slug} value={project.slug}>
          {project.name}
        </option>
      ))}
      <option disabled>──────────</option>
      <option value="__all">All projects…</option>
      <option value="__new">New project…</option>
    </select>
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
