import { memo, type ComponentType } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { ClientNodeKind, GraphNode } from '@doppelganger/extractor/schema';
import { roleFamily, type RoleFamily } from '../../collapse';
import { Icon } from '../icons';
import type { Frame } from './model';

export interface CodeNodeData extends Record<string, unknown> {
  node: GraphNode;
  label: string;
  on: boolean;
  selected: boolean;
  /** Set for code in the app itself, drawn by its kind instead of its server role. */
  client?: ClientNodeKind;
}

export interface FrameData extends Record<string, unknown> {
  frame: Frame;
}

export type CodeFlowNode = Node<CodeNodeData, 'code'>;
export type FrameFlowNode = Node<FrameData, 'frame'>;

const GLYPH: Record<RoleFamily, ComponentType> = {
  handler: Icon.route,
  middleware: Icon.gate,
  implements: Icon.db,
  plain: Icon.fn,
};

export function RoleGlyph({ family }: { family: RoleFamily }) {
  const G = GLYPH[family];
  return (
    <span className="ws-n-glyph" aria-hidden="true">
      <G />
    </span>
  );
}

const basename = (f: string) => f.split('/').pop() ?? f;

const CLIENT_GLYPH: Record<ClientNodeKind, ComponentType> = {
  event: Icon.play,
  function: Icon.fn,
  state: Icon.db,
  effect: Icon.refresh,
  navigate: Icon.arrowUp,
  request: Icon.route,
};

const CLIENT_META: Record<ClientNodeKind, string> = {
  event: 'what the person does',
  function: 'function',
  state: 'state',
  effect: 'runs when state changes',
  navigate: 'opens a screen',
  request: 'request to the server',
};

export const CodeNodeView = memo(function CodeNodeView({ data }: NodeProps<CodeFlowNode>) {
  const { node, label, on, selected, client } = data;
  if (client) {
    const G = CLIENT_GLYPH[client];
    const cls = ['ws-node', `client-${client}`, on && 'ws-on', selected && 'ws-sel'].filter(Boolean).join(' ');
    return (
      <div className={cls} role="button" aria-label={label}>
        <Handle type="target" position={Position.Left} isConnectable={false} className="ws-handle" />
        <span className="ws-n-rail" />
        <span className="ws-n-glyph" aria-hidden="true">
          <G />
        </span>
        <div className="ws-n-body">
          <div className="ws-n-name">{label}</div>
          <div className="ws-n-meta">
            {CLIENT_META[client]}
            {node.file ? ` · ${basename(node.file)}:${node.lines[0]}` : ''}
          </div>
        </div>
        <Handle type="source" position={Position.Right} isConnectable={false} className="ws-handle" />
      </div>
    );
  }
  const family = roleFamily(node.role);
  const cls = ['ws-node', `role-${family}`, on && 'ws-on', selected && 'ws-sel'].filter(Boolean).join(' ');
  return (
    <div className={cls} role="button" aria-label={label}>
      <Handle type="target" position={Position.Left} isConnectable={false} className="ws-handle" />
      <span className="ws-n-rail" />
      <RoleGlyph family={family} />
      <div className="ws-n-body">
        <div className="ws-n-name">{label}</div>
        <div className="ws-n-meta">
          {node.role} · {basename(node.file)}
        </div>
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} className="ws-handle" />
    </div>
  );
});

export const FrameNodeView = memo(function FrameNodeView({ data }: NodeProps<FrameFlowNode>) {
  const { frame } = data;
  return (
    <div className={`ws-frame${frame.outer ? ' ws-outer' : ''}`}>
      <div className="ws-frame-label">
        <span>{frame.label}</span>
        <em>{frame.kind}</em>
      </div>
    </div>
  );
});
