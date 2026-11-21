import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { templatesDir } from '@doppelganger/extractor';
import { AgentFailed, claudeCli, cleanEnv, type AgentBackend } from '../src/agent';
import { AppError, createBuiltApps, LINKS_MARKER, type AppInfo } from '../src/builtApps';

const example: AppInfo = { slug: 'todo-app', name: 'To-do app', description: '', root: 'examples/todo-app', kind: 'example' };
const run = { summary: 'Done.', durationMs: 1, costUsd: null };

function setup(agent: AgentBackend, typeErrors: string[] = []) {
  const repoRoot = mkdtempSync(path.join(tmpdir(), 'dg-agent-'));
  const built = createBuiltApps({
    repoRoot,
    appsDir: path.join(repoRoot, 'apps'),
    templateDir: path.join(templatesDir, 'expo-app'),
    example,
    agent,
    typecheck: async () => typeErrors,
  });
  built.create({ name: 'Habits', screens: ['Today', 'Settings'] });
  built.addLink('habits', 'Today', 'Settings');
  const file = (rel: string) => path.join(repoRoot, 'apps/habits', rel);
  return { built, file };
}

/** An agent that adds a line to the screen, and can be told to misbehave. */
function fakeAgent(misbehave?: (cwd: string) => void): AgentBackend & { prompts: string[] } {
  const prompts: string[] = [];
  return {
    name: 'fake',
    prompts,
    ask: async () => 'A screen for trying things.',
    async run(request) {
      prompts.push(`${request.rules}\n---\n${request.prompt}`);
      const target = path.join(request.cwd, 'src/screens/TodayScreen.tsx');
      writeFileSync(target, readFileSync(target, 'utf8').replace('<Text style={styles.title}>', '<Text style={styles.title}>{/* streak */}'));
      misbehave?.(request.cwd);
      return run;
    },
  };
}

describe('the agent writing a screen', () => {
  it('tells the agent which file, what to keep, and what was asked', async () => {
    const agent = fakeAgent();
    const { built } = setup(agent);
    const result = await built.writeScreen('habits', 'Today', 'Show a streak counter');

    expect(result.problems).toEqual([]);
    expect(result.restored).toEqual([]);
    expect(agent.prompts[0]).toContain('Change only src/screens/TodayScreen.tsx');
    expect(agent.prompts[0]).toContain(LINKS_MARKER);
    expect(agent.prompts[0]).toContain('Do this: Show a streak counter');
  });

  it('puts back any other file the agent touched', async () => {
    const { built, file } = setup(
      fakeAgent((cwd) => {
        writeFileSync(path.join(cwd, 'App.tsx'), 'broken');
        writeFileSync(path.join(cwd, 'src/extra.ts'), 'export {};');
      }),
    );
    const original = readFileSync(file('App.tsx'), 'utf8');
    const result = await built.writeScreen('habits', 'Today', 'Anything');

    expect(result.restored.sort()).toEqual(['App.tsx', 'src/extra.ts']);
    expect(readFileSync(file('App.tsx'), 'utf8')).toBe(original);
  });

  it('says plainly when the screen lost its links, its marker, or no longer typechecks', async () => {
    const { built } = setup(
      fakeAgent((cwd) => {
        const target = path.join(cwd, 'src/screens/TodayScreen.tsx');
        writeFileSync(target, readFileSync(target, 'utf8').replace(LINKS_MARKER, '').replace("navigation.navigate('Settings')", 'undefined'));
      }),
      ['Type error: TodayScreen.tsx(3,1): error TS2304'],
    );
    const result = await built.writeScreen('habits', 'Today', 'Anything');

    expect(result.problems).toHaveLength(3);
    expect(result.problems[0]).toContain('links cannot be added');
    expect(result.problems[1]).toBe('Today no longer opens Settings');
    expect(result.problems[2]).toContain('TS2304');
  });

  it('undoes its last run, once', async () => {
    const { built, file } = setup(fakeAgent());
    const original = readFileSync(file('src/screens/TodayScreen.tsx'), 'utf8');
    await built.writeScreen('habits', 'Today', 'Anything');
    expect(readFileSync(file('src/screens/TodayScreen.tsx'), 'utf8')).not.toBe(original);

    built.undo('habits');
    expect(readFileSync(file('src/screens/TodayScreen.tsx'), 'utf8')).toBe(original);
    expect(() => built.undo('habits')).toThrow(AppError);
  });

  it('keeps a screen the agent made, adds it to the app, and links it', async () => {
    const { built, file } = setup(
      fakeAgent((cwd) => {
        const screens = path.join(cwd, 'src/screens');
        writeFileSync(
          path.join(screens, 'StreakDetailsScreen.tsx'),
          `import { Text, View } from 'react-native';\nimport type { ScreenProps } from '../navigation';\n\nexport function StreakDetailsScreen({ navigation }: ScreenProps) {\n  return (\n    <View>\n      <Text style={styles.title}>Streak details</Text>\n      ${LINKS_MARKER}\n    </View>\n  );\n}\n`,
        );
        const today = path.join(screens, 'TodayScreen.tsx');
        writeFileSync(today, readFileSync(today, 'utf8').replace(LINKS_MARKER, `<Text onPress={() => navigation.navigate('StreakDetails')}>Streak</Text>\n      ${LINKS_MARKER}`));
        // It was told not to touch the registry; this goes back, and Doppelgänger adds the screen itself.
        writeFileSync(path.join(screens, 'index.ts'), 'broken');
      }),
    );
    const result = await built.writeScreen('habits', 'Today', 'Add a streak details page');

    expect(result.added).toEqual(['StreakDetails']);
    expect(result.restored).toEqual(['src/screens/index.ts']);
    expect(result.problems).toEqual([]);
    expect(result.screens.unlisted).toEqual([]);
    expect(result.screens.screens.map((s) => s.name)).toEqual(['Today', 'Settings', 'StreakDetails']);
    expect(result.screens.screens[0].links).toEqual(['Settings', 'StreakDetails']);
    await built.settled();

    // Undo takes the new screen away again.
    const map = built.undo('habits');
    expect(map.screens.map((s) => s.name)).toEqual(['Today', 'Settings']);
    expect(map.unlisted).toEqual([]);
    expect(existsSync(file('src/screens/StreakDetailsScreen.tsx'))).toBe(false);
  });

  it('tells the agent it may make new screens, and how', async () => {
    const agent = fakeAgent();
    const { built } = setup(agent);
    await built.writeScreen('habits', 'Today', 'Anything');
    expect(agent.prompts[0]).toContain('src/screens/<Name>Screen.tsx');
    expect(agent.prompts[0]).toContain('never edit src/screens/index.ts');
  });

  it('says so when a screen opens one that does not exist', async () => {
    const { built } = setup(
      fakeAgent((cwd) => {
        const today = path.join(cwd, 'src/screens/TodayScreen.tsx');
        writeFileSync(today, readFileSync(today, 'utf8').replace(LINKS_MARKER, `<Text onPress={() => navigation.navigate('Nowhere')}>Go</Text>\n      ${LINKS_MARKER}`));
      }),
    );
    const result = await built.writeScreen('habits', 'Today', 'Anything');
    expect(result.problems).toEqual(['Today opens Nowhere, which is not a screen']);
  });

  it('turns an agent failure into a 502 with its message', async () => {
    const { built } = setup({ name: 'fake', ask: async () => 'x', run: () => Promise.reject(new AgentFailed('no credit')) });
    await expect(built.writeScreen('habits', 'Today', 'Anything')).rejects.toMatchObject({ status: 502, message: 'no credit' });
  });
});

describe('the Claude Code CLI backend', () => {
  // A stand-in for `claude` that prints what the real one prints in JSON mode.
  function fakeCli(result: object) {
    const dir = mkdtempSync(path.join(tmpdir(), 'dg-cli-'));
    const script = path.join(dir, 'claude');
    writeFileSync(script, `#!/usr/bin/env node\nprocess.stdout.write(JSON.stringify(${JSON.stringify(result)}));\n`);
    chmodSync(script, 0o755);
    return { cwd: dir, backend: claudeCli({ command: script }) };
  }

  it('returns what the agent said it did', async () => {
    const { cwd, backend } = fakeCli({ is_error: false, result: 'Added a counter.', total_cost_usd: 0.02, duration_ms: 900 });
    await expect(backend.run({ cwd, prompt: 'x', rules: 'y' })).resolves.toEqual({ summary: 'Added a counter.', durationMs: 900, costUsd: 0.02 });
  });

  it('explains a login with no credit, instead of passing the raw error on', async () => {
    const { cwd, backend } = fakeCli({ is_error: true, result: 'Credit balance is too low' });
    await expect(backend.run({ cwd, prompt: 'x', rules: 'y' })).rejects.toThrow(/\/login/);
  });

  it("drops the settings a parent Claude session would pass down, and keeps an API key", () => {
    expect(cleanEnv({ PATH: '/bin', CLAUDE_CODE_SIMPLE: '1', CLAUDECODE: '1', ANTHROPIC_BASE_URL: 'x', ANTHROPIC_API_KEY: 'k' })).toEqual({ PATH: '/bin', ANTHROPIC_API_KEY: 'k' });
  });
});
