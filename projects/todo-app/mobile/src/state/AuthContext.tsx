import { createContext, useContext, useState, type ReactNode } from 'react';
import type { User } from '@todo/shared';
import * as api from '../api/client';
import { FAKE_SESSION } from '../api/fake';
import { BUILD_MODE } from '../buildMode';

interface AuthState {
  token: string | null;
  user: User | null;
  signIn(username: string, password: string): Promise<void>;
  signOut(): void;
  /** After you change your name on User Profile, so every screen shows the new one. */
  updateUser(user: User): void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  // On Doppelgänger's Build tab, the app starts signed in as the fake user (../buildMode.ts).
  const [token, setToken] = useState<string | null>(BUILD_MODE ? FAKE_SESSION.token : null);
  const [user, setUser] = useState<User | null>(BUILD_MODE ? FAKE_SESSION.user : null);

  async function signIn(username: string, password: string) {
    const res = await api.login(username, password);
    setToken(res.token);
    setUser(res.user);
  }

  function signOut() {
    setToken(null);
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ token, user, signIn, signOut, updateUser: setUser }}>{children}</AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('useAuth must be used inside AuthProvider');
  return auth;
}
