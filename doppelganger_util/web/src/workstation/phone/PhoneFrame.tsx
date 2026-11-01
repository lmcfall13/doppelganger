import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';

const PHONE_W = 352;
const PHONE_H = 728;
const MAX_SCALE = 0.85;

interface Props extends HTMLAttributes<HTMLDivElement> {
  screenClassName?: string;
  overlay?: ReactNode;
}

/** An iPhone-style bezel that scales down to fit its container. */
export function PhoneFrame({ children, overlay, screenClassName, ...stageProps }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const fit = () => {
      const r = el.getBoundingClientRect();
      if (r.height) setScale(Math.min(MAX_SCALE, (r.height - 56) / PHONE_H, (r.width - 64) / PHONE_W));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div className="ws-phone-stage" ref={stageRef} {...stageProps}>
      <div className="ws-phone" style={{ transform: `translate(-50%,-50%) scale(${scale})` }}>
        <div className={`ws-screen ${screenClassName ?? ''}`}>
          <div className="ws-island" />
          <StatusBar />
          {children}
          <div className="ws-home-ind" />
        </div>
      </div>
      {overlay}
    </div>
  );
}

export function StatusBar() {
  return (
    <div className="ws-sbar">
      <span>9:41</span>
      <span className="ws-sbar-icons">
        <svg width="18" height="12" viewBox="0 0 18 12" fill="currentColor">
          <rect x="0" y="8" width="3" height="4" rx="1" />
          <rect x="5" y="5.5" width="3" height="6.5" rx="1" />
          <rect x="10" y="3" width="3" height="9" rx="1" />
          <rect x="15" y="0" width="3" height="12" rx="1" />
        </svg>
        <svg width="16" height="12" viewBox="0 0 16 12" fill="currentColor">
          <path d="M8 2.6c2.3 0 4.4.9 6 2.4l1.2-1.3A10.4 10.4 0 0 0 8 .8C5.2.8 2.7 1.9.8 3.7L2 5c1.6-1.5 3.7-2.4 6-2.4zm0 3.6c1.3 0 2.5.5 3.4 1.3l1.2-1.3A6.6 6.6 0 0 0 8 4.4c-1.8 0-3.4.7-4.6 1.8l1.2 1.3c.9-.8 2.1-1.3 3.4-1.3zM8 9.8l2-2.1a2.9 2.9 0 0 0-4 0z" />
        </svg>
        <svg width="27" height="13" viewBox="0 0 27 13" fill="none">
          <rect x=".5" y=".5" width="23" height="12" rx="3.5" stroke="currentColor" opacity=".4" />
          <rect x="2" y="2" width="18" height="9" rx="2" fill="currentColor" />
          <path d="M25 4.5v4c.8-.3 1.4-1.1 1.4-2s-.6-1.7-1.4-2z" fill="currentColor" opacity=".45" />
        </svg>
      </span>
    </div>
  );
}
