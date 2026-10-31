import type { Constraint, TestCase } from './features.data';
import type { Trace } from './trace';

/**
 * The contract between whatever executes a request (the in-browser mock
 * today, the real backend later) and the Workstation's trace animation.
 */

export interface ApiRequest {
  token?: string | null;
  body?: Record<string, unknown>;
}

export interface TraceReply {
  code: number;
  text: string;
  body?: unknown;
}

export interface TraceResult {
  /** Empty `steps` when no handler node in the graph serves the request. */
  trace: Trace;
  reply: TraceReply | null;
  /** The node that ended the request early, if any. */
  stopAt?: string;
}

export type TraceEvent =
  | { type: 'step'; node: string }
  | { type: 'end'; label: string; reply: TraceReply | null; stopAt?: string };

/**
 * A finished result, a pending one, or a live stream of events (e.g. an SSE
 * or WebSocket feed adapted to an async iterator). Streams animate each step
 * as soon as it arrives.
 */
export type TraceSource = TraceResult | Promise<TraceResult> | AsyncIterable<TraceEvent>;

export interface Backend {
  /** Execute a request, e.g. `PATCH /todos/t_2`, and report the trace it took through the graph. */
  request(method: string, path: string, req: ApiRequest): TraceSource;
}

/** A chip in the feature bar: a handler node, or an action that stays on the device. */
export interface Feature {
  id: string;
  name: string;
  description: string;
  /** Handler node ID; null for device-only actions. */
  node: string | null;
}

export type TestStatus = 'idle' | 'running' | 'pass' | 'fail';

export interface TestResult {
  status: TestStatus;
  got?: number;
}

export type ConstraintStatus = 'pass' | 'fail' | 'idle' | 'none';

export type DockTab = 'trace' | 'tests' | 'constraints';
export type InteractionMode = 'run' | 'inspect';

export interface TraceMeta {
  test?: TestCase;
  /** The request as sent, shown on the first trace card. */
  request?: { method: string; path: string; body?: Record<string, unknown> };
  deviceOnly?: boolean;
}

export type FeatureStatus = 'pass' | 'fail' | 'run' | 'device' | '';

export function constraintStatus(c: Constraint, results: Record<string, TestResult>): ConstraintStatus {
  if (!c.test) return 'none';
  const s = results[c.test]?.status;
  return s === 'pass' ? 'pass' : s === 'fail' ? 'fail' : 'idle';
}

export function featureStatus(f: Feature, tests: TestCase[], results: Record<string, TestResult>): FeatureStatus {
  if (!f.node) return 'device';
  const ts = tests.filter(t => t.node === f.node);
  if (!ts.length) return '';
  const st = ts.map(t => results[t.id]?.status ?? 'idle');
  if (st.includes('running')) return 'run';
  if (st.includes('fail')) return 'fail';
  if (st.every(s => s === 'pass')) return 'pass';
  return '';
}

export function testPayload(t: TestCase): Record<string, unknown> {
  const out: Record<string, unknown> = { ...t.request.params, ...t.request.body };
  if (t.request.auth !== undefined) out.authorization = t.request.auth ? 'Bearer tk_…' : null;
  return out;
}

/** Fills a route's `:params` from a test, e.g. `/todos/:id` with `{ id: 't_2' }`. */
export function fillPath(path: string, params: Record<string, string> = {}): string {
  return path.replace(/:([A-Za-z_]\w*)/g, (m, k: string) => (k in params ? encodeURIComponent(params[k]) : m));
}
