import type { CompletedTodo, Todo, User } from '@todo/shared';

// Storage behind an interface so routes and services never see SQL, and tests
// can hand the app a fresh in-memory database.
export interface Store {
  findUserByUsername(username: string): User | undefined;
  findUserById(id: string): User | undefined;
  /** The stored "salt:hash" for a user. Kept off User so it can't reach a response. */
  findPasswordHash(userId: string): string | undefined;
  insertUser(user: User, passwordHash: string): void;
  /** Sets the password of a user who has none yet (made before passwords existed). */
  setPasswordHash(userId: string, passwordHash: string): void;
  listTodosByOwner(ownerId: string): Todo[];
  findTodo(id: string): Todo | undefined;
  insertTodo(todo: Todo): void;
  updateTodo(todo: Todo): void;
  removeTodo(id: string): void;
  /** The people on a user's friends card, with their profile picture link. */
  listFriends(userId: string): Friend[];
  /** When each of a user's done todos was completed, as ISO timestamps. */
  listCompletionsByOwner(ownerId: string): string[];
  /** A user with their profile picture link, for profiles. */
  findProfileById(id: string): Friend | undefined;
  /** Whether friendId shows on userId's friends card. */
  areFriends(userId: string, friendId: string): boolean;
  /** Puts friendId on userId's friends card; does nothing if they're already there. */
  insertFriendship(userId: string, friendId: string): void;
  /** A user's done todos, newest completion first. */
  listCompletedTodosByOwner(ownerId: string): CompletedTodo[];
  /** The user with this name, ignoring capital letters. */
  findUserByUsernameNoCase(username: string): User | undefined;
  setUsername(userId: string, username: string): void;
}

export interface Friend extends User {
  avatarUrl: string | null;
}
