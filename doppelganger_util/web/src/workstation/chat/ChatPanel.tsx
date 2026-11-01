import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../icons';
import './chat.css';

interface Message {
  id: number;
  from: 'you' | 'agent';
  text: string;
}

const SUGGESTIONS = ['Add a due date to each to-do', 'Hide finished to-dos', 'Rename "My todos" to "Tasks"'];

// Nothing is wired to an agent yet, so every request gets the same honest reply.
const REPLY = "Noted. Editing from chat isn't connected yet, so nothing changed. Once it is, the plan and the code it touches will show up here and light up on the graph.";

export function ChatPanel({ onClose }: { onClose: () => void }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => inputRef.current?.focus(), []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  useEffect(() => {
    if (!thinking) return;
    const t = setTimeout(() => {
      setMessages(m => [...m, { id: Date.now(), from: 'agent', text: REPLY }]);
      setThinking(false);
    }, 700);
    return () => clearTimeout(t);
  }, [thinking]);

  const send = (text = draft) => {
    const body = text.trim();
    if (!body || thinking) return;
    setMessages(m => [...m, { id: Date.now(), from: 'you', text: body }]);
    setDraft('');
    setThinking(true);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Escape') onClose();
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  return (
    <aside className="ws-chat" aria-label="Edit with chat">
      <header className="ws-chat-head">
        <span>Edit with chat</span>
        <button type="button" className="ws-chat-icon" onClick={onClose} aria-label="Close chat">
          <Icon.close />
        </button>
      </header>

      <div className="ws-chat-list" ref={listRef}>
        {messages.length === 0 ? (
          <div className="ws-chat-empty">
            <p className="ws-chat-hello">Describe a change to your app.</p>
            <p>It will show which features and functions it touches before anything changes.</p>
            <div className="ws-chat-sugs">
              {SUGGESTIONS.map(s => (
                <button key={s} type="button" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map(m => (
            <div key={m.id} className={`ws-msg ws-msg-${m.from}`}>
              {m.text}
            </div>
          ))
        )}
        {thinking && (
          <div className="ws-msg ws-msg-agent ws-msg-typing" aria-label="Thinking">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>

      <form
        className="ws-chat-box"
        onSubmit={e => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          ref={inputRef}
          rows={2}
          value={draft}
          placeholder="Ask for a change…"
          aria-label="Describe a change"
          onChange={e => setDraft(e.target.value)}
          onKeyDown={onKey}
        />
        <button type="submit" className="ws-chat-send" disabled={!draft.trim() || thinking} aria-label="Send">
          <Icon.arrowUp />
        </button>
      </form>
    </aside>
  );
}
