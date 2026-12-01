import { useState } from 'react';
import type { AppGraph, Proposal } from '@doppelganger/extractor/schema';
import { routeOf } from '@doppelganger/extractor/queries';
import { nodeLabel } from './labels';
import { reviseProposal } from './graph/proposal';

interface Props {
  proposals: Proposal[];
  graph: AppGraph;
  onApprove: (proposal: Proposal) => void;
  onCancel: (proposal: Proposal) => void;
  /** Saves the user's edits. Resolves true once saved. */
  onRevise: (proposal: Proposal, input: ReturnType<typeof reviseProposal>) => Promise<boolean>;
}

/** The feature's live proposals, over the canvas: what each changes, with Approve and Cancel. */
export function ProposalBar({ proposals, graph, onApprove, onCancel, onRevise }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  if (proposals.length === 0) return null;
  return (
    <div className="ws-proposals" role="region" aria-label="Proposals">
      {proposals.map((proposal) =>
        editing === proposal.id ? (
          <ProposalEditor
            key={proposal.id}
            proposal={proposal}
            graph={graph}
            onDone={() => setEditing(null)}
            onSave={async (input) => {
              if (await onRevise(proposal, input)) setEditing(null);
            }}
          />
        ) : (
          <div key={proposal.id} className={`ws-proposal ws-proposal-${proposal.status}`}>
            <div className="ws-proposal-text">
              <b>{proposal.status === 'approved' ? 'Approved' : 'Proposed'}</b> <span className="ws-muted">{proposal.id}</span>
              <div className="ws-proposal-summary">{summary(proposal)}</div>
              {proposal.status === 'approved' && <div className="ws-muted">Waiting for the code to match it.</div>}
            </div>
            <div className="ws-proposal-actions">
              {proposal.status === 'open' && (
                <>
                  <button type="button" className="ws-btn ws-sm" onClick={() => setEditing(proposal.id)}>
                    Edit
                  </button>
                  <button type="button" className="ws-btn ws-sm ws-primary" onClick={() => onApprove(proposal)}>
                    Approve
                  </button>
                </>
              )}
              <button type="button" className="ws-btn ws-sm" onClick={() => onCancel(proposal)}>
                Cancel
              </button>
            </div>
          </div>
        ),
      )}
    </div>
  );
}

function summary(proposal: Proposal): string {
  const count = (items: { change: string }[], change: string) => items.filter((item) => item.change === change).length;
  const parts = [
    [count(proposal.nodes, 'add'), 'function', 'adds'],
    [count(proposal.nodes, 'remove'), 'function', 'removes'],
    [count(proposal.edges, 'add'), 'edge', 'adds'],
    [count(proposal.edges, 'remove'), 'edge', 'removes'],
  ] as const;
  return parts
    .filter(([n]) => n > 0)
    .map(([n, what, verb]) => `${verb} ${n} ${what}${n === 1 ? '' : 's'}`)
    .join(', ');
}

function ProposalEditor({ proposal, graph, onDone, onSave }: { proposal: Proposal; graph: AppGraph; onDone: () => void; onSave: (input: ReturnType<typeof reviseProposal>) => void }) {
  const [dropNodes, setDropNodes] = useState<Set<string>>(new Set());
  const [dropEdges, setDropEdges] = useState<Set<number>>(new Set());
  const [names, setNames] = useState<Map<string, string>>(new Map());
  const label = (id: string) => (graph.nodes[id] ? nodeLabel(id, graph.nodes[id], routeOf(graph, id)) : (proposal.nodes.find((n) => n.id === id)?.name ?? id));
  const toggle = <T,>(set: Set<T>, value: T) => {
    const next = new Set(set);
    if (next.has(value)) next.delete(value);
    else next.add(value);
    return next;
  };
  return (
    <div className="ws-proposal ws-proposal-editing">
      <div className="ws-proposal-text">
        <b>Edit {proposal.id}</b> <span className="ws-muted">Untick what to leave out. Ghost functions can be renamed.</span>
        <ul className="ws-proposal-items">
          {proposal.nodes.map((node) => (
            <li key={node.id}>
              <label>
                <input type="checkbox" checked={!dropNodes.has(node.id)} onChange={() => setDropNodes((s) => toggle(s, node.id))} />
                {node.change === 'add' ? 'Add ' : 'Remove '}
              </label>
              {node.change === 'add' ? (
                <input
                  className="ws-proposal-name"
                  value={names.get(node.id) ?? node.name}
                  onChange={(event) => setNames((m) => new Map(m).set(node.id, event.target.value))}
                  aria-label={`Name of ${node.name}`}
                />
              ) : (
                <code>{label(node.id)}</code>
              )}
              <span className="ws-muted"> {node.file}</span>
            </li>
          ))}
          {proposal.edges.map((edge, index) => (
            <li key={`${edge.from}>${edge.to}:${index}`}>
              <label>
                <input type="checkbox" checked={!dropEdges.has(index)} onChange={() => setDropEdges((s) => toggle(s, index))} />
                {edge.change === 'add' ? 'Add ' : 'Remove '}
                {edge.kind} edge{' '}
              </label>
              <code>{label(edge.from)}</code> → <code>{label(edge.to)}</code>
            </li>
          ))}
        </ul>
      </div>
      <div className="ws-proposal-actions">
        <button type="button" className="ws-btn ws-sm ws-primary" onClick={() => onSave(reviseProposal(proposal, { nodes: dropNodes, edges: dropEdges }, names))}>
          Save
        </button>
        <button type="button" className="ws-btn ws-sm" onClick={onDone}>
          Back
        </button>
      </div>
    </div>
  );
}
