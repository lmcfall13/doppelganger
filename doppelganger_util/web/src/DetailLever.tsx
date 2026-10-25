import { useRef } from 'react';
import { GEARS, type Gear } from './collapse';

// A five-detent lever, like a plane's flap lever: least detail on the left,
// every process on the right. Arrow keys move it one detent.
export function DetailLever({ value, onChange }: { value: Gear; onChange(gear: Gear): void }) {
  const detents = useRef<(HTMLButtonElement | null)[]>([]);
  const index = GEARS.indexOf(value);

  const move = (to: number) => {
    const next = Math.max(0, Math.min(GEARS.length - 1, to));
    onChange(GEARS[next]);
    detents.current[next]?.focus();
  };

  return (
    <div
      className="lever"
      role="radiogroup"
      aria-label="Level of detail"
      onKeyDown={(e) => {
        const step = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
        if (step !== undefined) {
          e.preventDefault();
          move(index + step);
        } else if (e.key === 'Home' || e.key === 'End') {
          e.preventDefault();
          move(e.key === 'Home' ? 0 : GEARS.length - 1);
        }
      }}
    >
      <div className="lever-track" aria-hidden="true">
        <span className="lever-knob" style={{ left: `calc(${index} * var(--detent))` }} />
      </div>
      {GEARS.map((gear, i) => (
        <button
          key={gear}
          ref={(el) => {
            detents.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === index}
          tabIndex={i === index ? 0 : -1}
          className={`lever-detent${i === index ? ' is-current' : ''}`}
          onClick={() => onChange(gear)}
        >
          <span className="lever-notch" aria-hidden="true" />
          {gear}
        </button>
      ))}
    </div>
  );
}
