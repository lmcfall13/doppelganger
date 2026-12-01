import type { EdgeRef, ProposedEdge } from '@doppelganger/extractor/schema';
import type { KnowledgeService, ProposalNodeInput } from '../knowledge/service';
import { ApiError, flag, isObject, match, optionalList, readObject, send, stringList, text, type Routes } from './common';

// The explanation layer's routes. The rules themselves are in knowledge/service.ts.
//
// GET    /api/explanations                          everything: glossary, each feature's explanation, and the scopes
// GET    /api/glossary                              the glossary, with what uses each term
// POST   /api/glossary                              add a term {name, explanation?, stages?}
// PATCH  /api/glossary/:id                          change a term
// DELETE /api/glossary/:id                          remove a term no function uses
// GET    /api/features/:key/explanation            one feature's explanation and what is not explained yet
// PUT    /api/features/:key/annotations/:node      {stage, part, key?, note?}
// DELETE /api/features/:key/annotations/:node
// PUT    /api/features/:key/titles/:term           {title}; an empty title removes it
// POST   /api/features/:key/selections             {name, text?, nodes?, edges?}
// PATCH  /api/selections/:id
// DELETE /api/selections/:id
// POST   /api/features/:key/proposals              {nodes, edges}
// POST   /api/scopes                               save the part of the graph to show, {title, nodes, screen?, feature?}
// GET    /api/scopes/:id                           a scope, its proposals, and what its feature has not explained of it
// POST   /api/scopes/:id/feature                   make a scope belong to a feature, {feature} (null for none)
// POST   /api/scopes/:id/proposals                 a proposal over a scope, {nodes, edges}
// PATCH  /api/proposals/:id                         the user's edits to an open proposal
// POST   /api/proposals/:id/approve
// POST   /api/proposals/:id/cancel                 by the user or the agent

export function knowledgeRoutes(knowledge: KnowledgeService): Routes {
  return async ({ req, res, method, pathname, checkWrite, checkOrigin }) => {
    let p: Record<string, string> | null;

    if (pathname === '/api/explanations' && method === 'GET') {
      send(res, 200, knowledge.explanations());
      return true;
    }

    if (pathname === '/api/glossary') {
      if (method === 'GET') {
        send(res, 200, knowledge.glossary());
        return true;
      }
      if (method === 'POST') {
        checkWrite();
        const body = await readObject(req);
        send(res, 201, knowledge.addTerm({ name: text(body, 'name', true), explanation: text(body, 'explanation'), stages: optionalList(body, 'stages') }));
        return true;
      }
    }

    if ((p = match('/api/glossary/:id', pathname))) {
      if (method === 'PATCH') {
        checkWrite();
        const body = await readObject(req);
        send(res, 200, knowledge.updateTerm(p.id, { name: text(body, 'name'), explanation: text(body, 'explanation'), stages: optionalList(body, 'stages') }));
        return true;
      }
      if (method === 'DELETE') {
        checkOrigin();
        knowledge.removeTerm(p.id);
        send(res, 200, { removed: p.id });
        return true;
      }
    }

    if ((p = match('/api/features/:key/explanation', pathname)) && method === 'GET') {
      send(res, 200, knowledge.feature(p.key));
      return true;
    }

    if ((p = match('/api/features/:key/annotations/:node', pathname))) {
      if (method === 'PUT') {
        checkWrite();
        const body = await readObject(req);
        send(res, 200, knowledge.annotate(p.key, p.node, { stage: text(body, 'stage', true), part: text(body, 'part', true), key: flag(body, 'key'), note: text(body, 'note') }));
        return true;
      }
      if (method === 'DELETE') {
        checkOrigin();
        knowledge.unannotate(p.key, p.node);
        send(res, 200, { removed: p.node });
        return true;
      }
    }

    if ((p = match('/api/features/:key/titles/:term', pathname)) && method === 'PUT') {
      checkWrite();
      const body = await readObject(req);
      knowledge.setTitle(p.key, p.term, text(body, 'title', true));
      send(res, 200, knowledge.feature(p.key));
      return true;
    }

    if ((p = match('/api/features/:key/selections', pathname)) && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, knowledge.addSelection(p.key, { name: text(body, 'name', true), text: text(body, 'text'), nodes: optionalList(body, 'nodes'), edges: edges(body.edges) }));
      return true;
    }

    if ((p = match('/api/selections/:id', pathname))) {
      if (method === 'PATCH') {
        checkWrite();
        const body = await readObject(req);
        send(res, 200, knowledge.updateSelection(p.id, { name: text(body, 'name'), text: text(body, 'text'), nodes: optionalList(body, 'nodes'), edges: edges(body.edges) }));
        return true;
      }
      if (method === 'DELETE') {
        checkOrigin();
        knowledge.removeSelection(p.id);
        send(res, 200, { removed: p.id });
        return true;
      }
    }

    if ((p = match('/api/features/:key/proposals', pathname)) && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, knowledge.propose(p.key, { nodes: proposalNodes(body.nodes), edges: proposalEdges(body.edges) }));
      return true;
    }

    if (pathname === '/api/scopes' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      const nodes = body.nodes === undefined ? [] : stringList(body.nodes, 'nodes');
      send(res, 201, knowledge.setScope({ title: text(body, 'title', true), nodes, screen: text(body, 'screen') ?? null, feature: text(body, 'feature') ?? null }));
      return true;
    }

    if ((p = match('/api/scopes/:id', pathname)) && method === 'GET') {
      send(res, 200, knowledge.scope(p.id));
      return true;
    }

    if ((p = match('/api/scopes/:id/feature', pathname)) && method === 'POST') {
      checkWrite();
      send(res, 200, knowledge.linkScope(p.id, text(await readObject(req), 'feature') ?? null));
      return true;
    }

    if ((p = match('/api/scopes/:id/proposals', pathname)) && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      send(res, 201, knowledge.proposeOnScope(p.id, { nodes: proposalNodes(body.nodes), edges: proposalEdges(body.edges) }));
      return true;
    }

    if ((p = match('/api/proposals/:id', pathname)) && method === 'PATCH') {
      checkWrite();
      const body = await readObject(req);
      send(res, 200, knowledge.reviseProposal(p.id, { nodes: proposalNodes(body.nodes), edges: proposalEdges(body.edges) }));
      return true;
    }

    if ((p = match('/api/proposals/:id/approve', pathname)) && method === 'POST') {
      checkOrigin();
      send(res, 200, knowledge.approveProposal(p.id));
      return true;
    }

    if ((p = match('/api/proposals/:id/cancel', pathname)) && method === 'POST') {
      checkOrigin();
      send(res, 200, knowledge.cancelProposal(p.id));
      return true;
    }

    return false;
  };
}

function edges(value: unknown): EdgeRef[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ApiError(400, 'edges must be a list');
  return value.map((edge) => {
    if (!isObject(edge) || typeof edge.from !== 'string' || typeof edge.to !== 'string') throw new ApiError(400, 'Each edge needs from and to');
    return { from: edge.from, to: edge.to };
  });
}

function proposalNodes(value: unknown): ProposalNodeInput[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ApiError(400, 'nodes must be a list');
  return value.map((node): ProposalNodeInput => {
    if (!isObject(node)) throw new ApiError(400, 'Each node must be an object');
    if (node.change === 'add') {
      if (typeof node.name !== 'string' || !node.name || typeof node.file !== 'string' || !node.file) throw new ApiError(400, 'A node to add needs a name and a file');
      return { change: 'add', name: node.name, file: node.file };
    }
    if (node.change === 'remove') {
      if (typeof node.id !== 'string') throw new ApiError(400, 'A node to remove needs its id');
      return { change: 'remove', id: node.id };
    }
    throw new ApiError(400, 'Each node needs change: add or remove');
  });
}

function proposalEdges(value: unknown): ProposedEdge[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) throw new ApiError(400, 'edges must be a list');
  return value.map((edge): ProposedEdge => {
    if (!isObject(edge) || typeof edge.from !== 'string' || typeof edge.to !== 'string') throw new ApiError(400, 'Each edge needs from and to');
    if (edge.kind !== 'calls' && edge.kind !== 'next') throw new ApiError(400, 'Each edge needs kind: calls or next');
    if (edge.change !== 'add' && edge.change !== 'remove') throw new ApiError(400, 'Each edge needs change: add or remove');
    return { from: edge.from, to: edge.to, kind: edge.kind, change: edge.change };
  });
}
