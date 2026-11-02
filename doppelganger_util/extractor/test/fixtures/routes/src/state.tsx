import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { listA, listB } from './api';

// Two contexts that both have a state called `token`, on purpose: setting one must
// never run the other's effects.

interface AState {
  token: string | null;
  signIn(): void;
  signOut(): void;
}

const AContext = createContext<AState | null>(null);

export function AProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const signIn = () => setToken('t');
  const signOut = () => setToken(null);
  return <AContext.Provider value={{ token, signIn, signOut }}>{children}</AContext.Provider>;
}

export function useA(): AState {
  return useContext(AContext)!;
}

// Reads A's token through the context, and only asks while there is one.
export function ALoader({ children }: { children: ReactNode }) {
  const { token } = useA();
  const load = useCallback(() => {
    if (!token) return;
    void listA();
  }, [token]);
  useEffect(() => {
    load();
  }, [load]);
  return <>{children}</>;
}

interface BState {
  token: string | null;
  signInB(): void;
  signOutB(): void;
}

const BContext = createContext<BState | null>(null);

export function BProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => {
    if (token) void listB();
  }, [token]);
  const signInB = () => setToken('t');
  const signOutB = () => setToken(null);
  return <BContext.Provider value={{ token, signInB, signOutB }}>{children}</BContext.Provider>;
}

export function useB(): BState {
  return useContext(BContext)!;
}
