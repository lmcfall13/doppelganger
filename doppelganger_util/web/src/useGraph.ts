import type { AppGraph } from '@doppelganger/extractor/schema';
import { useEffect, useState } from 'react';
import { onConnection, onEvent } from './events';
import { parseOrNull } from './json';

export type Connection = 'connecting' | 'live' | 'reconnecting';

// The graph server sends the whole graph on connect and again after every
// change (vault/Decisions/0013).
export function useGraph(): { graph: AppGraph | null; connection: Connection; updatedAt: Date | null } {
  const [graph, setGraph] = useState<AppGraph | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    const stopGraph = onEvent('graph', (data) => {
      const next = parseOrNull<AppGraph>(data);
      if (next) setGraph(next);
      setConnection('live');
      setUpdatedAt(new Date());
    });
    const stopConnection = onConnection((live) => {
      if (!live) setConnection((c) => (c === 'connecting' ? c : 'reconnecting'));
    });
    return () => {
      stopGraph();
      stopConnection();
    };
  }, []);

  return { graph, connection, updatedAt };
}
