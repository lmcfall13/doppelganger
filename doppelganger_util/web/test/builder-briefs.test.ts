import { describe, expect, it } from 'vitest';
import { claimed, contractRows, waitingOnYou } from '../src/builder/Briefs';
import type { DesignBrief } from '../src/projects';

// Design briefs on the Design tab (vault/Decisions/0040).

const brief = (id: string, status: DesignBrief['status']): DesignBrief => ({
  id,
  title: id,
  summary: '',
  screens: [],
  routes: [],
  files: [],
  limits: '',
  status,
  note: '',
  created: '',
  updated: '',
});

describe('the contract shown before a brief is handed off', () => {
  it("is every open route, with the brief's notes where it has them, whatever the parameters are called", () => {
    expect(contractRows(['POST /todos', 'DELETE /todos/:id'], [{ route: 'delete /todos/:todoId', takes: '', returns: 'nothing', why: 'Delete' }, { route: 'GET /old', takes: '', returns: '', why: '' }])).toEqual([
      { route: 'POST /todos', takes: '', returns: '', why: '' },
      { route: 'delete /todos/:todoId', takes: '', returns: 'nothing', why: 'Delete' },
    ]);
  });
});

describe('routes another brief already carries', () => {
  it("are left out, unless this brief's notes name them, and only rows with something written are claimed", () => {
    const rows = contractRows(['GET /me/profile', 'POST /friends'], [{ route: 'GET /me/profile', takes: '', returns: 'MyProfile', why: '' }], ['POST /friends', 'GET /me/profile']);
    expect(rows.map(row => row.route)).toEqual(['GET /me/profile']);
    expect(claimed([...rows, { route: 'PATCH /me/profile', takes: ' ', returns: '', why: '' }]).map(row => row.route)).toEqual(['GET /me/profile']);
  });
});

describe('briefs waiting on the person', () => {
  it('are drafts, ones sent back for design, and built ones to test', () => {
    const all = [brief('b1', 'draft'), brief('b2', 'building'), brief('b3', 'needs_design'), brief('b4', 'testing'), brief('b5', 'done')];
    expect(waitingOnYou(all).map(each => each.id)).toEqual(['b1', 'b3', 'b4']);
  });
});
