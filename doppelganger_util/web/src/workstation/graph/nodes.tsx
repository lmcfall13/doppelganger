import { memo, type ComponentType } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { GraphNode } from '@doppelganger/extractor/schema';
import { roleFamily, type RoleFamily } from '../../collapse';
import type { NodeMark } from '../useTraceRunner';
import type { ConstraintStatus } from '../types';
import { Icon } from '../icons';
import type { Frame } from './model';

export interface CodeNodeData extends Record<string, unknown> {
  node: GraphNode;
  label: string;
  on: boolean;
  mark?: NodeMark;
  /** Non-zero while the trace dot sits on this node; a new value replays the ring. */
  pulse: number;
  selected: boolean;
  constraints?: { count: number; status: ConstraintStatus };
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

export const CodeNodeView = memo(function CodeNodeView({ data }: NodeProps<CodeFlowNode>) {
  const { node, label, on, mark, pulse, selected, constraints } = data;
  const family = roleFamily(node.role);
  const cls = ['ws-node', `role-${family}`, on && 'ws-on', mark && `ws-${mark}`, pulse > 0 && 'ws-cur', selected && 'ws-sel']
    .filter(Boolean)
    .join(' ');
  const worst = constraints?.status === 'fail' ? 'ws-fail' : constraints?.status === 'pass' ? 'ws-pass' : '';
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
      {constraints && constraints.count > 0 && (
        <div className="ws-n-badges">
          <span className={`ws-nb ws-c ${worst}`} title={`${constraints.count} constraint${constraints.count > 1 ? 's' : ''}`}>
            <Icon.shieldSm />
            {constraints.count}
          </span>
        </div>
      )}
      {pulse > 0 && <span key={pulse} className="ws-n-ring" />}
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
