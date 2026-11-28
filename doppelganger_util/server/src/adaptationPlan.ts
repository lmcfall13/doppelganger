import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { OWN_DIR, readImportRecord } from './importProject';

// The plan the agent proposes before it changes an imported project, and the person's one Approve
// (vault/Specs/Import Spec.md, decision 0041). It is a few plain lines, with the details under each,
// not a list of every change. Until it is approved the agent may not write, and nothing is installed.

export interface PlanLine {
  /** One plain line, such as "Write a database adapter for Supabase". */
  summary: string;
  /** What it means in detail: the files, the counts, the commands. */
  details: string[];
}

export type PlanStatus = 'open' | 'approved' | 'cancelled';

export interface Plan {
  status: PlanStatus;
  lines: PlanLine[];
  proposedAt: string;
  decidedAt?: string;
}

export class PlanError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const MAX_LINES = 12;
const MAX_DETAILS = 200;
const MAX_TEXT = 400;

const file = (projectDir: string) => path.join(projectDir, OWN_DIR, 'plan.json');

export function readPlan(projectDir: string): Plan | null {
  if (!existsSync(file(projectDir))) return null;
  try {
    return JSON.parse(readFileSync(file(projectDir), 'utf8')) as Plan;
  } catch {
    return null;
  }
}

function write(projectDir: string, plan: Plan) {
  mkdirSync(path.dirname(file(projectDir)), { recursive: true });
  writeFileSync(file(projectDir), JSON.stringify(plan, null, 2) + '\n');
  return plan;
}

function requireImported(projectDir: string) {
  if (!readImportRecord(projectDir)) throw new PlanError(409, 'This project was not imported, so there is nothing to plan');
}

/** The agent's proposal. A new one replaces an open one, but not after the person has approved. */
export function proposePlan(projectDir: string, lines: unknown, now: () => Date = () => new Date()): Plan {
  requireImported(projectDir);
  const current = readPlan(projectDir);
  if (current?.status === 'approved') throw new PlanError(409, 'The plan is already approved. Carry it out, and log each change with log_change');
  if (!Array.isArray(lines) || lines.length === 0) throw new PlanError(400, 'Give a few lines, each with a summary and its details');
  if (lines.length > MAX_LINES) throw new PlanError(400, `A plan is at most ${MAX_LINES} lines. Group the changes, with the details under each: "number the 43 server tests T001 to T043" is one line`);
  const clean = lines.map((line, index): PlanLine => {
    const at = `line ${index + 1}`;
    if (typeof line !== 'object' || line === null) throw new PlanError(400, `${at} must be { summary, details }`);
    const { summary, details } = line as { summary?: unknown; details?: unknown };
    if (typeof summary !== 'string' || summary.trim() === '' || summary.length > MAX_TEXT) throw new PlanError(400, `${at}: the summary is one plain line, up to ${MAX_TEXT} characters`);
    if (!Array.isArray(details) || !details.every((item) => typeof item === 'string' && item.length <= MAX_TEXT) || details.length > MAX_DETAILS) {
      throw new PlanError(400, `${at}: details must be a list of short strings (at most ${MAX_DETAILS})`);
    }
    return { summary: summary.trim(), details: details as string[] };
  });
  return write(projectDir, { status: 'open', lines: clean, proposedAt: now().toISOString() });
}

/** The person's Approve, or a cancel. Only an open plan can be decided. */
export function decidePlan(projectDir: string, decision: 'approved' | 'cancelled', now: () => Date = () => new Date()): Plan {
  requireImported(projectDir);
  const plan = readPlan(projectDir);
  if (!plan) throw new PlanError(404, 'There is no plan yet. The agent proposes one first');
  if (plan.status !== 'open') throw new PlanError(409, `The plan is already ${plan.status}`);
  return write(projectDir, { ...plan, status: decision, decidedAt: now().toISOString() });
}

export const isApproved = (projectDir: string): boolean => readPlan(projectDir)?.status === 'approved';
