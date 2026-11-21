import { Fragment, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { ChatPart, ChatSession, Explanations, FeatureView, Graph } from '@doppelganger/extractor/schema';
import { useExplanations, useFeatures } from '../../useFeatures';
import { publish } from '../bus';
import { Icon } from '../icons';
import { parseMessage, type Citation, type Inline } from './citations';
import { chat, useChat } from './store';
import './chat.css';

/** Ways to start, for whichever project is open: its first described feature, then general questions. */
function suggestionsFor(features: { description: string }[]): string[] {
  const described = features.find((feature) => feature.description.trim());
  return [described ? `Explain ${described.description.trim()}` : null, 'How does this app work?', 'What would you build next?'].filter((s): s is string => !!s);
}

/**
 * The agent panel: a conversation with Claude Code working on the app, through
 * Doppelganger's tools. Citations in its replies light up the graph when clicked.
 */
export function ChatPanel({ onClose, graph, width }: { onClose: () => void; graph: Graph | null; width?: number }) {
  const state = useChat();
  const features = useFeatures();
  const explanations = useExplanations();
  const [draft, setDraft] = useState('');
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [state.turns, state.live, state.running]);

  // Past conversations, refreshed whenever a turn ends.
  useEffect(() => {
    if (!state.running) void chat.sessions().then(setSessions);
  }, [state.running]);

  const send = (text = draft) => {
    const body = text.trim();
    if (!body) return;
    void chat.send(body);
    setDraft('');
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const valid = (citation: Citation) => citationHolds(citation, graph, features, explanations);

  return (
    <aside className="ws-chat" aria-label="Agent" style={width ? { width } : undefined}>
      <header className="ws-chat-head">
        <select
          className="ws-chat-sessions"
          aria-label="Conversation"
          value={state.session ?? ''}
          disabled={state.running}
          onChange={(e) => (e.target.value ? void chat.open(e.target.value) : chat.newChat())}
        >
          <option value="">New conversation</option>
          {state.session && !sessions.some((s) => s.id === state.session) && <option value={state.session}>This conversation</option>}
          {sessions.map((session) => (
            <option key={session.id} value={session.id}>
              {session.title.length > 48 ? `${session.title.slice(0, 47)}…` : session.title}
            </option>
          ))}
        </select>
        <div className="ws-chat-head-actions">
          <button type="button" className="ws-chat-icon" onClick={() => chat.newChat()} disabled={state.running} aria-label="New conversation" title="New conversation">
            <Icon.plus />
          </button>
          <button type="button" className="ws-chat-icon" onClick={onClose} aria-label="Close agent">
            <Icon.close />
          </button>
        </div>
      </header>

      <div className="ws-chat-list" ref={listRef}>
        {state.turns.length === 0 && !state.running ? (
          <div className="ws-chat-empty">
            <p className="ws-chat-hello">Ask about the app, or for a change.</p>
            <p>The agent explains features on the graph, and proposes changes there before it writes any code.</p>
            <div className="ws-chat-sugs">
              {suggestionsFor(features).map((s) => (
                <button key={s} type="button" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          state.turns.map((turn, i) =>
            turn.role === 'user' ? (
              <div key={i} className="ws-msg ws-msg-you">
                {turn.parts.map((part) => (part.kind === 'text' ? part.text : '')).join('\n')}
              </div>
            ) : (
              <AgentTurn key={i} parts={turn.parts} valid={valid} />
            ),
          )
        )}
        {state.live && (
          <div className="ws-msg ws-msg-agent ws-msg-rich">
            <Message text={state.live} valid={valid} />
          </div>
        )}
        {state.running && !state.live && (
          <div className="ws-msg ws-msg-agent ws-msg-typing" aria-label="Working">
            <i />
            <i />
            <i />
          </div>
        )}
        {state.error && <div className="ws-chat-error">{state.error}</div>}
      </div>

      <form
        className="ws-chat-box"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          ref={inputRef}
          rows={2}
          value={draft}
          placeholder={state.running ? 'The agent is working. Your message will wait for it.' : 'Ask about the app, or for a change…'}
          aria-label="Message the agent"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
        />
        {state.running ? (
          <button type="button" className="ws-chat-send ws-chat-stop" onClick={() => void chat.stop()} aria-label="Stop" title="Stop">
            <span className="ws-chat-stop-square" />
          </button>
        ) : (
          <button type="submit" className="ws-chat-send" disabled={!draft.trim()} aria-label="Send">
            <Icon.arrowUp />
          </button>
        )}
      </form>
    </aside>
  );
}

/** One reply from the agent: what it wrote, with the tools it used in between as small chips. */
function AgentTurn({ parts, valid }: { parts: ChatPart[]; valid: (c: Citation) => boolean }) {
  return (
    <div className="ws-agent-turn">
      {parts.map((part, i) =>
        part.kind === 'text' ? (
          <div key={i} className="ws-msg ws-msg-agent ws-msg-rich">
            <Message text={part.text} valid={valid} />
          </div>
        ) : (
          <div key={i} className="ws-tool-chip" title={part.summary ? `${part.name}: ${part.summary}` : part.name}>
            <span>{part.name}</span>
            {part.summary && <code>{part.summary}</code>}
          </div>
        ),
      )}
    </div>
  );
}

function Message({ text, valid }: { text: string; valid: (c: Citation) => boolean }) {
  return (
    <>
      {parseMessage(text).map((block, i) =>
        block.kind === 'code' ? (
          <pre key={i}>
            <code>{block.text}</code>
          </pre>
        ) : block.kind === 'list' ? (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>{inlines(item, valid)}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{inlines(block.inlines, valid)}</p>
        ),
      )}
    </>
  );
}

function inlines(items: Inline[], valid: (c: Citation) => boolean): ReactNode {
  return items.map((item, i) => {
    switch (item.kind) {
      case 'code':
        return <code key={i}>{item.text}</code>;
      case 'strong':
        return <strong key={i}>{item.text}</strong>;
      case 'link':
        return (
          <a key={i} href={item.href} target="_blank" rel="noreferrer noopener">
            {item.text}
          </a>
        );
      case 'cite':
        // A citation whose feature or nodes are gone reads as plain text.
        return valid(item.citation) ? (
          <button key={i} type="button" className="ws-cite" onClick={() => publish('cite', item.citation)} title="Show on the graph">
            {item.text}
          </button>
        ) : (
          <Fragment key={i}>{item.text}</Fragment>
        );
      default:
        return <Fragment key={i}>{item.text}</Fragment>;
    }
  });
}

/** Whether a citation still points at something: its feature or scope exists, and so does each node (or a live proposal's ghost). */
export function citationHolds(citation: Citation, graph: Graph | null, features: FeatureView[], explanations: Explanations): boolean {
  if (!graph) return false;
  if (citation.feature !== undefined && !features.some((feature) => feature.key === citation.feature)) return false;
  if (citation.scope !== undefined && !explanations.scopes[citation.scope]) return false;
  const proposals = citation.scope !== undefined ? explanations.scopes[citation.scope].proposals : explanations.features[citation.feature]?.proposals;
  const ghosts = new Set(
    (proposals ?? [])
      .filter((p) => p.status === 'open' || p.status === 'approved')
      .flatMap((p) => p.nodes.filter((n) => n.change === 'add').map((n) => n.id)),
  );
  const exists = (id: string) => id in graph.nodes || ghosts.has(id);
  return citation.nodes.every(exists) && citation.edges.every((edge) => exists(edge.from) && exists(edge.to));
}
