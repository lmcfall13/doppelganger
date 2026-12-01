import { useEffect, useState } from 'react';
import type { Graph } from '@doppelganger/extractor/schema';
import { api } from './api';
import type { TableUseByFunction } from './graph/model';

const NONE: TableUseByFunction = {};

/**
 * Each function's database tables, from the project's Table use adapter. Asked again whenever the graph
 * changes, since both are read from the same code. Empty when the project has no such adapter.
 */
export function useTableUse(graph: Graph): TableUseByFunction {
  const [use, setUse] = useState<TableUseByFunction>(NONE);
  useEffect(() => {
    let alive = true;
    void api<{ functions: TableUseByFunction }>('GET', '/api/tables/functions').then((answer) => {
      if (alive) setUse(answer.ok && answer.data.functions ? answer.data.functions : NONE);
    });
    return () => {
      alive = false;
    };
  }, [graph]);
  return use;
}
