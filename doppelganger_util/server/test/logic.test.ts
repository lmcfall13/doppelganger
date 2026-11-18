import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { templatesDir } from '@doppelganger/extractor';
import type { LogicDraft, LogicNode } from '@doppelganger/extractor/schema';
import { createBuiltApps, LINKS_MARKER, type AppInfo } from '../src/builtApps';
import { buildLogic, emptyScaffolds, ELEMENTS_START, LOGIC_START, LogicError } from '../src/logic';

const example: AppInfo = { slug: 'todo-app', name: 'To-do app', description: '', root: 'examples/todo-app', kind: 'example' };

/** A fresh screen file, as the template writes it. */
function screen(): string {
  const repoRoot = mkdtempSync(path.join(tmpdir(), 'dg-logic-'));
  const built = createBuiltApps({ repoRoot, appsDir: path.join(repoRoot, 'apps'), templateDir: path.join(templatesDir, 'expo-app'), example });
  built.create({ name: 'Counter', screens: ['Home', 'Done'] });
  return readFileSync(path.join(repoRoot, 'apps/counter/src/screens/HomeScreen.tsx'), 'utf8');
}

const at = (y: number) => ({ x: 0, y });
const node = (id: string, kind: LogicNode['kind'], y: number, rest: Partial<LogicNode> = {}): LogicNode => ({ id, kind, position: at(y), ...rest });

const draft: LogicDraft = {
  nodes: [
    node('b', 'button', 0, { text: 'Add one' }),
    node('s', 'setState', 0, { state: 'count', change: 'add 1' }),
    node('f', 'scaffold', 50, { text: 'save the count' }),
    node('n', 'navigate', 100, { screen: 'Done' }),
    node('v', 'show', 200, { state: 'count' }),
  ],
  wires: [
    { from: 'b', to: 's' },
    { from: 's', to: 'f' },
    { from: 'f', to: 'n' },
  ],
};

describe('building a logic graph into a screen', () => {
  it('writes the state, a handler that runs each wired step in order, and the elements', () => {
    const { code, emptyScaffolds: empty } = buildLogic(screen(), 'HomeScreen', draft, LINKS_MARKER);

    expect(code).toContain("import { useState } from 'react';");
    expect(code).toContain('const [count, setCount] = useState(0);');
    expect(code).toMatch(/function onAddOnePress\(\) \{\n\s+setCount\(\(value\) => value \+ 1\);\n\s+saveTheCount\(\);\n\s+navigation\.navigate\('Done'\);\n\s+\}/);
    expect(code).toContain('<Pressable onPress={onAddOnePress}');
    expect(code).toContain('<Text style={{ fontSize: 18 }}>count: {String(count)}</Text>');
    expect(code).toContain(LINKS_MARKER);
    expect(empty).toEqual([{ name: 'saveTheCount', description: 'save the count' }]);
  });

  it('rebuilds only its own blocks, and keeps what was written into a scaffold', () => {
    const first = buildLogic(screen(), 'HomeScreen', draft, LINKS_MARKER).code;
    const filled = first.replace(/(\/\/ Doppelgänger scaffold: save the count)\n/, '$1\n    console.log(count);\n');
    const renamed: LogicDraft = { ...draft, nodes: draft.nodes.map((n) => (n.id === 'b' ? { ...n, text: 'Plus' } : n)) };
    const second = buildLogic(filled, 'HomeScreen', renamed, LINKS_MARKER);

    expect(second.code.split(LOGIC_START)).toHaveLength(2);
    expect(second.code.split(ELEMENTS_START)).toHaveLength(2);
    expect(second.code).toContain('function onPlusPress()');
    expect(second.code).not.toContain('onAddOnePress');
    expect(second.code).toContain('console.log(count);');
    expect(second.emptyScaffolds).toEqual([]);
  });

  it('toggles and sets values, and declares a state only shown', () => {
    const { code } = buildLogic(
      screen(),
      'HomeScreen',
      {
        nodes: [
          node('b', 'button', 0, { text: 'Go' }),
          node('t', 'setState', 0, { state: 'on', change: 'toggle' }),
          node('s', 'setState', 10, { state: 'label', change: 'set to', value: "it's on" }),
          node('v', 'show', 20, { state: 'score' }),
        ],
        wires: [
          { from: 'b', to: 't' },
          { from: 'b', to: 's' },
        ],
      },
      LINKS_MARKER,
    );
    expect(code).toContain('const [on, setOn] = useState(false);');
    expect(code).toContain("setLabel('it\\'s on');");
    expect(code).toContain('const [score, setScore] = useState(0);');
  });

  it('says what is missing instead of guessing', () => {
    expect(() => buildLogic(screen(), 'HomeScreen', { nodes: [node('n', 'navigate', 0)], wires: [] }, LINKS_MARKER)).toThrow(LogicError);
    expect(() => buildLogic(screen().replace(LINKS_MARKER, ''), 'HomeScreen', draft, LINKS_MARKER)).toThrow(/nowhere to go/);
    expect(() => buildLogic(screen(), 'OtherScreen', draft, LINKS_MARKER)).toThrow(/Could not find/);
  });

  it('finds a scaffold only while it holds nothing but its description', () => {
    expect(emptyScaffolds('function a() {\n  // Doppelgänger scaffold: do a\n}\nfunction b() {\n  // Doppelgänger scaffold: do b\n  b2();\n}')).toEqual([
      { name: 'a', description: 'do a' },
    ]);
  });
});

describe('Build on a screen', () => {
  function app(agentRuns: string[]) {
    const repoRoot = mkdtempSync(path.join(tmpdir(), 'dg-build-'));
    const built = createBuiltApps({
      repoRoot,
      appsDir: path.join(repoRoot, 'apps'),
      templateDir: path.join(templatesDir, 'expo-app'),
      example,
      typecheck: async () => [],
      agent: {
        name: 'fake',
        ask: async () => 'A screen for counting.',
        async run(request) {
          agentRuns.push(request.prompt);
          const file = path.join(request.cwd, 'src/screens/HomeScreen.tsx');
          const { writeFileSync } = await import('node:fs');
          writeFileSync(file, readFileSync(file, 'utf8').replace(/(\/\/ Doppelgänger scaffold: [^\n]*\n)/, '$1    setCount(0);\n'));
          return { summary: 'Filled it in.', durationMs: 1, costUsd: null };
        },
      },
    });
    built.create({ name: 'Counter', screens: ['Home', 'Done'] });
    return { built, file: path.join(repoRoot, 'apps/counter/src/screens/HomeScreen.tsx') };
  }

  it('saves the draft, writes it into the code, and has the agent fill in the scaffold', async () => {
    const runs: string[] = [];
    const { built, file } = app(runs);
    built.saveDraft('counter', 'Home', draft);
    expect(built.getDraft('counter', 'Home')).toEqual(draft);

    const result = await built.buildScreen('counter', 'Home');
    expect(result.scaffolds).toEqual([{ name: 'saveTheCount', description: 'save the count' }]);
    expect(runs[0]).toContain('- saveTheCount(): save the count');
    expect(runs[0]).toContain('count (set with setCount)');
    expect(result.agent?.run.summary).toBe('Filled it in.');
    expect(readFileSync(file, 'utf8')).toContain('setCount(0);');
    // The navigate step is a link the screen graph reads back.
    expect(result.screens.screens[0].links).toEqual(['Done']);
  });

  it('does not call the agent when nothing is left to write', async () => {
    const runs: string[] = [];
    const { built } = app(runs);
    built.saveDraft('counter', 'Home', { nodes: draft.nodes.filter((n) => n.kind !== 'scaffold'), wires: [{ from: 'b', to: 's' }] });
    const result = await built.buildScreen('counter', 'Home');
    expect(runs).toEqual([]);
    expect(result.agent).toBeNull();
  });
});

describe('a button already on the screen', () => {
  const withButton = () =>
    screen().replace(
      LINKS_MARKER,
      `<Pressable style={styles.link}>\n        <Text style={styles.linkText}>Invite a friend</Text>\n      </Pressable>\n      ${LINKS_MARKER}`,
    );
  const adoptDraft: LogicDraft = {
    nodes: [node('b', 'button', 0, { text: 'Invite a friend', existing: true }), node('n', 'navigate', 10, { screen: 'Done' })],
    wires: [{ from: 'b', to: 'n' }],
  };

  it('is wired to its handler instead of being added again', () => {
    const { code } = buildLogic(withButton(), 'HomeScreen', adoptDraft, LINKS_MARKER);
    expect(code).toContain('<Pressable style={styles.link} onPress={onInviteAFriendPress}>');
    expect(code.match(/Invite a friend/g)).toHaveLength(1);
    expect(code).toMatch(/function onInviteAFriendPress\(\) \{\n\s+navigation\.navigate\('Done'\);/);
  });

  it('replaces an onPress that did nothing, and keeps working on a rebuild', () => {
    const once = buildLogic(withButton().replace('<Pressable style={styles.link}>', '<Pressable style={styles.link} onPress={() => {}}>'), 'HomeScreen', adoptDraft, LINKS_MARKER).code;
    const twice = buildLogic(once, 'HomeScreen', adoptDraft, LINKS_MARKER).code;
    expect(twice).toContain('onPress={onInviteAFriendPress}');
    expect(twice).not.toContain('() => {}');
  });

  it('says so when the button is not on the screen', () => {
    expect(() => buildLogic(screen(), 'HomeScreen', adoptDraft, LINKS_MARKER)).toThrow(/Could not find a button reading "Invite a friend"/);
  });
});
