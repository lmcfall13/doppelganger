import type { GraphNode } from '@doppelganger/extractor/schema';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { createContext, useContext } from 'react';
import { roleFamily, type Group, type RoleFamily } from './collapse';

export interface Actions {
  toggle(groupId: string): void;
  select(processId: string): void;
}

export const ActionsContext = createContext<Actions>({ toggle: () => {}, select: () => {} });

export type ProcessFlowNode = Node<{ node: GraphNode; label: string; detail: string; selected: boolean }, 'process'>;
export type BoxFlowNode = Node<{ group: Group; inside: number }, 'box'>;
export type FrameFlowNode = Node<{ group: Group; collapsible: boolean }, 'frame'>;

const FAMILIES: RoleFamily[] = ['handler', 'middleware', 'implements', 'plain'];

const LEVEL_NAMES = { app: 'app', package: 'package', folder: 'folder', owner: 'owner' };

function Handles() {
  return (
    <>
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </>
  );
}

export function ProcessNode({ id, data }: NodeProps<ProcessFlowNode>) {
  const { select } = useContext(ActionsContext);
  const family = roleFamily(data.node.role);
  return (
    <div className={`process role-${family} phase-${data.node.phase}${data.selected ? ' is-selected' : ''}`}>
      <Handles />
      <button type="button" className="process-body" onClick={() => select(id)} title={id}>
        <span className="process-name">{data.label}</span>
        <span className="process-detail">{data.detail}</span>
      </button>
    </div>
  );
}

export function BoxNode({ data }: NodeProps<BoxFlowNode>) {
  const { toggle } = useContext(ActionsContext);
  const { group, inside } = data;
  return (
    <div className={`box level-${group.level}`}>
      <Handles />
      <button type="button" className="box-body" onClick={() => toggle(group.id)} aria-label={`Open ${group.label}`}>
        <span className="box-title">
          <span className="box-name">{group.label}</span>
          <span className="level">{LEVEL_NAMES[group.level]}</span>
        </span>
        <span className="role-bar" aria-hidden="true">
          {FAMILIES.filter((f) => group.roles[f] > 0).map((f) => (
            <span key={f} className={`role-${f}`} style={{ flexGrow: group.roles[f] }} />
          ))}
        </span>
        <span className="box-detail">
          {group.total} {group.total === 1 ? 'process' : 'processes'}
          {inside > 0 ? `, ${inside} ${inside === 1 ? 'edge' : 'edges'} inside` : ''}
        </span>
      </button>
    </div>
  );
}

export function FrameNode({ data }: NodeProps<FrameFlowNode>) {
  const { toggle } = useContext(ActionsContext);
  const { group } = data;
  return (
    <div className={`frame level-${group.level}`}>
      <div className="frame-header">
        {data.collapsible ? (
          <button type="button" className="frame-toggle" onClick={() => toggle(group.id)} aria-label={`Close ${group.label}`}>
            −
          </button>
        ) : null}
        <span className="frame-name">{group.label}</span>
        {group.level === 'app' ? null : <span className="level">{LEVEL_NAMES[group.level]}</span>}
      </div>
    </div>
  );
}

export const nodeTypes = { process: ProcessNode, box: BoxNode, frame: FrameNode };
