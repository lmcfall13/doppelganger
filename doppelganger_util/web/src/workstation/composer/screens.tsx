import type { ReactNode } from 'react';
import { StatusBar } from '../phone/PhoneFrame';
import { Icon } from '../icons';

// From Urja's Composer (origin/Urja). The mock to-do screens are gone: a built
// app's screens are drawn from what Doppelgänger actually wrote.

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

export function ScreenSkeleton() {
  return (
    <div className="ws-sk-view" style={{ padding: '18px 24px' }}>
      <Bar w="40%" h={14} mt={8} />
      <Bar w="70%" h={30} r={8} mt={36} />
    </div>
  );
}

/** What the template writes for a new screen: a header and a big title. */
export function BlankScreen({ title }: { title: string }) {
  return (
    <div className="ws-blank-screen">
      <div className="ws-blank-head">{title}</div>
      <div className="ws-blank-title">{title}</div>
    </div>
  );
}
