import { spawn } from 'node:child_process';

// The one way Doppelganger asks a coding agent to change an app. The backend is
// swappable: today it is the Claude Code CLI (`claude -p`), signed in with the
// person's own account, so no API key lives in the repo. Another CLI or an API
// can be a second backend with the same shape.

export interface AgentRequest {
  /** The agent works here and cannot write outside it. */
  cwd: string;
  prompt: string;
  /** Added to the agent's own system prompt. */
  rules: string;
  timeoutMs?: number;
}

export interface AgentRun {
  /** What the agent says it did, in its own words. */
  summary: string;
  durationMs: number;
  costUsd: number | null;
}

export interface AgentBackend {
  name: string;
  run(request: AgentRequest): Promise<AgentRun>;
  /** A question answered in words, with no tools at all: it reads and changes nothing. */
  ask(request: AgentRequest): Promise<string>;
}

export class AgentFailed extends Error {}

const DEFAULT_TIMEOUT_MS = 240_000;

/**
 * `claude -p` with only file tools: no shell, no web, edits only inside `cwd`.
 * The person's user settings (hooks, plugins) are not loaded.
 */
export function claudeCli(options: { command?: string; model?: string } = {}): AgentBackend {
  const command = options.command ?? 'claude';
  // With file tools it can change files inside `cwd`; without, it can only answer.
  const argsFor = (request: AgentRequest, fileTools: boolean) => [
    '-p',
    request.prompt,
    '--output-format',
    'json',
    '--append-system-prompt',
    request.rules,
    '--permission-mode',
    'dontAsk',
    ...(fileTools ? ['--allowedTools', 'Read', 'Edit', 'Write', 'Glob', 'Grep'] : []),
    '--disallowedTools',
    ...(fileTools ? [] : ['Read', 'Edit', 'Write', 'Glob', 'Grep', 'NotebookEdit', 'Task']),
    'Bash',
    'WebFetch',
    'WebSearch',
    '--setting-sources',
    'project,local',
    '--no-session-persistence',
    ...(options.model ? ['--model', options.model] : []),
  ];
  return {
    name: 'Claude Code CLI',
    run(request) {
      return runJson(command, argsFor(request, true), request).then(parseClaude);
    },
    ask(request) {
      return runJson(command, argsFor(request, false), request)
        .then(parseClaude)
        .then((answer) => answer.summary);
    },
  };
}

/**
 * Settings that a parent Claude session passes down (a proxy URL, "simple"
 * mode) would make the CLI ignore the person's own login, so they are dropped.
 * A deliberately set ANTHROPIC_API_KEY is kept.
 */
export function cleanEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(env)) {
    if (/^CLAUDE/.test(key) || key === 'ANTHROPIC_BASE_URL' || key === 'ANTHROPIC_AUTH_TOKEN') continue;
    clean[key] = value;
  }
  return clean;
}

function runJson(command: string, args: string[], request: AgentRequest): Promise<{ stdout: string; stderr: string; ms: number }> {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: request.cwd, env: cleanEnv(process.env), stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr.on('data', (chunk: Buffer) => (stderr += chunk.toString()));
    const timer = setTimeout(() => {
      child.kill('SIGTERM');
      reject(new AgentFailed(`The agent took longer than ${Math.round((request.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000)} seconds and was stopped`));
    }, request.timeoutMs ?? DEFAULT_TIMEOUT_MS);
    child.on('error', (error) => {
      clearTimeout(timer);
      reject(new AgentFailed(`Could not start \`${command}\`: ${error.message}. Is the Claude Code CLI installed?`));
    });
    child.on('close', () => {
      clearTimeout(timer);
      resolve({ stdout, stderr, ms: Date.now() - started });
    });
  });
}

function parseClaude(out: { stdout: string; stderr: string; ms: number }): AgentRun {
  let data: { is_error?: boolean; result?: string; total_cost_usd?: number; duration_ms?: number };
  try {
    data = JSON.parse(out.stdout);
  } catch {
    throw new AgentFailed(`The Claude CLI did not answer in JSON: ${(out.stderr || out.stdout).trim().slice(0, 300) || 'no output'}`);
  }
  const result = (data.result ?? '').trim();
  if (data.is_error) {
    if (/credit balance is too low/i.test(result)) {
      throw new AgentFailed(
        "The Claude CLI's login has no credit (it is signed in with an API key, not a Claude plan). In a terminal, run `claude`, then `/login` with an account that has a Claude plan.",
      );
    }
    if (/not logged in|login|authenticat/i.test(result)) throw new AgentFailed(`The Claude CLI is not signed in: ${result}. Run \`claude\`, then \`/login\`.`);
    throw new AgentFailed(`The agent stopped with an error: ${result || 'no message'}`);
  }
  return { summary: result, durationMs: data.duration_ms ?? out.ms, costUsd: data.total_cost_usd ?? null };
}
