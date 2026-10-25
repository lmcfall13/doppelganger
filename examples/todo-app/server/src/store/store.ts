import type { Todo, User } from '@todo/shared';

// Storage behind an interface so routes and services never see SQL, and tests
// can hand the app a fresh in-memory database.
export interface Store {
  findUserByUsername(username: string): User | undefined;
  findUserById(id: string): User | undefined;
  insertUser(user: User): void;
  listTodosByOwner(ownerId: string): Todo[];
  findTodo(id: string): Todo | undefined;
  insertTodo(todo: Todo): void;
  updateTodo(todo: Todo): void;
  removeTodo(id: string): void;
}
