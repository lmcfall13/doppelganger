import type { Todo, TodoStats } from './types';

export function computeStats(todos: Todo[]): TodoStats {
  const total = todos.length;
  const done = todos.filter((todo) => todo.done).length;
  return {
    total,
    done,
    open: total - done,
    percentDone: percentOf(done, total),
  };
}

function percentOf(part: number, whole: number): number {
  if (whole === 0) return 0;
  return Math.round((part / whole) * 100);
}
