import { useCallback, useState, type KeyboardEvent, type PointerEvent } from 'react';

interface Props {
  label: string;
  /**
   * Called with how far the pointer moved since the last call, in pixels: down for a
   * horizontal bar, right for a vertical one.
   */
  onResize: (delta: number) => void;
  /** A horizontal bar (the default) drags up and down; a vertical one drags left and right. */
  orientation?: 'horizontal' | 'vertical';
  className?: string;
}

/** A bar between two panels that drags to change their sizes. */
export function Splitter({ label, onResize, orientation = 'horizontal', className }: Props) {
  const [last, setLast] = useState<number | null>(null);
  const vertical = orientation === 'vertical';
  const at = (event: PointerEvent<HTMLDivElement>) => (vertical ? event.clientX : event.clientY);

  const end = useCallback((event: PointerEvent<HTMLDivElement>) => {
    setLast(null);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    document.body.classList.remove('ws-resizing', 'ws-resizing-x');
  }, []);

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      title={label}
      tabIndex={0}
      className={`ws-splitter${vertical ? ' ws-splitter-x' : ''}${last !== null ? ' ws-dragging' : ''}${className ? ` ${className}` : ''}`}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
        // The app's frame would swallow the pointer while dragging over it.
        document.body.classList.add('ws-resizing');
        if (vertical) document.body.classList.add('ws-resizing-x');
        setLast(at(event));
      }}
      onPointerMove={(event) => {
        if (last === null) return;
        onResize(at(event) - last);
        setLast(at(event));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
        const back = vertical ? 'ArrowLeft' : 'ArrowUp';
        const forward = vertical ? 'ArrowRight' : 'ArrowDown';
        if (event.key === back) onResize(-16);
        else if (event.key === forward) onResize(16);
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
