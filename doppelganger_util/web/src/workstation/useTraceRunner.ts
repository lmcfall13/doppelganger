import { useCallback, useEffect, useRef, useState } from 'react';
import { useReactFlow, type FitViewOptions } from '@xyflow/react';
import type { Graph } from '@doppelganger/extractor/schema';
import { featureNodes } from '@doppelganger/extractor/queries';
import { hopBetween, hopEdge, type Hop } from './trace';
import type { TraceEvent, TraceReply, TraceResult, TraceSource } from './types';

export type NodeMark = 'hit' | 'stop' | 'fail' | 'pass';
export type TraceStatus = 'idle' | 'running' | 'done';

export interface TraceStepView {
  node: string;
  /** How the request arrived here; null for the first step. */
  hop: Hop | null;
}

export interface TraceState<M> {
  status: TraceStatus;
  featureId: string | null;
  meta: M | null;
  steps: TraceStepView[];
  label: string | null;
  reply: TraceReply | null;
  stopAt: string | null;
  marks: Record<string, NodeMark>;
  litEdges: string[];
  /** Node the dot most recently arrived at; `pulse` changes on every arrival. */
  current: string | null;
  pulse: number;
}

export interface RunOptions<M> {
  featureId: string;
  /** Handler node the request enters through. Steps outside its feature are dropped. */
  entry: string | null;
  source: TraceSource;
  /** Nodes to frame before the dot starts moving. Defaults to the feature's nodes. */
  fitTo?: string[];
  /** Milliseconds per edge. */
  stepMs?: number;
  /** Pause after each node lights up. */
  pauseMs?: number;
  meta?: M;
}

export interface RunResult {
  steps: string[];
  label: string | null;
  reply: TraceReply | null;
  stopAt: string | null;
}

const EDGE_MS = 400;
const PAUSE_MS = 120;
const FIT_MS = 560;

const emptyState = <M,>(): TraceState<M> => ({
  status: 'idle',
  featureId: null,
  meta: null,
  steps: [],
  label: null,
  reply: null,
  stopAt: null,
  marks: {},
  litEdges: [],
  current: null,
  pulse: 0,
});

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function isAsyncIterable(x: unknown): x is AsyncIterable<TraceEvent> {
  return !!x && typeof (x as AsyncIterable<TraceEvent>)[Symbol.asyncIterator] === 'function';
}

async function* toEvents(source: TraceSource): AsyncGenerator<TraceEvent> {
  if (isAsyncIterable(source)) {
    yield* source;
    return;
  }
  const result: TraceResult = await source;
  for (const node of result.trace.steps) yield { type: 'step', node };
  yield { type: 'end', label: result.trace.label, reply: result.reply, stopAt: result.stopAt };
}

/** Drain a trace source without animating it, e.g. for background fetches. */
export async function collect(source: TraceSource): Promise<TraceResult> {
  if (!isAsyncIterable(source)) return source;
  const steps: string[] = [];
  let end: Extract<TraceEvent, { type: 'end' }> | null = null;
  for await (const ev of source) {
    if (ev.type === 'step') steps.push(ev.node);
    else end = ev;
  }
  return { trace: { steps, label: end?.label ?? '' }, reply: end?.reply ?? null, stopAt: end?.stopAt };
}

/**
 * Plays a request's trace over the React Flow graph: frames the feature, then
 * moves a glowing dot edge by edge, ringing each node as the dot arrives.
 * Each step must follow a real `calls` or `next` edge (or return along a
 * `calls` edge) inside the feature's node set; any other step is dropped.
 *
 * Must be used inside a ReactFlowProvider. Render `trailRef` / `dotRef` on
 * SVG elements inside a `<ViewportPortal>` so they share flow coordinates
 * with the edges, and tag each rendered edge path with `data-edge-id`.
 */
export function useTraceRunner<M = unknown>(graph: Graph, { fitPadding = 0.16 }: { fitPadding?: FitViewOptions['padding'] } = {}) {
  const rf = useReactFlow();
  const graphRef = useRef(graph);
  graphRef.current = graph;
  const [state, setState] = useState<TraceState<M>>(emptyState);
  const runRef = useRef(0);
  const trailRef = useRef<SVGPathElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);

  const hideOverlay = useCallback(() => {
    for (const el of [trailRef.current, dotRef.current]) {
      if (!el) continue;
      el.style.transition = 'opacity .4s';
      el.style.opacity = '0';
    }
  }, []);

  const animateEdge = useCallback(
    (id: string, reverse: boolean, ms: number, live: () => boolean) =>
      new Promise<void>(resolve => {
        const trail = trailRef.current;
        const dot = dotRef.current;
        const root = trail?.closest('.react-flow');
        const src = root?.querySelector<SVGPathElement>(`path[data-edge-id="${CSS.escape(id)}"]`);
        const d = src?.getAttribute('d');
        if (!trail || !dot || !d || ms <= 0) return resolve();

        trail.setAttribute('d', d);
        const len = trail.getTotalLength();
        const seg = Math.min(74, len * 0.6);
        trail.style.strokeDasharray = `${seg} ${len + seg}`;
        trail.style.transition = dot.style.transition = 'none';
        trail.style.opacity = dot.style.opacity = '1';

        const t0 = performance.now();
        const frame = (now: number) => {
          if (!live()) {
            hideOverlay();
            return resolve();
          }
          const t = Math.min(1, (now - t0) / ms);
          const q = reverse ? 1 - easeInOut(t) : easeInOut(t);
          const pt = trail.getPointAtLength(q * len);
          dot.setAttribute('cx', String(pt.x));
          dot.setAttribute('cy', String(pt.y));
          trail.style.strokeDashoffset = String(reverse ? -q * len : seg - q * len);
          if (t < 1) requestAnimationFrame(frame);
          else {
            hideOverlay();
            resolve();
          }
        };
        requestAnimationFrame(frame);
      }),
    [hideOverlay],
  );

  const fit = useCallback(
    async (ids: string[], ms = FIT_MS) => {
      if (!ids.length) return;
      const duration = reducedMotion() ? 0 : ms;
      await Promise.race([
        rf.fitView({ nodes: ids.map(id => ({ id })), duration, padding: fitPadding, maxZoom: 1.08 }),
        sleep(duration + 80),
      ]);
    },
    [rf, fitPadding],
  );

  const run = useCallback(
    async ({ featureId, entry, source, fitTo, stepMs = EDGE_MS, pauseMs = PAUSE_MS, meta }: RunOptions<M>): Promise<RunResult | null> => {
      const id = ++runRef.current;
      const live = () => runRef.current === id;
      const still = reducedMotion();
      const edgeMs = still ? 0 : stepMs;
      const pause = still ? 0 : pauseMs;
      const allowed = entry ? featureNodes(graphRef.current, entry) : new Set<string>();

      setState({ ...emptyState<M>(), status: 'running', featureId, meta: meta ?? null });
      await fit(fitTo ?? [...allowed]);
      if (!live()) return null;

      const steps: string[] = [];
      let end: Extract<TraceEvent, { type: 'end' }> | null = null;
      for await (const ev of toEvents(source)) {
        if (!live()) return null;
        if (ev.type === 'end') {
          end = ev;
          continue;
        }
        const g = graphRef.current;
        const prev = steps.at(-1);
        const hop = prev ? hopBetween(g, prev, ev.node) : null;
        if (!allowed.has(ev.node) || (prev && !hop)) {
          console.warn(`[workstation] dropped trace step ${prev ?? '(start)'} → ${ev.node}: not an edge inside the feature`);
          continue;
        }
        const via = prev ? hopEdge(g, prev, ev.node) : null;
        if (via) {
          setState(s => ({ ...s, litEdges: s.litEdges.includes(via.id) ? s.litEdges : [...s.litEdges, via.id] }));
          await animateEdge(via.id, via.reverse, edgeMs, live);
          if (!live()) return null;
        }
        steps.push(ev.node);
        setState(s => ({
          ...s,
          steps: [...s.steps, { node: ev.node, hop }],
          marks: { ...s.marks, [ev.node]: s.marks[ev.node] ?? 'hit' },
          current: ev.node,
          pulse: s.pulse + 1,
        }));
        if (pause) await sleep(pause);
      }
      if (!live()) return null;
      const stopAt = end?.stopAt && steps.includes(end.stopAt) ? end.stopAt : null;
      setState(s => ({
        ...s,
        status: 'done',
        current: null,
        label: end?.label ?? null,
        reply: end?.reply ?? null,
        stopAt,
        marks: stopAt ? { ...s.marks, [stopAt]: 'stop' } : s.marks,
      }));
      return { steps, label: end?.label ?? null, reply: end?.reply ?? null, stopAt };
    },
    [animateEdge, fit],
  );

  /** Overlay a mark (e.g. the failing node of a test) after or during a run. */
  const mark = useCallback((marks: Record<string, NodeMark>) => {
    setState(s => ({ ...s, marks: { ...s.marks, ...marks } }));
  }, []);

  /** Stop any run in flight and clear the trace. Optionally keep a feature/meta/reply for display. */
  const reset = useCallback(
    (next?: Partial<Pick<TraceState<M>, 'featureId' | 'meta' | 'status' | 'label' | 'reply'>>) => {
      runRef.current++;
      hideOverlay();
      setState({ ...emptyState<M>(), ...next });
    },
    [hideOverlay],
  );

  useEffect(
    () => () => {
      runRef.current++;
    },
    [],
  );

  return { state, run, mark, reset, fit, trailRef, dotRef };
}

export type TraceRunner<M> = ReturnType<typeof useTraceRunner<M>>;
