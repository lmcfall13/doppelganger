import { memo, type ComponentType } from 'react';
import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { AnnotationStatus, GraphNode } from '@doppelganger/extractor/schema';
import { roleFamily, type RoleFamily } from '../../collapse';
import { Icon } from '../icons';
import type { Frame, TableNode } from './model';
import type { ZoomBox } from './zoom';

/** How a function is explained in the open feature, shown on its node at the Code zoom. */
export interface CodeExplain {
  /** "Stage › Part", with the feature's titles where it has them. */
  line: string;
  key: boolean;
  status: AnnotationStatus;
}

/** A proposal's mark on a node: a ghost it adds, or an existing node it removes. */
export type ProposalMark = 'add' | 'remove';

export interface CodeNodeData extends Record<string, unknown> {
  node: GraphNode;
  label: string;
  on: boolean;
  selected: boolean;
  explain?: CodeExplain;
  proposal?: ProposalMark;
}

export interface FrameData extends Record<string, unknown> {
  frame: Frame;
}

export interface BoxNodeData extends Record<string, unknown> {
  box: ZoomBox;
  on: boolean;
}

export type CodeFlowNode = Node<CodeNodeData, 'code'>;
export type FrameFlowNode = Node<FrameData, 'frame'>;
export type BoxFlowNode = Node<BoxNodeData, 'box'>;

export interface TableNodeData extends Record<string, unknown> {
  table: TableNode;
  on: boolean;
  /** Its functions are being shown: every function in the server that uses it. */
  focus: boolean;
}

export type TableFlowNode = Node<TableNodeData, 'table'>;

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
  const { node, label, on, selected, explain, proposal } = data;
  const family = roleFamily(node.role);
  const cls = [
    'ws-node',
    `role-${family}`,
    on && 'ws-on',
    selected && 'ws-sel',
    proposal === 'add' && 'ws-ghost',
    proposal === 'remove' && 'ws-removed',
  ]
    .filter(Boolean)
    .join(' ');
  const name = `${explain?.key ? '★ ' : ''}${label}`;
  return (
    <div className={cls} role="button" aria-label={label}>
      <Handle type="target" position={Position.Left} isConnectable={false} className="ws-handle" />
      <span className="ws-n-rail" />
      <RoleGlyph family={family} />
      <div className="ws-n-body">
        <div className="ws-n-name">{name}</div>
        <div className="ws-n-meta" title={explain ? `${node.role} · ${basename(node.file)}` : undefined}>
          {explain ? explain.line : `${node.role} · ${basename(node.file)}`}
        </div>
      </div>
      {(explain?.status === 'check' || proposal) && (
        <div className="ws-n-badges">
          {explain?.status === 'check' && (
            <span className="ws-nb ws-check" title="The code changed after this was explained">
              check
            </span>
          )}
          {proposal === 'add' && <span className="ws-nb ws-proposed">proposed</span>}
          {proposal === 'remove' && <span className="ws-nb ws-proposed-gone">proposed gone</span>}
        </div>
      )}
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

/** A stage or part at the Story and Parts zooms, holding some functions. */
export const BoxNodeView = memo(function BoxNodeView({ data }: NodeProps<BoxFlowNode>) {
  const { box, on } = data;
  const count = box.members.length;
  return (
    <div className={`ws-box ws-box-${box.kind}${on ? ' ws-on' : ''}`} role="button" aria-label={box.label} title={box.explanation || undefined}>
      <Handle type="target" position={Position.Left} isConnectable={false} className="ws-handle" />
      <div className="ws-box-label">{box.label}</div>
      {box.sub && <div className="ws-box-sub">{box.sub}</div>}
      <div className="ws-box-meta">
        {count} function{count === 1 ? '' : 's'}
        {box.keys ? ` · ${box.keys} ★` : ''}
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} className="ws-handle" />
    </div>
  );
});
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** A database table. It only receives lines: from each function that changes it or reads it. */
export const TableNodeView = memo(function TableNodeView({ data }: NodeProps<TableFlowNode>) {
  const { table, on, focus } = data;
  const used = `Changed by ${plural(table.changedBy, 'function')}, only read by ${plural(table.readBy, 'function')}, in the whole server.`;
  return (
    <div
      className={`ws-node ws-table${on ? ' ws-on' : ''}${focus ? ' ws-sel' : ''}`}
      role="button"
      aria-label={`Table ${table.name}`}
      aria-pressed={focus}
      title={`${used} ${focus ? 'Click to go back.' : 'Click to show every function that uses it.'}`}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} className="ws-handle" />
      <span className="ws-n-rail" />
      <span className="ws-n-glyph" aria-hidden="true">
        <Icon.db />
      </span>
      <div className="ws-n-body">
        <div className="ws-n-name">{table.name}</div>
        <div className="ws-n-meta">
          table · {table.changedBy} change · {table.readBy} read
        </div>
      </div>
    </div>
  );
});
