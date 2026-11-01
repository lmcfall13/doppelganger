import type { ReactNode } from 'react';
import { StatusBar } from '../phone/PhoneFrame';
import { Icon } from '../icons';

export type BuildState = 'hidden' | 'skeleton' | 'built';

const PHONE_W = 352;
const PHONE_H = 728;

interface MiniProps {
  scale: number;
  state: BuildState;
  label: string;
  skeleton: ReactNode;
  children: ReactNode;
}

/** A non-interactive phone that goes from wireframe to finished screen. */
export function MiniPhone({ scale, state, label, skeleton, children }: MiniProps) {
  return (
    <figure className={`ws-mini ws-${state}`}>
      <div className="ws-mini-box" style={{ width: PHONE_W * scale, height: PHONE_H * scale }}>
        <div className="ws-phone ws-static" style={{ transform: `scale(${scale})` }}>
          <div className="ws-screen">
            <div className="ws-island" />
            <StatusBar />
            <div className="ws-mini-skel">{skeleton}</div>
            {state === 'built' && <div className="ws-mini-real">{children}</div>}
            <div className="ws-home-ind" />
          </div>
        </div>
      </div>
      <figcaption>
        <span className="ws-mini-tick">
          <Icon.check />
        </span>
        {label}
      </figcaption>
    </figure>
  );
}

const Bar = ({ w, h = 12, r = 6, mt = 0 }: { w: number | string; h?: number; r?: number; mt?: number }) => (
  <i className="ws-sk" style={{ width: w, height: h, borderRadius: r, marginTop: mt }} />
);

export function LoginSkeleton() {
  return (
    <div className="ws-sk-view" style={{ padding: '52px 24px' }}>
      <Bar w={52} h={52} r={15} />
      <Bar w={170} h={30} r={8} mt={22} />
      <Bar w={220} mt={12} />
      <Bar w="100%" h={48} r={13} mt={36} />
      <Bar w="100%" h={48} r={13} mt={12} />
      <Bar w="100%" h={50} r={14} mt={22} />
      <Bar w={120} mt={22} />
    </div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="ws-sk-view" style={{ padding: '18px 20px' }}>
      <Bar w={160} h={30} r={8} />
      <Bar w={110} mt={10} />
      <div style={{ display: 'flex', gap: 8, marginTop: 26 }}>
        <Bar w="100%" h={48} r={13} />
        <Bar w={70} h={48} r={13} />
      </div>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} style={{ display: 'flex', gap: 12, alignItems: 'center', marginTop: i ? 22 : 30 }}>
          <Bar w={25} h={25} r={13} />
          <Bar w={`${70 - i * 12}%`} h={14} />
        </div>
      ))}
    </div>
  );
}

export function LoginScreen() {
  return (
    <div className="ws-ap-view ws-ap-login">
      <div className="ws-ap-logo" data-wire>
        <Icon.logo />
      </div>
      <h1 className="ws-ap-h1">My todos</h1>
      <p className="ws-ap-sub">Sign in to keep your list in sync.</p>
      <div className="ws-ap-field">
        <label>Username</label>
        <div className="ws-ap-input ws-fake" data-wire>
          urja
        </div>
      </div>
      <div className="ws-ap-field">
        <label>Password</label>
        <div className="ws-ap-input ws-fake" data-wire>
          ••••••
        </div>
      </div>
      <div className="ws-ap-btn ws-fake" data-wire>
        Log in
      </div>
      <div className="ws-ap-link ws-fake" data-wire>
        Create account
      </div>
    </div>
  );
}

const TODOS = [
  { text: 'Buy milk', done: false },
  { text: 'Read the SWE-bench paper', done: true },
  { text: 'Send code-graph examples', done: false },
];

export function ListScreen() {
  return (
    <div className="ws-ap-view ws-ap-todos">
      <div className="ws-ap-head">
        <div>
          <h1 className="ws-ap-h1">My todos</h1>
          <div className="ws-ap-who">Signed in as urja</div>
        </div>
        <span className="ws-ap-iconbtn" data-wire>
          <Icon.refresh />
        </span>
      </div>
      <div className="ws-ap-compose">
        <div className="ws-ap-input ws-fake ws-muted-fake" data-wire>
          What needs doing?
        </div>
        <span className="ws-ap-add ws-fake" data-wire>
          Add
        </span>
      </div>
      <ul className="ws-ap-list">
        {TODOS.map(t => (
          <li key={t.text} className={`ws-ap-item${t.done ? ' ws-done' : ''}`}>
            <span className="ws-ap-check" data-wire>
              <Icon.check />
            </span>
            <span className="ws-ap-text">{t.text}</span>
            <span className="ws-ap-del" data-wire>
              <Icon.trash />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function EmptyScreen() {
  return (
    <div className="ws-ap-view ws-ap-todos">
      <div className="ws-ap-head">
        <div>
          <h1 className="ws-ap-h1">My todos</h1>
          <div className="ws-ap-who">Signed in as mo</div>
        </div>
        <span className="ws-ap-iconbtn" data-wire>
          <Icon.refresh />
        </span>
      </div>
      <div className="ws-ap-compose">
        <div className="ws-ap-input ws-fake" data-wire>
          Water the plants
        </div>
        <span className="ws-ap-add ws-fake" data-wire>
          Add
        </span>
      </div>
      <ul className="ws-ap-list">
        <li className="ws-ap-empty">Nothing here yet. Add your first to-do above.</li>
      </ul>
      <div className="ws-ap-foot">
        <span className="ws-ap-link ws-fake" data-wire>
          Log out
        </span>
      </div>
    </div>
  );
}
