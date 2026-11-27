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
