import { useLayoutEffect, useRef, useState } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import type { Box } from './AppPane';
import { plainEvent, type InspectedObject } from './inspect';
import { featureLabel } from './labels';

interface Props {
  /** The inspected element, in the app frame's coordinates. The picker never covers it. */
  anchor: Box;
  objects: InspectedObject[];
  featureOf: (interactionKey: string) => FeatureView | undefined;
  onPick: (featureKey: string) => void;
  onClose: () => void;
}

const GAP = 8;

/** The object that was clicked, and what can be done to it. Picking an action opens its feature. */
export function ActionPicker({ anchor, objects, featureOf, onPick, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const picker = ref.current;
    const area = picker?.offsetParent as HTMLElement | null;
    if (!picker || !area) return;
    setPlace(placeAround(anchor, picker.offsetWidth, picker.offsetHeight, area.clientWidth, area.clientHeight));
  }, [anchor, objects]);

  return (
    <>
      <div className="ws-picker-backdrop" onClick={onClose} />
      <div
        ref={ref}
        className="ws-picker"
        role="dialog"
        aria-label="Actions"
        style={place ?? { left: 0, top: 0, visibility: 'hidden' }}
      >
        {objects.length === 0 ? (
          <p className="ws-picker-none">This isn't an interaction in the app's code.</p>
        ) : (
          objects.map((object) => (
            <section key={`${object.component}/${object.element}[${object.name}]`}>
              <h4>
                {object.name} <span className="ws-muted">{object.element} in {object.component}</span>
              </h4>
              {object.actions.map((action) => {
                const feature = featureOf(action.key);
                return (
                  <button key={action.key} type="button" className="ws-picker-action" disabled={!feature} onClick={() => feature && onPick(feature.key)}>
                    <span className="ws-picker-event">{plainEvent(action.event)}</span>
                    <code>{action.event}</code>
                    <span className="ws-picker-feature">{feature ? featureLabel(feature) : 'No feature yet'}</span>
                  </button>
                );
              })}
            </section>
          ))
        )}
      </div>
    </>
  );
}

/** Above the element, else beside it, else below it, kept inside the area. */
export function placeAround(anchor: Box, width: number, height: number, areaWidth: number, areaHeight: number) {
  const clampX = (left: number) => Math.max(GAP, Math.min(left, areaWidth - width - GAP));
  const clampY = (top: number) => Math.max(GAP, Math.min(top, areaHeight - height - GAP));
  const centeredX = clampX(anchor.left + anchor.width / 2 - width / 2);
  const right = anchor.left + anchor.width;
  const bottom = anchor.top + anchor.height;

  if (anchor.top - height - GAP >= GAP) return { left: centeredX, top: anchor.top - height - GAP };
  if (right + GAP + width <= areaWidth - GAP) return { left: right + GAP, top: clampY(anchor.top) };
  if (anchor.left - GAP - width >= GAP) return { left: anchor.left - GAP - width, top: clampY(anchor.top) };
  return { left: centeredX, top: clampY(bottom + GAP) };
}
