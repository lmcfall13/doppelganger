import type { Todo, User } from '@todo/shared';

// Storage behind an interface so a real database can replace it later
// without touching the services.
export interface Store {
  findUserByUsername(username: string): User | undefined;
  insertUser(user: User): void;
  saveSession(token: string, userId: string): void;
  findUserIdByToken(token: string): string | undefined;
  listTodosByOwner(ownerId: string): Todo[];
  findTodo(id: string): Todo | undefined;
  insertTodo(todo: Todo): void;
  updateTodo(todo: Todo): void;
  removeTodo(id: string): void;
}

export function createMemoryStore(): Store {
  const users = new Map<string, User>();
  const sessions = new Map<string, string>();
  const todos = new Map<string, Todo>();

  return {
    findUserByUsername: (username) =>
      [...users.values()].find((user) => user.username === username),
    insertUser: (user) => {
      users.set(user.id, user);
    },
    saveSession: (token, userId) => {
      sessions.set(token, userId);
    },
    findUserIdByToken: (token) => sessions.get(token),
    listTodosByOwner: (ownerId) =>
      [...todos.values()].filter((todo) => todo.ownerId === ownerId),
    findTodo: (id) => todos.get(id),
    insertTodo: (todo) => {
      todos.set(todo.id, todo);
    },
    updateTodo: (todo) => {
      todos.set(todo.id, todo);
    },
    removeTodo: (id) => {
      todos.delete(id);
    },
  };
}
