import { useEffect, useRef } from 'react';
import type { Hop } from '../replay';

interface Props {
  start: string;
  hops: Hop[];
  /** Called as the data reaches each function, and with each edge it travelled. */
  onArrive: (node: string, edge: string | null) => void;
  onDone: () => void;
}

const HOP_MS = 520;
const PAUSE_MS = 140;

/**
 * The data, moving through the code: a dot that travels each edge in turn, forwards
 * along a call and backwards on the way back. Rendered inside the canvas's viewport,
 * so it shares the edges' coordinates.
 */
export function ReplayDot({ start, hops, onArrive, onDone }: Props) {
  const dotRef = useRef<SVGCircleElement>(null);
  const trailRef = useRef<SVGPathElement>(null);
  const callbacks = useRef({ onArrive, onDone });
  callbacks.current = { onArrive, onDone };

  useEffect(() => {
    let cancelled = false;
    const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

    const travel = (hop: Hop) =>
      new Promise<void>((resolve) => {
        const dot = dotRef.current;
        const trail = trailRef.current;
        const edge = dot?.closest('.react-flow')?.querySelector<SVGPathElement>(`path[data-edge-id="${CSS.escape(hop.edge)}"]`);
        const d = edge?.getAttribute('d');
        if (!dot || !trail || !d || still) return resolve();
        trail.setAttribute('d', d);
        const length = trail.getTotalLength();
        const backwards = hop.kind === 'return';
        dot.style.opacity = '1';
        const begin = performance.now();
        const frame = (now: number) => {
          if (cancelled) return resolve();
          const t = Math.min(1, (now - begin) / HOP_MS);
          const eased = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
          const point = trail.getPointAtLength((backwards ? 1 - eased : eased) * length);
          dot.setAttribute('cx', String(point.x));
          dot.setAttribute('cy', String(point.y));
          if (t < 1) requestAnimationFrame(frame);
          else resolve();
        };
        requestAnimationFrame(frame);
      });

    void (async () => {
      // Let the canvas lay out and fit the replay's nodes first.
      await wait(still ? 0 : 750);
      if (cancelled) return;
      callbacks.current.onArrive(start, null);
      for (const hop of hops) {
        if (cancelled) return;
        await travel(hop);
        if (cancelled) return;
        callbacks.current.onArrive(hop.to, hop.edge);
        if (!still) await wait(PAUSE_MS);
      }
      if (dotRef.current) dotRef.current.style.opacity = '0';
      if (!cancelled) callbacks.current.onDone();
    })();

    return () => {
      cancelled = true;
    };
  }, [start, hops]);

  return (
    <svg className="ws-replay" aria-hidden="true">
      <path ref={trailRef} className="ws-replay-path" />
      <circle ref={dotRef} r={6} className="ws-replay-dot" />
    </svg>
  );
}
