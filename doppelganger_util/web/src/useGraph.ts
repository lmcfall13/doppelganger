import type { Graph } from '@doppelganger/extractor/schema';
import { useEffect, useState } from 'react';

export type Connection = 'connecting' | 'live' | 'reconnecting';

// The graph server sends the whole graph on connect and again after every
// change (vault/Decisions/0013). EventSource reconnects by itself.
export function useGraph(): { graph: Graph | null; connection: Connection; updatedAt: Date | null } {
  const [graph, setGraph] = useState<Graph | null>(null);
  const [connection, setConnection] = useState<Connection>('connecting');
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  useEffect(() => {
    const source = new EventSource('/events');
    source.addEventListener('graph', (event) => {
      setGraph(JSON.parse((event as MessageEvent<string>).data));
      setConnection('live');
      setUpdatedAt(new Date());
    });
    source.onerror = () => setConnection((c) => (c === 'connecting' ? c : 'reconnecting'));
    return () => source.close();
  }, []);

  return { graph, connection, updatedAt };
}
