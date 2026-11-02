import { Fragment, useEffect, useRef } from 'react';
import type { Graph } from '@doppelganger/extractor/schema';
import { nodeLabel } from '../labels';
import { folderOf } from '../../collapse';
import type { Hop } from '../trace';
import type { TraceState } from '../useTraceRunner';
import type { TraceMeta } from '../types';
import { DataView } from './DataView';

interface Props {
  graph: Graph;
  trace: TraceState<TraceMeta>;
  onOpenNode: (id: string) => void;
}

const HOP_WORD: Record<Hop, string> = { calls: 'call', return: 'return', next: 'next()' };

export function TraceTab({ graph, trace, onOpenNode }: Props) {
  const rowRef = useRef<HTMLDivElement>(null);
  const live = trace.status === 'running';

  useEffect(() => {
    const scroller = rowRef.current?.parentElement;
    if (scroller) scroller.scrollTo({ left: scroller.scrollWidth, behavior: live ? 'smooth' : 'auto' });
  }, [trace.steps.length, trace.reply, live]);

  if (trace.meta?.deviceOnly) {
    return (
      <div className="ws-trace">
        <div className="ws-tcard ws-static">
          <div className="ws-thead">
            <span className="ws-tidx">1</span>
            <span className="ws-tname ws-plain">On this device</span>
          </div>
          <DataView data={{ token: null, screen: 'login' }} />
          <div className="ws-tnote ws-info">This feature never reaches the server, so no node lights up.</div>
        </div>
      </div>
    );
  }

  if (!trace.steps.length && !trace.reply) {
    return (
      <div className="ws-empty-state">
        <div>
          <strong>{live ? 'Sending the request…' : 'Nothing has run yet'}</strong>
          {!live && 'Tap “Log in” on the phone to watch the request move through the code, one function at a time.'}
        </div>
      </div>
    );
  }

  const test = trace.meta?.test;
  const request = trace.meta?.request;
  const reply = trace.reply;
  const passed = test && reply ? reply.code === test.expect : null;
  const replyCls = passed === false ? 'ws-failtest' : reply && reply.code < 300 ? 'ws-ok' : 'ws-err';
  const anim = live ? '' : ' ws-static';
  const stopIdx = trace.stopAt ? trace.steps.map(s => s.node).lastIndexOf(trace.stopAt) : -1;

  return (
    <div className="ws-trace" ref={rowRef}>
      {!trace.steps.length && trace.status === 'done' && (
        <div className={`ws-tcard${anim}`}>
          <div className="ws-thead">
            <span className="ws-tidx">1</span>
            <span className="ws-tname ws-plain">{request ? `${request.method} ${request.path}` : 'Request'}</span>
          </div>
          {request?.body && <DataView data={request.body} />}
          <div className="ws-tnote ws-info">No handler in the code graph serves this request, so no node lights up.</div>
        </div>
      )}
      {trace.steps.map((st, i) => {
        const n = graph.nodes[st.node];
        const stop = i === stopIdx;
        return (
          <Fragment key={i}>
            {i > 0 && <div className="ws-tlink" />}
            <div className={`ws-tcard${stop ? ' ws-stop' : ''}${anim}`}>
              <div className="ws-thead">
                <span className="ws-tidx">{i + 1}</span>
                <button className="ws-tname" onClick={() => onOpenNode(st.node)}>
                  {nodeLabel(st.node, n)}
                </button>
                <span className="ws-thop">{st.hop ? HOP_WORD[st.hop] : 'entry'}</span>
              </div>
              {n && <div className="ws-tfolder">{folderOf(n)}</div>}
              {i === 0 && request && <DataView data={{ request: `${request.method} ${request.path}`, ...request.body }} />}
              {stop && trace.label && <div className="ws-tnote">{trace.label}</div>}
            </div>
          </Fragment>
        );
      })}
      {reply && trace.status === 'done' && (
        <>
          <div className="ws-tlink" />
          <div className={`ws-tcard ws-reply ${replyCls}${anim}`}>
            <div className="ws-thead">
              <span className="ws-tidx">↩</span>
              <span className="ws-tname ws-plain">Reply to the app</span>
            </div>
            <div className="ws-rcode">
              {reply.code} {reply.text}
            </div>
            {trace.label && <div className="ws-rlabel">{trace.label}</div>}
            <DataView data={reply.body} />
            {test && (
              <div className={`ws-rverdict ${passed ? 'ws-pass' : 'ws-fail'}`}>
                {passed ? 'Passed' : 'Failed'}, expected {test.expect}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
