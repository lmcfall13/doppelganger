import { Handle, Position, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react';
import { useState } from 'react';
import type { DataItem, DataKind, DataWire, ScreenMap, StorageKind, StorageNode } from '../projects';
import { Icon } from '../workstation/icons';

// What moves between the screens on Build, drawn like Blueprint nodes (vault/Decisions/0036):
// each data item a node needs is a pin on its left, each it provides is a pin on its right,
// and a wire runs from a provider to each node that needs the item. Storage (device storage,
// app state, the server) is a node of its own with the same pins. A person draws these here;
// the agent draws them with Build's tools, through the same API. Where a card's rows and pins
// sit comes from mapLayout.ts (cardHeight, pinY), so the CSS and the layout agree.

export const KIND_TEXT: Record<DataKind, string> = { link: 'passed when a screen opens', app: 'kept app-wide', server: 'loaded from the server' };
export const KIND_SHORT: Record<DataKind, string> = { link: 'Passed on', app: 'App-wide', server: 'From server' };
export const STORAGE_TEXT: Record<StorageKind, string> = { device: 'On the device', app: 'App state', server: 'Server', other: 'Storage' };
export const STORAGE_PRESETS: { title: string; kind: StorageKind; description: string }[] = [
  { title: 'Device storage', kind: 'device', description: 'Kept on the phone: secure storage and preferences' },
  { title: 'App state', kind: 'app', description: 'Kept in memory while the app runs' },
  { title: 'Server', kind: 'server', description: "The project's server and its database" },
];

/** Handle ids for a data pin: needs on the left, provides on the right. */
export const needHandle = (item: string) => `need:${item}`;
export const giveHandle = (item: string) => `give:${item}`;
export const itemOfHandle = (handle: string | null | undefined) => (handle && /^(need|give):/.test(handle) ? handle.slice(5) : null);

/** How many pin rows a node shows: its needs and provides sit side by side. */
export const pinRows = (node: { needs: string[]; provides: string[] }) => Math.max(node.needs.length, node.provides.length);

/** The needs of `node` that some wire feeds. */
export function wiredNeeds(map: ScreenMap | null, node: string): Set<string> {
  return new Set((map?.wires ?? []).filter(wire => wire.to === node).map(wire => wire.item));
}

/** Every node a node has a data wire to or from, for placing storage under them. */
export function wiredTo(wires: DataWire[], node: string): string[] {
  return wires.flatMap(wire => (wire.from === node ? [wire.to] : wire.to === node ? [wire.from] : []));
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

export type StorageFlowNode = Node<{ storage: StorageNode; data: DataItem[]; wired: Set<string>; showPins: boolean; target: boolean }, 'storage'>;

/** Somewhere the app keeps data: a node of its own, with the same pins as a screen. */
export function StorageCard({ data }: NodeProps<StorageFlowNode>) {
  const { storage, showPins, target } = data;
  const kept = new Set([...storage.needs, ...storage.provides]).size;
  return (
    <div className={`ws-bv-node ws-bv-node-storage ws-bv-storage-${storage.kind}${target ? ' ws-bv-drop' : ''}`}>
      <div className="ws-bv-node-kind">
        <span className="ws-bv-storage-kind">
          <Icon.db /> {STORAGE_TEXT[storage.kind]}
        </span>
      </div>
      <div className="ws-bv-node-body">
        <div className="ws-bv-node-title">{storage.title}</div>
        {storage.description ? <div className="ws-bv-node-desc">{storage.description}</div> : null}
      </div>
      {showPins ? <PinRows needs={storage.needs} provides={storage.provides} data={data.data} wired={data.wired} connectable /> : null}
      <div className="ws-bv-node-links">{target ? 'Drop to wire it here' : kept ? `Keeps ${kept} item${kept > 1 ? 's' : ''}` : 'Keeps nothing yet'}</div>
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

/** Above the map: show or hide the data pins, add storage, and what each pin colour means. */
export function DataBar({ on, onToggle, onAddStorage }: { on: boolean; onToggle: (on: boolean) => void; onAddStorage: (input: { title: string; kind: StorageKind; description?: string }) => Promise<unknown> }) {
  const [custom, setCustom] = useState<string | null>(null);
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
      {custom === null ? (
        <select
          className="ws-bv-link-pick"
          value=""
          aria-label="Add storage"
          onChange={e => {
            const value = e.target.value;
            if (value === 'other') setCustom('');
            else {
              const preset = STORAGE_PRESETS.find(p => p.title === value);
              if (preset) void onAddStorage(preset).catch(() => undefined);
            }
          }}
        >
          <option value="">+ Add storage…</option>
          {STORAGE_PRESETS.map(p => (
            <option key={p.title} value={p.title}>
              {p.title}
            </option>
          ))}
          <option value="other">Other…</option>
        </select>
      ) : (
        <form
          className="ws-bv-databar-form"
          onSubmit={e => {
            e.preventDefault();
            if (custom.trim()) void onAddStorage({ title: custom.trim(), kind: 'other' }).then(() => setCustom(null), () => undefined);
          }}
        >
          <input autoFocus value={custom} onChange={e => setCustom(e.target.value)} onKeyDown={e => e.key === 'Escape' && setCustom(null)} placeholder="Storage name" aria-label="Storage name" />
          <button type="submit" className="ws-btn" disabled={!custom.trim()}>
            Add
          </button>
        </form>
      )}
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
