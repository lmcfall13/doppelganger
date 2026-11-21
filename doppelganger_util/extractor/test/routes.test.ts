import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { miniApp, repoRoot } from '../src/config';
import { findRoutes } from '../src/routes';
import type { Graph } from '../src/schema';

const graph: Graph = JSON.parse(readFileSync(new URL('../../graph.json', import.meta.url), 'utf8'));

describe('the real todo app', () => {
  const found = findRoutes({ repoRoot, root: miniApp.root, client: miniApp.client, graph });
  const routes = Object.fromEntries(found.map((item) => [item.key.slice(item.key.indexOf('#') + 1), item.routes]));

  // What the app really sent when each interaction was performed in a browser.
  it('finds the same routes the app really sends', () => {
    expect(routes).toEqual({
      'LoginScreen/Button[Log in]/onPress': ['GET /todos', 'POST /auth/login'],
      'LoginScreen/TextInput[Password]/onSubmitEditing': ['GET /todos', 'POST /auth/login'],
      'LoginScreen/TextInput[Username]/onSubmitEditing': ['GET /todos', 'POST /auth/login'],
      'AddTodoForm/Button[Add]/onPress': ['POST /todos'],
      'AddTodoForm/TextInput[New todo]/onSubmitEditing': ['POST /todos'],
      'TodoItem/Pressable[onToggle]/onPress': ['PATCH /todos/:id'],
      'TodoItem/Pressable[Delete]/onPress': ['DELETE /todos/:id'],
      'TodoListScreen/Button[Stats]/onPress': [],
      'TodoListScreen/Button[Log out]/onPress': [],
    });
  });

  it("records Log in's path: the request, then the token it sets running the effect that loads the list", () => {
    const { client } = found.find((item) => item.name === 'Log in')!;
    const kinds = client.edges.map((edge) => `${client.nodes[edge.from].label} ${edge.kind} ${client.nodes[edge.to].label}`);
    expect(kinds).toContain('login requests POST /auth/login');
    expect(kinds).toContain('signIn sets token');
    expect(kinds).toContain('token runs useEffect');
    expect(kinds).toContain('getTodos requests GET /todos');
  });

  it('names the function each interaction runs, so Enter and the button are one feature', () => {
    const handlers = Object.fromEntries(found.map((item) => [item.key.slice(item.key.indexOf('#') + 1), item.handler]));
    expect(handlers).toEqual({
      'LoginScreen/Button[Log in]/onPress': 'mobile/src/screens/LoginScreen.tsx#LoginScreen.submit',
      'LoginScreen/TextInput[Password]/onSubmitEditing': 'mobile/src/screens/LoginScreen.tsx#LoginScreen.submit',
      'LoginScreen/TextInput[Username]/onSubmitEditing': 'mobile/src/screens/LoginScreen.tsx#LoginScreen.submit',
      'AddTodoForm/Button[Add]/onPress': 'mobile/src/components/AddTodoForm.tsx#AddTodoForm.submit',
      'AddTodoForm/TextInput[New todo]/onSubmitEditing': 'mobile/src/components/AddTodoForm.tsx#AddTodoForm.submit',
      'TodoListScreen/Button[Log out]/onPress': 'mobile/src/state/AuthContext.tsx#AuthProvider.signOut',
      'TodoItem/Pressable[onToggle]/onPress': null,
      'TodoItem/Pressable[Delete]/onPress': null,
      'TodoListScreen/Button[Stats]/onPress': null,
    });
  });

  it('can read every request in the app', () => {
    expect(found.flatMap((item) => item.unresolved)).toEqual([]);
  });

  it('gives the same result on every run', () => {
    expect(findRoutes({ repoRoot, root: miniApp.root, client: miniApp.client, graph })).toEqual(found);
  });
});

describe('the rules', () => {
  const fixtures = path.dirname(fileURLToPath(new URL('./fixtures/routes/', import.meta.url)));
  const handler = (entry: string) => ({ package: 'server', file: 'a', lines: [1, 2] as [number, number], owner: null, role: 'handler' as const, phase: 'request' as const, entry });
  const stub: Graph = {
    root: 'app',
    packages: ['server'],
    nodes: { a: handler('GET /a'), b: handler('GET /b'), del: handler('DELETE /a/:id') },
    calls: {},
    next: {},
    unresolved: {},
  };
  const found = findRoutes({ repoRoot: fixtures, root: '.', client: 'routes', graph: stub });
  const named = (name: string) => {
    const item = found.find((candidate) => candidate.name === name);
    if (!item) throw new Error(`no interaction named ${name}`);
    return item;
  };

  it('follows state through a context, useCallback and useEffect', () => {
    expect(named('Sign in A').routes).toEqual(['GET /a']);
  });

  it('keeps two states with the same name apart', () => {
    expect(named('Sign in A').routes).not.toContain('GET /b');
    expect(named('Sign in B').routes).toEqual(['GET /b']);
  });

  it('knows a guard stops the request when the state is set to null', () => {
    expect(named('Sign out A').routes).toEqual([]);
    expect(named('Sign out B').routes).toEqual([]);
  });

  it("follows a destructured prop and a props.name prop to the parent's function", () => {
    expect(named('Remove').routes).toEqual(['DELETE /a/:id']);
    expect(named('Save').routes).toEqual(['DELETE /a/:id']);
  });

  it('finds nothing for an action that never reaches the server', () => {
    expect(named('Nothing')).toMatchObject({ routes: [], unresolved: [] });
  });

  it('names a shared function the same for every element that runs it', () => {
    expect(named('Save it').handler).toBe('routes/src/Screen.tsx#Screen.save');
    expect(named('Note').handler).toBe('routes/src/Screen.tsx#Screen.save');
  });

  it('names a function shared through a context after the provider that defines it', () => {
    expect(named('Sign in A').handler).toBe('routes/src/state.tsx#AProvider.signIn');
  });

  it('gives no name to an inline function, or to a prop that receives different functions', () => {
    expect(named('Remove').handler).toBeNull();
    expect(named('Nothing').handler).toBeNull();
    expect(named('Twice').handler).toBeNull();
  });

  // The client path: what the action runs in the app on its way to the requests.
  const edges = (name: string) => {
    const { client } = named(name);
    return client.edges.map((edge) => `${client.nodes[edge.from].kind}:${client.nodes[edge.from].label} ${edge.kind} ${client.nodes[edge.to].kind}:${client.nodes[edge.to].label}`);
  };

  it('records the path from the button through state and an effect to the request', () => {
    expect(edges('Sign in B')).toEqual([
      'event:Sign in B · onPress calls function:signInB',
      'function:signInB sets state:token',
      'state:token runs effect:useEffect',
      'effect:useEffect calls function:listB',
      'function:listB requests request:GET /b',
    ]);
  });

  it('stops the path where a guard stops the code', () => {
    expect(edges('Sign out B')).toEqual(['event:Sign out B · onPress calls function:signOutB', 'function:signOutB sets state:token', 'state:token runs effect:useEffect']);
  });

  it("names a function written inline in a parent's JSX after its prop", () => {
    expect(edges('Remove')).toEqual([
      'event:Remove · onPress calls function:onGo={…}',
      'function:onGo={…} calls function:removeA',
      'function:removeA requests request:DELETE /a/:id',
    ]);
  });

  it('records opening another screen, and an action that stays in the app', () => {
    expect(edges('Go')).toEqual(['event:Go · onPress navigates navigate:Other']);
    expect(edges('Nothing')).toEqual([]);
    expect(Object.keys(named('Nothing').client.nodes)).toEqual([named('Nothing').key]);
  });

  it('reports what it cannot read, and never guesses', () => {
    expect(named('Direct').routes).toEqual([]);
    expect(named('Direct').unresolved[0].why).toMatch(/direct request/);
    expect(named('Computed').routes).toEqual([]);
    expect(named('Computed').unresolved[0].why).toMatch(/not written in the code/);
    expect(named('Missing').routes).toEqual([]);
    expect(named('Missing').unresolved[0]).toMatchObject({ file: 'routes/src/api.ts', why: 'No handler serves GET /nope' });
  });
});
