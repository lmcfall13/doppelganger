import { useEffect, useState, type KeyboardEvent } from 'react';
import type { ApiRequest, TraceReply } from '../types';
import { Icon } from '../icons';

export interface Todo {
  id: string;
  text: string;
  done: boolean;
}

/** Sends `method path` to the server, like `fetch`. The Workstation animates it unless `animate` is false. */
export type CallApi = (method: string, path: string, req: ApiRequest, opts?: { animate?: boolean }) => Promise<TraceReply | null>;

interface Props {
  call: CallApi;
  onLogout: () => void;
  onStatus: (text: string) => void;
}

/**
 * The example todo app the Workstation runs. Every interactive control carries
 * `data-ws-target`: the route it calls, written like `GraphNode.entry`
 * ("PATCH /todos/:id"), or `device:*` for actions that never leave the phone.
 */
export function TodoApp({ call, onLogout, onStatus }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<string | null>(null);
  const [todos, setTodos] = useState<Todo[]>([]);
  const [form, setForm] = useState({ username: 'luke', password: 'cs329m', title: '' });
  const [err, setErr] = useState('');
  const [pending, setPending] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  useEffect(() => {
    onStatus(user ? `Signed in as ${user}, ${todos.length} to-dos` : 'Signed out');
  }, [user, todos.length, onStatus]);

  const send = async (key: string, method: string, path: string, req: ApiRequest) => {
    if (pending) return null;
    setPending(key);
    try {
      return await call(method, path, req);
    } finally {
      setPending(null);
    }
  };

  const signIn = async (reply: TraceReply) => {
    const body = reply.body as { token: string; user: { username: string } };
    setToken(body.token);
    setUser(body.user.username);
    setErr('');
    const list = await call('GET', '/todos', { token: body.token }, { animate: false });
    setTodos(list?.code === 200 ? (list.body as { todos: Todo[] }).todos : []);
  };

  const login = async () => {
    const reply = await send('login', 'POST', '/auth/login', { body: { username: form.username.trim(), password: form.password } });
    if (!reply) return;
    if (reply.code === 200) await signIn(reply);
    else setErr('Wrong username or password.');
  };

  const register = async () => {
    if (!form.username.trim()) return setErr('Pick a username first.');
    const reply = await send('register', 'POST', '/auth/register', { body: { username: form.username.trim(), password: form.password } });
    if (!reply) return;
    if (reply.code === 201) await signIn(reply);
    else setErr('That username is taken.');
  };

  const refresh = async () => {
    const reply = await send('list', 'GET', '/todos', { token });
    if (reply?.code === 200) setTodos((reply.body as { todos: Todo[] }).todos);
  };

  const add = async () => {
    const reply = await send('add', 'POST', '/todos', { token, body: { title: form.title } });
    if (!reply) return;
    if (reply.code === 201) {
      const todo = reply.body as Todo;
      setTodos(ts => [...ts, todo]);
      setForm(f => ({ ...f, title: '' }));
      setFlash(todo.id);
      setErr('');
    } else if (reply.code === 400) setErr("Title can't be empty.");
    else setErr('Could not save that one.');
  };

  const toggle = async (t: Todo) => {
    const reply = await send(`toggle:${t.id}`, 'PATCH', `/todos/${encodeURIComponent(t.id)}`, { token, body: { done: !t.done } });
    if (reply?.code === 200) setTodos(ts => ts.map(x => (x.id === t.id ? (reply.body as Todo) : x)));
  };

  const remove = async (t: Todo) => {
    const reply = await send(`remove:${t.id}`, 'DELETE', `/todos/${encodeURIComponent(t.id)}`, { token });
    if (reply?.code === 204) setTodos(ts => ts.filter(x => x.id !== t.id));
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    setTodos([]);
    setErr('');
    onLogout();
  };

  const onEnter = (fn: () => void) => (e: KeyboardEvent) => {
    if (e.key === 'Enter') fn();
  };
  const busy = (key: string) => (pending === key ? ' ws-ap-busy' : '');

  if (!user) {
    return (
      <div className={`ws-ap-view ws-ap-login${pending ? ' ws-busy' : ''}`}>
        <div className="ws-ap-logo">
          <Icon.logo />
        </div>
        <h1 className="ws-ap-h1">My todos</h1>
        <p className="ws-ap-sub">Sign in to keep your list in sync.</p>
        <div className="ws-ap-field">
          <label htmlFor="ws-apU">Username</label>
          <input
            id="ws-apU"
            className="ws-ap-input"
            data-ws-target="POST /auth/login"
            value={form.username}
            onChange={e => setForm(f => ({ ...f, username: e.target.value }))}
            onKeyDown={onEnter(login)}
            autoComplete="off"
            spellCheck={false}
          />
        </div>
        <div className="ws-ap-field">
          <label htmlFor="ws-apP">Password</label>
          <input
            id="ws-apP"
            className="ws-ap-input"
            type="password"
            data-ws-target="POST /auth/login"
            value={form.password}
            onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
            onKeyDown={onEnter(login)}
          />
        </div>
        <button className={`ws-ap-btn${busy('login')}`} data-ws-target="POST /auth/login" data-act onClick={login}>
          Log in
        </button>
        <button className={`ws-ap-link${busy('register')}`} data-ws-target="POST /auth/register" data-act onClick={register}>
          Create account
        </button>
        <div className="ws-ap-err" role="alert">
          {err}
        </div>
        <p className="ws-ap-hint">Demo account: luke and cs329m</p>
      </div>
    );
  }

  return (
    <div className={`ws-ap-view ws-ap-todos${pending ? ' ws-busy' : ''}`}>
      <div className="ws-ap-head">
        <div>
          <h1 className="ws-ap-h1">My todos</h1>
          <div className="ws-ap-who">Signed in as {user}</div>
        </div>
        <button className={`ws-ap-iconbtn${busy('list')}`} data-ws-target="GET /todos" data-act onClick={refresh} aria-label="Refresh list">
          <Icon.refresh />
        </button>
      </div>
      <div className="ws-ap-compose">
        <input
          className="ws-ap-input"
          data-ws-target="POST /todos"
          placeholder="What needs doing?"
          value={form.title}
          onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
          onKeyDown={onEnter(add)}
          aria-label="New to-do"
        />
        <button className={`ws-ap-add${busy('add')}`} data-ws-target="POST /todos" data-act onClick={add}>
          Add
        </button>
      </div>
      <div className="ws-ap-err" role="alert">
        {err}
      </div>
      <ul className="ws-ap-list">
        {todos.length ? (
          todos.map(t => (
            <li
              key={t.id}
              className={`ws-ap-item${t.done ? ' ws-done' : ''}${flash === t.id ? ' ws-flash' : ''}`}
              onAnimationEnd={() => setFlash(null)}
            >
              <button
                className={`ws-ap-check${busy(`toggle:${t.id}`)}`}
                data-ws-target="PATCH /todos/:id"
                data-act
                onClick={() => toggle(t)}
                aria-label={t.done ? 'Mark not done' : 'Mark done'}
              >
                <Icon.check />
              </button>
              <span className={`ws-ap-text${t.text.trim() ? '' : ' ws-empty'}`}>{t.text.trim() ? t.text : 'Untitled'}</span>
              <button
                className={`ws-ap-del${busy(`remove:${t.id}`)}`}
                data-ws-target="DELETE /todos/:id"
                data-act
                onClick={() => remove(t)}
                aria-label="Delete"
              >
                <Icon.trash />
              </button>
            </li>
          ))
        ) : (
          <li className="ws-ap-empty">Nothing here yet. Add your first to-do above.</li>
        )}
      </ul>
      <div className="ws-ap-foot">
        <button className="ws-ap-link" data-ws-target="device:logout" data-act onClick={logout}>
          Log out
        </button>
      </div>
    </div>
  );
}
