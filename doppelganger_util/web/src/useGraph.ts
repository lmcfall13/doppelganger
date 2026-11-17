import type { Graph } from '@doppelganger/extractor/schema';
import { useEffect, useState } from 'react';
import { onConnection, onEvent } from './events';

export type Connection = 'connecting' | 'live' | 'reconnecting';

// The graph server sends the whole graph on connect and again after every
// change (vault/Decisions/0013).
export function useGraph(): { graph: Graph | null; connection: Connection; updatedAt: Date | null } {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    const stopGraph = onEvent('graph', (data) => {
      setGraph(JSON.parse(data));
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
