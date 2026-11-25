import { Handle, Position, type Edge, type EdgeProps } from '@xyflow/react';
import type { DataItem, DataKind, ScreenMap } from '../projects';

// What moves between the screens on Build, drawn like Blueprint nodes (vault/Decisions/0037):
// each data item a screen needs is a pin on its left, each it provides is a pin on its right,
// and a wire runs from the screen that provides an item to each screen that needs it. A person
// draws these here; the agent draws them with Build's tools, through the same API. Where a
// card's rows and pins sit comes from mapLayout.ts (cardHeight, pinY), so the CSS and the
// layout agree.

export const KIND_TEXT: Record<DataKind, string> = { link: 'passed when a screen opens', app: 'kept app-wide', server: 'loaded from the server' };
export const KIND_SHORT: Record<DataKind, string> = { link: 'Passed on', app: 'App-wide', server: 'From server' };

/** Handle ids for a data pin: needs on the left, provides on the right. */
export const needHandle = (item: string) => `need:${item}`;
export const giveHandle = (item: string) => `give:${item}`;
export const itemOfHandle = (handle: string | null | undefined) => (handle && /^(need|give):/.test(handle) ? handle.slice(5) : null);

/** How many pin rows a node shows: its needs and provides sit side by side. */
export const pinRows = (node: { needs: string[]; provides: string[] }) => Math.max(node.needs.length, node.provides.length);

/** The needs of a screen that some wire feeds. */
export function wiredNeeds(map: ScreenMap | null, node: string): Set<string> {
  return new Set((map?.wires ?? []).filter(wire => wire.to === node).map(wire => wire.item));
}

/** The pin rows on a card. Each pin is coloured by its item's kind; a need nothing feeds is hollow. */
export function PinRows({ needs, provides, data, wired, connectable }: { needs: string[]; provides: string[]; data: DataItem[]; wired: Set<string>; connectable: boolean }) {
  const rows = Math.max(needs.length, provides.length);
  if (!rows) return null;
  const kind = (item: string) => data.find(d => d.name === item)?.kind ?? 'app';
  return (
    <div className="ws-bv-pins">
      {Array.from({ length: rows }, (_, row) => {
        const need = needs[row];
        const give = provides[row];
        return (
          <div className="ws-bv-pin-row" key={row}>
            <span className="ws-bv-pin-cell">
              {need ? (
                <>
                  <Handle
                    type="target"
                    position={Position.Left}
                    id={needHandle(need)}
                    isConnectable={connectable}
                    className={`ws-bv-dpin ws-bv-dpin-${kind(need)}${wired.has(need) ? '' : ' ws-bv-dpin-open'}`}
                  />
                  <span className={`ws-bv-dpin-label${wired.has(need) ? '' : ' ws-bv-dpin-missing'}`} title={wired.has(need) ? `Needs ${need} (${KIND_TEXT[kind(need)]})` : `Needs ${need}, and nothing provides it yet`}>
                    {need}
                    {wired.has(need) ? null : <span aria-label="nothing provides it"> !</span>}
                  </span>
                </>
              ) : null}
            </span>
            <span className="ws-bv-pin-cell ws-bv-pin-cell-out">
              {give ? (
                <>
                  <span className="ws-bv-dpin-label" title={`Provides ${give} (${KIND_TEXT[kind(give)]}). Drag onto a node that needs it`}>
                    {give}
                  </span>
                  <Handle type="source" position={Position.Right} id={giveHandle(give)} isConnectable={connectable} className={`ws-bv-dpin ws-bv-dpin-${kind(give)}`} />
                </>
              ) : null}
            </span>
          </div>
        );
      })}
    </div>
  );
}

export type DataFlowEdge = Edge<{ kind: DataKind; item: string }, 'data'>;

/** A data wire: a curve from a provides pin to a needs pin, in the item's colour. */
export function DataEdge({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<DataFlowEdge>) {
  const dx = Math.max(40, Math.abs(targetX - sourceX) * 0.5);
  const d = `M${sourceX},${sourceY} C${sourceX + dx},${sourceY} ${targetX - dx},${targetY} ${targetX},${targetY}`;
  return (
    <g className={`ws-bv-wire ws-bv-wire-${data?.kind ?? 'app'}`}>
      <title>{data?.item}</title>
      <path data-edge-id={id} d={d} />
    </g>
  );
}

/** Above the map: show or hide the data pins, and what each pin colour means. */
export function DataBar({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <div className="ws-bv-databar">
      <div className="ws-seg" role="group" aria-label="Data on the map">
        <button type="button" aria-pressed={!on} onClick={() => onToggle(false)}>
          Flow
        </button>
        <button type="button" aria-pressed={on} onClick={() => onToggle(true)}>
          Flow + data
        </button>
      </div>
      {on ? (
        <span className="ws-bv-legend" aria-label="Pin colours">
          {(Object.keys(KIND_SHORT) as DataKind[]).map(kind => (
            <span key={kind} className={`ws-bv-legend-item ws-bv-dpin-${kind}`} title={KIND_TEXT[kind]}>
              <i /> {KIND_SHORT[kind]}
            </span>
          ))}
          <span className="ws-bv-legend-item ws-bv-dpin-open" title="A need nothing provides yet">
            <i /> Not provided
          </span>
        </span>
      ) : null}
    </div>
  );
}
