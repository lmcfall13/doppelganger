import { useCallback, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  label: string;
  /** Called with how far the pointer moved down, in pixels, since the last call. */
  onResize: (deltaY: number) => void;
  className?: string;
}

/** A bar between two panels that drags up and down to change their sizes. */
export function Splitter({ label, onResize, className }: Props) {
  const [lastY, setLastY] = useState<number | null>(null);

  const end = useCallback((event: PointerEvent<HTMLDivElement>) => {
    setLastY(null);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    document.body.classList.remove('ws-resizing');
  }, []);

  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={label}
      title={label}
      tabIndex={0}
      className={`ws-splitter${lastY !== null ? ' ws-dragging' : ''}${className ? ` ${className}` : ''}`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        // The app's frame would swallow the pointer while dragging over it.
        document.body.classList.add('ws-resizing');
        setLastY(event.clientY);
      }}
      onPointerMove={(event) => {
        if (lastY === null) return;
        onResize(event.clientY - lastY);
        setLastY(event.clientY);
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key === 'ArrowUp') onResize(-16);
        else if (event.key === 'ArrowDown') onResize(16);
        else return;
        event.preventDefault();
      }}
    >
      <span aria-hidden="true" />
    </div>
  );
}

/** A size remembered in this browser between visits. Storage can be missing; that's fine. */
export function useStoredSize(key: string, initial: number): [number, (update: (size: number) => number) => void] {
  const [size, setSize] = useState(() => {
    try {
      const saved = Number(localStorage.getItem(key));
      return Number.isFinite(saved) && saved > 0 ? saved : initial;
    } catch {
      return initial;
    }
  });
  const update = useCallback(
    (change: (size: number) => number) =>
      setSize((current) => {
        const next = Math.round(change(current));
        try {
          localStorage.setItem(key, String(next));
        } catch {
          // Not remembered this time.
        }
        return next;
      }),
    [key],
  );
  return [size, update];
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}
