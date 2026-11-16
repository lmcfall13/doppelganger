import { useLayoutEffect, useRef, useState } from 'react';
import type { FeatureView } from '@doppelganger/extractor/schema';
import { plainEvent, type InspectedObject, type UnbuiltTarget } from './inspect';
import { featureLabel } from './labels';

interface Props {
  /** Where it opens, in the app frame's coordinates. */
  x: number;
  y: number;
  objects: InspectedObject[];
  /** A button that runs no code, which can be built. Only for apps built in Doppelgänger. */
  unbuilt: UnbuiltTarget | null;
  onStartBuilding: (target: UnbuiltTarget) => void;
  featureOf: (interactionKey: string) => FeatureView | undefined;
  onPick: (featureKey: string) => void;
  onClose: () => void;
}

/** The object that was clicked, and what can be done to it. Picking an action opens its feature. */
export function ActionPicker({ x, y, objects, unbuilt, onStartBuilding, featureOf, onPick, onClose }: Props) {
  // Opens at the click, moved in as far as it takes to stay inside the phone's screen.
  const ref = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: x, top: y });
  useLayoutEffect(() => {
    const picker = ref.current;
    const area = picker?.offsetParent as HTMLElement | null;
    if (!picker || !area) return;
    setPlace({
      left: Math.max(8, Math.min(x, area.clientWidth - picker.offsetWidth - 8)),
      top: Math.max(8, Math.min(y, area.clientHeight - picker.offsetHeight - 8)),
    });
  }, [x, y, objects]);

  return (
    <>
      <div className="ws-picker-backdrop" onClick={onClose} />
      <div ref={ref} className="ws-picker" role="dialog" aria-label="Actions" style={place}>
        {objects.length === 0 && unbuilt ? (
          <section className="ws-picker-unbuilt">
            <h4>
              {unbuilt.text} <span className="ws-muted">{unbuilt.element} in {unbuilt.screen}Screen</span>
            </h4>
            <p>Not built yet: nothing runs when it is pressed.</p>
            <button type="button" className="ws-picker-action ws-picker-build" onClick={() => onStartBuilding(unbuilt)}>
              Start building it →
            </button>
          </section>
        ) : objects.length === 0 ? (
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
