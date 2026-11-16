import { useEffect, useRef, useState } from 'react';
import type { Interaction } from '@doppelganger/extractor/schema';
import { matchObjects, readChain } from './inspect';

// A line from each button in the phone to the node it belongs to in the graph beside it.
// In the Workstation that is the interaction's `event` node (decision 0026); on Build it
// is the screen the button opens. The buttons are found the way Inspect finds
// them (React's development record, matched to the interactions read from the code), so
// a line only appears when that match is certain. Lines follow the phone and the graph
// as either moves, pans or zooms.

const FOCUSABLE = '[tabindex], button, a[href], input, textarea, select';
const REMAP_MS = 800;

interface Props {
  interactions: Interaction[];
  /** For each interaction that gets a line, the id of the graph node it points at. */
  targets: Record<string, string>;
  /** The phone's frame and the graph's canvas, as CSS selectors. */
  frame: string;
  canvas: string;
  /** Hidden while a replay runs, which draws its own path, or while a pane is closed. */
  hidden?: boolean;
}

export function ButtonLinks({ interactions, targets, frame: frameSelector, canvas: canvasSelector, hidden = false }: Props) {
  // Which interaction each element on the app's current screen is, found every so often.
  const [found, setFound] = useState<string[]>([]);
  const elements = useRef(new Map<string, Element>());
  const paths = useRef(new Map<string, SVGPathElement>());
  const ends = useRef(new Map<string, [SVGCircleElement, SVGCircleElement]>());
  const interactionsRef = useRef(interactions);
  interactionsRef.current = interactions;
  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  const wanted = Object.keys(targets).sort().join('|');

  useEffect(() => {
    if (hidden) return;
    const want = new Set(wanted ? wanted.split('|') : []);
    const remap = () => {
      const doc = appDocument(frameSelector);
      const map = new Map<string, Element>();
      if (doc) {
        for (const element of doc.querySelectorAll(FOCUSABLE)) {
          const objects = matchObjects(readChain(element), interactionsRef.current);
          // Two buttons that read the same can't be told apart, so neither gets a line.
          if (objects.length !== 1) continue;
          for (const action of objects[0].actions) if (want.has(action.key) && !map.has(action.key)) map.set(action.key, element);
        }
      }
      elements.current = map;
      setFound((current) => {
        const next = [...map.keys()].sort();
        return current.join('|') === next.join('|') ? current : next;
      });
    };
    remap();
    const timer = setInterval(remap, REMAP_MS);
    return () => clearInterval(timer);
  }, [wanted, hidden, frameSelector]);

  // Positions change with every pan, zoom, scroll and resize, so they are read each frame
  // and written straight to the lines, without a render.
  useEffect(() => {
    if (hidden || found.length === 0) return;
    let frame = 0;
    // Animation frames pause while the page is in the background, so a slow timer keeps the
    // lines right there too.
    const fallback = setInterval(() => draw(false), 250);
    const draw = (again = true) => {
      const frameEl = document.querySelector<HTMLIFrameElement>(frameSelector);
      const canvas = document.querySelector(canvasSelector);
      const phone = frameEl?.getBoundingClientRect();
      const graph = canvas?.getBoundingClientRect();
      const scale = phone && frameEl && frameEl.clientWidth ? phone.width / frameEl.clientWidth : 1;
      for (const key of found) {
        const path = paths.current.get(key);
        const dots = ends.current.get(key);
        const element = elements.current.get(key);
        const id = targetsRef.current[key];
        const node = id ? canvas?.querySelector(`.react-flow__node[data-id="${cssEscape(id)}"]`) : null;
        if (!path || !dots) continue;
        const show = (on: boolean) => {
          path.style.display = on ? '' : 'none';
          dots[0].style.display = dots[1].style.display = on ? '' : 'none';
        };
        if (!phone || !graph || !element || !node || !element.isConnected) {
          show(false);
          continue;
        }
        const button = element.getBoundingClientRect();
        const target = node.getBoundingClientRect();
        const x1 = phone.left + button.right * scale;
        const y1 = phone.top + (button.top + button.height / 2) * scale;
        const x2 = target.left;
        const y2 = target.top + target.height / 2;
        // Only while both ends are on screen: a button scrolled out of the phone, or a node
        // panned out of the graph, has nothing to point at.
        const inPhone = y1 > phone.top && y1 < phone.bottom && x1 > phone.left && x1 < phone.right + 4;
        const inGraph = y2 > graph.top && y2 < graph.bottom && x2 > graph.left - 4 && x2 < graph.right;
        if (!inPhone || !inGraph) {
          show(false);
          continue;
        }
        show(true);
        const bend = Math.max(40, (x2 - x1) * 0.45);
        path.setAttribute('d', `M${x1},${y1} C${x1 + bend},${y1} ${x2 - bend},${y2} ${x2},${y2}`);
        dots[0].setAttribute('cx', String(x1));
        dots[0].setAttribute('cy', String(y1));
        dots[1].setAttribute('cx', String(x2));
        dots[1].setAttribute('cy', String(y2));
      }
      if (again) frame = requestAnimationFrame(() => draw());
    };
    frame = requestAnimationFrame(() => draw());
    return () => {
      cancelAnimationFrame(frame);
      clearInterval(fallback);
    };
  }, [found, hidden, frameSelector, canvasSelector]);

  if (hidden || found.length === 0) return null;
  return (
    <svg className="ws-button-links" aria-hidden="true">
      {found.map((key) => (
        <g key={key}>
          <path ref={(el) => void (el ? paths.current.set(key, el) : paths.current.delete(key))} />
          <circle
            r={4}
            ref={(el) => {
              const pair = ends.current.get(key) ?? ([] as unknown as [SVGCircleElement, SVGCircleElement]);
              if (el) pair[0] = el;
              ends.current.set(key, pair);
            }}
          />
          <circle
            r={4}
            ref={(el) => {
              const pair = ends.current.get(key) ?? ([] as unknown as [SVGCircleElement, SVGCircleElement]);
              if (el) pair[1] = el;
              ends.current.set(key, pair);
            }}
          />
        </g>
      ))}
    </svg>
  );
}

/** The app's page, when it is served on the page's own port; null otherwise. */
function appDocument(selector: string): Document | null {
  try {
    return document.querySelector<HTMLIFrameElement>(selector)?.contentDocument ?? null;
  } catch {
    return null;
  }
}

function cssEscape(value: string): string {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(value) : value.replace(/["\\]/g, '\\$&');
}
