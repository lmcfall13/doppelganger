import { randomUUID } from 'node:crypto';
import type { Todo } from '@todo/shared';
import type { Store } from '../store/store';

// ACCESS RULE: a user can only read or change their own todos.
// It is enforced here, in one place. findOwnedTodo returns undefined for a todo
// owned by someone else, so routes answer 404 and never reveal that it exists.

export function listTodos(store: Store, userId: string): Todo[] {
  return store.listTodosByOwner(userId);
}

export function createTodo(store: Store, userId: string, title: string): Todo {
  const todo: Todo = {
    id: randomUUID(),
    ownerId: userId,
    title,
    done: false,
    createdAt: new Date().toISOString(),
    completedAt: null,
  };
  store.insertTodo(todo);
  return todo;
}

export function setTodoDone(
  store: Store,
  userId: string,
  todoId: string,
  done: boolean,
): Todo | undefined {
  const todo = findOwnedTodo(store, userId, todoId);
  if (!todo) return undefined;
  // Friends' streaks count completions by day, so record when it was done.
  // Ticking an already-done todo keeps its first time; unticking clears it.
  const completedAt = done ? (todo.completedAt ?? new Date().toISOString()) : null;
  const updated = { ...todo, done, completedAt };
  store.updateTodo(updated);
  return updated;
}

export function deleteTodo(store: Store, userId: string, todoId: string): boolean {
  const todo = findOwnedTodo(store, userId, todoId);
  if (!todo) return false;
  store.removeTodo(todo.id);
  return true;
}

function findOwnedTodo(store: Store, userId: string, todoId: string): Todo | undefined {
  const todo = store.findTodo(todoId);
  return todo && todo.ownerId === userId ? todo : undefined;
}
