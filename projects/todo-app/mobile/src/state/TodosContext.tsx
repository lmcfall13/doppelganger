import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Todo } from '@todo/shared';
import * as api from '../api/client';
import { useAuth } from './AuthContext';

// The one copy of the current user's todos. The list screen and the stats
// screen both read it, so a change on one shows up on the other.

interface TodosState {
  todos: Todo[];
  error: string | null;
  refresh(): Promise<void>;
  add(title: string): Promise<void>;
  toggle(todo: Todo): Promise<void>;
  remove(todo: Todo): Promise<void>;
}

const TodosContext = createContext<TodosState | null>(null);

export function TodosProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [todos, setTodos] = useState<Todo[]>([]);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async (action: () => Promise<void>) => {
    try {
      setError(null);
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const refresh = useCallback(
    () => run(async () => setTodos(token ? await api.getTodos(token) : [])),
    [run, token],
  );

  useEffect(() => {
    refresh();
  }, [refresh]);

  const add = (title: string) =>
    run(async () => {
      if (!token) return;
      const todo = await api.createTodo(token, { title });
      setTodos((current) => [...current, todo]);
    });

  const toggle = (todo: Todo) =>
    run(async () => {
      if (!token) return;
      const updated = await api.updateTodo(token, todo.id, { done: !todo.done });
      setTodos((current) => current.map((t) => (t.id === updated.id ? updated : t)));
    });

  const remove = (todo: Todo) =>
    run(async () => {
      if (!token) return;
      await api.deleteTodo(token, todo.id);
      setTodos((current) => current.filter((t) => t.id !== todo.id));
    });

  return (
    <TodosContext.Provider value={{ todos, error, refresh, add, toggle, remove }}>
      {children}
    </TodosContext.Provider>
  );
}

export function useTodos(): TodosState {
  const todos = useContext(TodosContext);
  if (!todos) throw new Error('useTodos must be used inside TodosProvider');
  return todos;
}
