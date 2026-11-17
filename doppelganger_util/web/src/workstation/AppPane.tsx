import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { FeatureView, Interaction } from '@doppelganger/extractor/schema';
import { ActionPicker } from './ActionPicker';
import { FeatureCard } from './FeatureCard';
import { findTriggerElements, matchObjects, readChain, type InspectedObject } from './inspect';
import { PhoneFrame } from './phone/PhoneFrame';
import { clamp, Splitter, useStoredSize } from './Splitter';

// The real todo app. The graph server serves it from its own port under /app/, so
// the page can look inside it. The dev page on port 4001 can only reach it from
// another origin, so inspecting works only with `npm run dg`.
const SAME_ORIGIN = !import.meta.env.DEV;
const APP_URL = SAME_ORIGIN ? '/app/' : 'http://localhost:4000/app/';
const CHECK_EVERY_MS = 3000;

// Every event a click is made of. While inspecting, the app gets none of them.
const SWALLOWED = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend', 'contextmenu'];

interface Props {
  interactions: Interaction[];
  featureOf: (interactionKey: string) => FeatureView | undefined;
  onPick: (featureKey: string) => void;
  /** The open feature, shown under the phone. */
  feature?: FeatureView;
  onCloseFeature: () => void;
  onSaveDescription: (text: string) => Promise<boolean>;
  /** Shown on the feature card, under its facts. */
  featureExtra?: ReactNode;
  /**
   * Asks the pane to outline a feature's triggers that are on screen, as show_feature
   * does. A new `request` number asks again. `onFound` gets how many were outlined.
   */
  outline?: { request: number; triggers: Interaction[]; onFound: (count: number) => void } | null;
}

export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function boxOf(element: Element): Box {
  const rect = element.getBoundingClientRect();
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

export function AppPane({ interactions, featureOf, onPick, feature, onCloseFeature, onSaveDescription, featureExtra, outline }: Props) {
  const [answering, setAnswering] = useState(false);
  // A feature's buttons, outlined in the app until the next press or scroll.
  const [outlines, setOutlines] = useState<Box[]>([]);
  const [reloads, setReloads] = useState(0);
  const [sticky, setSticky] = useState(false);
  const [box, setBox] = useState<Box | null>(null);
  const [picker, setPicker] = useState<{ anchor: Box; objects: InspectedObject[] } | null>(null);
  const [canInspect, setCanInspect] = useState(false);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const paneRef = useRef<HTMLElement>(null);
  // The feature details' height. The phone takes the rest and scales to fit.
  const [cardHeight, setCardHeight] = useStoredSize('dg.workstation.featureHeight', 240);

  // The listeners live in the frame and outlast renders, so they read these through refs.
  const stickyRef = useRef(sticky);
  stickyRef.current = sticky;
  const interactionsRef = useRef(interactions);
  interactionsRef.current = interactions;

  // A frame can't report that its page failed to load, so ask first.
  useEffect(() => {
    if (answering) return;
    let alive = true;
    const check = () =>
      fetch(APP_URL, SAME_ORIGIN ? { cache: 'no-store' } : { mode: 'no-cors', cache: 'no-store' }).then(
        (res) => alive && (res.ok || !SAME_ORIGIN) && setAnswering(true),
        () => undefined,
      );
    void check();
    const timer = setInterval(() => void check(), CHECK_EVERY_MS);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [answering]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPicker(null);
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const detach = useRef<() => void>(() => {});
  useEffect(() => () => detach.current(), []);

  // show_feature: find the feature's triggers that can be seen in the app, and outline them.
  const outlineRef = useRef(outline);
  outlineRef.current = outline;
  useEffect(() => {
    const ask = outlineRef.current;
    if (!ask) {
      setOutlines([]);
      return;
    }
    // Give the page a moment to open the feature first.
    const timer = setTimeout(() => {
      const doc = SAME_ORIGIN ? frameRef.current?.contentDocument : null;
      const found = doc ? findTriggerElements(doc, interactionsRef.current, ask.triggers) : [];
      setOutlines(found.map((element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left - 4, top: rect.top - 4, width: rect.width + 8, height: rect.height + 8 };
      }));
      ask.onFound(found.length);
    }, 250);
    return () => clearTimeout(timer);
  }, [outline?.request]);

  // Runs on every load of the frame, including the app's own reloads.
  const attach = useCallback(() => {
    detach.current();
    const doc = SAME_ORIGIN ? frameRef.current?.contentDocument : null;
    if (!doc) {
      setCanInspect(false);
      return;
    }
    setCanInspect(true);
    const inspecting = (event: MouseEvent | PointerEvent | TouchEvent) => stickyRef.current || event.altKey;

    const swallow = (event: Event) => {
      if (!inspecting(event as MouseEvent)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      // Opened on release, not click: browsers send no click to a disabled button, but they do send pointer events.
      if (event.type !== 'pointerup') return;
      const mouse = event as MouseEvent;
      const target = mouse.target instanceof doc.defaultView!.Element ? (mouse.target as Element) : null;
      const element = target && inspectable(target);
      setPicker({
        anchor: element ? boxOf(element) : { left: mouse.clientX, top: mouse.clientY, width: 0, height: 0 },
        objects: target ? matchObjects(readChain(target), interactionsRef.current) : [],
      });
    };

    // The nearest element, from the target up, that is an interaction in the app's code.
    const inspectable = (target: Element) => {
      let element: Element | null = target;
      while (element && matchObjects(readChain(element), interactionsRef.current).length === 0) element = element.parentElement;
      return element;
    };

    const hover = (event: MouseEvent) => {
      if (!inspecting(event)) return setBox(null);
      const target = event.target instanceof doc.defaultView!.Element ? (event.target as Element) : null;
      const element = target && inspectable(target);
      setBox(element ? boxOf(element) : null);
    };

    const keys = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPicker(null);
      if (event.key === 'Alt' && event.type === 'keyup') setBox(null);
    };

    // An outline marks where something was; once the app moves on, it goes.
    const clearOutlines = () => setOutlines((current) => (current.length ? [] : current));

    for (const type of SWALLOWED) doc.addEventListener(type, swallow, true);
    doc.addEventListener('mousemove', hover, true);
    doc.addEventListener('keydown', keys, true);
    doc.addEventListener('keyup', keys, true);
    doc.addEventListener('pointerdown', clearOutlines, true);
    doc.addEventListener('scroll', clearOutlines, true);
    detach.current = () => {
      for (const type of SWALLOWED) doc.removeEventListener(type, swallow, true);
      doc.removeEventListener('mousemove', hover, true);
      doc.removeEventListener('keydown', keys, true);
      doc.removeEventListener('keyup', keys, true);
      doc.removeEventListener('pointerdown', clearOutlines, true);
      doc.removeEventListener('scroll', clearOutlines, true);
    };
  }, []);

  return (
    <aside
      ref={paneRef}
      className="ws-app-pane ws-card"
      style={feature ? { gridTemplateRows: `auto minmax(0, 1fr) 12px ${cardHeight}px` } : undefined}
    >
      <div className="ws-pane-head ws-pane-bar">
        <h2>Live preview</h2>
        <div className="ws-pane-actions">
          <button
            type="button"
            className={`ws-btn ws-sm${sticky ? ' ws-primary' : ''}`}
            aria-pressed={sticky}
            disabled={!canInspect}
            title={
              canInspect
                ? 'Hold Alt (⌥ on a Mac) and click anything in the app, or turn this on'
                : SAME_ORIGIN
                  ? 'Available once the app has loaded'
                  : 'Inspecting works on the page served by npm run dg, on port 4000'
            }
            onClick={() => {
              setSticky((on) => !on);
              setBox(null);
            }}
          >
            Inspect
          </button>
          <button type="button" className="ws-btn ws-sm" onClick={() => setReloads((count) => count + 1)} disabled={!answering}>
            Reload app
          </button>
        </div>
      </div>

      <PhoneFrame>
        {answering ? (
          <>
            <iframe ref={frameRef} key={reloads} className="ws-app-frame" src={APP_URL} title="The todo app" onLoad={attach} />
            <div className={`ws-app-overlay${sticky ? ' ws-inspecting' : ''}`}>
              {box && <div className="ws-inspect-box" style={box} />}
              {outlines.map((outlined, i) => (
                <div key={i} className="ws-trigger-box" style={outlined} />
              ))}
              {picker && (
                <ActionPicker
                  anchor={picker.anchor}
                  objects={picker.objects}
                  featureOf={featureOf}
                  onPick={(key) => {
                    setPicker(null);
                    setBox(null);
                    onPick(key);
                  }}
                  onClose={() => setPicker(null)}
                />
              )}
            </div>
          </>
        ) : (
          <div className="ws-app-waiting">
            <strong>Starting the app</strong>
            Waiting for {APP_URL}. <code>npm run dg</code> starts it, and the first load can take a minute.
          </div>
        )}
      </PhoneFrame>

      {feature && (
        <>
          <Splitter
            label="Drag to resize the phone and the feature details"
            onResize={(deltaY) => setCardHeight((height) => clamp(height - deltaY, 96, (paneRef.current?.clientHeight ?? 800) - 260))}
          />
          <div className="ws-card-slot">
            <FeatureCard feature={feature} onClose={onCloseFeature} onSaveDescription={onSaveDescription}>
              {featureExtra}
            </FeatureCard>
          </div>
        </>
      )}
    </aside>
  );
}
