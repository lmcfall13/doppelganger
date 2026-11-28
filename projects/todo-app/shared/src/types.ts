// Types shared by the mobile client and the server. Both sides import these,
// so a change here is visible to the graph as a cross-boundary dependency.

export interface User {
  id: string;
  username: string;
}

export interface Todo {
  id: string;
  ownerId: string;
  title: string;
  done: boolean;
  createdAt: string;
  /** When it was last marked done; null while it is open. */
  completedAt: string | null;
}

/** One friend's row on the friends card: GET /friends answers a list of these. */
export interface FriendProgress {
  id: string;
  username: string;
  /** A link to their profile picture, or null to show their initial. */
  avatarUrl: string | null;
  /** Todos they completed today (UTC). */
  doneToday: number;
  /** Days in a row, ending today or yesterday, with at least one todo completed. */
  streak: number;
}

/** One finished todo in someone's history on their profile. */
export interface CompletedTodo {
  id: string;
  title: string;
  completedAt: string;
}

/** Someone's profile: GET /users/:id/profile answers one of these. */
export interface UserProfile {
  id: string;
  username: string;
  /** A link to their profile picture, or null to show their initial. */
  avatarUrl: string | null;
  /** Whether they and the signed-in user are friends. */
  isFriend: boolean;
  /** Days in a row, ending today or yesterday, with at least one todo completed. */
  streak: number;
  /** Todos they completed today (UTC). */
  doneToday: number;
  /** Their completed todos, newest first. */
  history: CompletedTodo[];
}

/** POST /friends takes this, and answers the new friend's FriendProgress row. */
export interface AddFriendInput {
  userId: string;
}

/** The signed-in user's own profile: GET /me/profile and PATCH /me/profile answer one of these. */
export interface MyProfile {
  id: string;
  username: string;
  /** A link to their profile picture, or null to show their initial. */
  avatarUrl: string | null;
}

/** PATCH /me/profile takes this. */
export interface UpdateMyProfileInput {
  /** 1 to 30 characters; another user can't already have it. */
  username: string;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  token: string;
  user: User;
}

export interface CreateTodoInput {
  title: string;
}

export interface UpdateTodoInput {
  done: boolean;
}

export interface TodoStats {
  total: number;
  done: number;
  open: number;
  percentDone: number;
}
