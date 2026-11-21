import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { templatesDir } from '@doppelganger/extractor';
import { AgentFailed, type AgentBackend, type AgentRequest } from '../src/agent';
import { AppError, createBuiltApps, type AppInfo } from '../src/builtApps';

const example: AppInfo = { slug: 'todo-app', name: 'To-do app', description: '', root: 'examples/todo-app', kind: 'example' };

function setup(answer: (request: AgentRequest) => Promise<string>) {
  const asked: AgentRequest[] = [];
  const runs: AgentRequest[] = [];
  const agent: AgentBackend = {
    name: 'fake',
    ask: (request) => {
      asked.push(request);
      return answer(request);
    },
    run: async (request) => {
      runs.push(request);
      return { summary: 'ok', durationMs: 1, costUsd: null };
    },
  };
  const repoRoot = mkdtempSync(path.join(tmpdir(), 'dg-describe-'));
  const built = createBuiltApps({ repoRoot, appsDir: path.join(repoRoot, 'apps'), templateDir: path.join(templatesDir, 'expo-app'), example, agent, typecheck: async () => [] });
  return { built, asked, runs, repoRoot };
}

const home = (built: ReturnType<typeof setup>['built']) => built.screens('groceries').screens.find((s) => s.name === 'Home')!;

describe("a screen's description", () => {
  it('is written by the agent, in words only, when the screen is made', async () => {
    const { built, asked } = setup(async () => '"Where roommates see the shared list."');
    built.create({ name: 'Groceries', description: 'A shared grocery list', screens: ['Home'] });
    expect(home(built).descriptionFrom).toBe('generating');

    await built.settled();
    expect(home(built)).toMatchObject({ description: 'Where roommates see the shared list.', descriptionFrom: 'generated' });
    expect(asked[0].prompt).toContain('What it is: A shared grocery list');
  });

  it("is the person's once they edit it, and generating never replaces it", async () => {
    const { built } = setup(async () => 'A guess.');
    built.create({ name: 'Groceries', screens: ['Home'] });
    await built.settled();

    expect(built.setDescription('groceries', 'Home', 'Shows what to buy this week.').screens[0]).toMatchObject({ descriptionFrom: 'person' });
    expect(() => built.describe('groceries', 'Home')).toThrow(AppError);
    expect(home(built).description).toBe('Shows what to buy this week.');

    built.describe('groceries', 'Home', true);
    await built.settled();
    expect(home(built)).toMatchObject({ description: 'A guess.', descriptionFrom: 'generated' });
  });

  it('keeps what a person wrote while the agent was still writing', async () => {
    let release!: (text: string) => void;
    const { built } = setup(() => new Promise((resolve) => (release = resolve)));
    built.create({ name: 'Groceries', screens: ['Home'] });
    await new Promise((resolve) => setTimeout(resolve, 0));
    built.setDescription('groceries', 'Home', 'Mine.');
    release('The agent’s.');
    await built.settled();
    expect(home(built)).toMatchObject({ description: 'Mine.', descriptionFrom: 'person' });
  });

  it('says why when it could not be written', async () => {
    const { built } = setup(async () => {
      throw new AgentFailed('no credit');
    });
    built.create({ name: 'Groceries', screens: ['Home'] });
    await built.settled();
    expect(home(built)).toMatchObject({ descriptionFrom: 'none', descriptionError: 'no credit' });
  });

  it("is handed to the agent as the screen's requirement when it writes the screen", async () => {
    const { built, runs } = setup(async () => 'A guess.');
    built.create({ name: 'Groceries', screens: ['Home'] });
    await built.settled();
    built.setDescription('groceries', 'Home', 'Shows what to buy this week.');
    await built.writeScreen('groceries', 'Home', 'Add a list');
    expect(runs[0].prompt).toContain('written by the person building the app. Treat it as the requirement');
    expect(runs[0].prompt).toContain('Shows what to buy this week.');
  });
});

describe('renaming a screen', () => {
  it('changes its title and heading, and keeps its route name and description', async () => {
    const { built, repoRoot } = setup(async () => 'A guess.');
    built.create({ name: 'Groceries', screens: ['Home', 'List'] });
    built.addLink('groceries', 'Home', 'List');
    built.setDescription('groceries', 'List', 'The list.');

    const after = built.rename('groceries', 'List', 'This week');
    expect(after.screens.find((s) => s.name === 'List')).toMatchObject({ title: 'This week', description: 'The list.' });
    expect(after.screens[0].links).toEqual(['List']);
    expect(readFileSync(path.join(repoRoot, 'apps/groceries/src/screens/ListScreen.tsx'), 'utf8')).toContain('<Text style={styles.title}>This week</Text>');
  });
});
