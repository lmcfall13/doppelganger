import { useCallback, useEffect, useState } from 'react';
import type { LogicDraft } from '@doppelganger/extractor/schema';

// The apps the server knows (the to-do app, and every app built here), which one
// is open, and the calls that make and change them. See server/src/api.ts.

export interface AppInfo {
  slug: string;
  name: string;
  description: string;
  root: string;
  kind: 'example' | 'built';
}

export interface Screen {
  name: string;
  title: string;
  file: string | null;
  links: string[];
  /** What the screen is for. `person`: written by someone, and the truth. `generated`: the agent's guess. */
  description?: string;
  descriptionFrom?: 'person' | 'generated' | 'generating' | 'none';
  descriptionError?: string | null;
}

/** A screen file in src/screens that the app's screen list doesn't include yet, so the app can't open it. */
export interface UnlistedScreen extends Screen {
  file: string;
  component: string;
}

export interface ScreenMap {
  screens: Screen[];
  /** Screen files written outside Doppelgänger's screen flow and not added to the app yet. */
  unlisted?: UnlistedScreen[];
  problems: string[];
}

export interface AppsState {
  active: string | null;
  /** The phone can load the open app. */
  ready: boolean;
  /** The agent that can write screens, or null when only templates write code. */
  agent: string | null;
  apps: AppInfo[];
}

export interface WriteResult {
  run: { summary: string; durationMs: number; costUsd: number | null };
  restored: string[];
  /** Screens the agent made, which Doppelgänger added to the app. */
  added?: string[];
  problems: string[];
  screens: ScreenMap;
  canUndo: boolean;
}

export interface BuildResult {
  scaffolds: { name: string; description: string }[];
  agent: WriteResult | null;
  agentError: string | null;
  problems: string[];
  screens: ScreenMap;
}

// The dev page on port 4001 proxies /api to port 4000 (vite.config.ts).
async function call<T>(path: string, init?: { method: string; body?: unknown }): Promise<T> {
  const res = await fetch(path, {
    method: init?.method ?? 'GET',
    headers: init?.body === undefined ? undefined : { 'content-type': 'application/json' },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error ?? `${res.status} from ${path}`);
  return data as T;
}

const at = (slug: string) => `/api/apps/${encodeURIComponent(slug)}`;

export const appsApi = {
  list: () => call<AppsState>('/api/apps'),
  create: (body: { name: string; description: string; screens: string[] }) =>
    call<{ app: AppInfo; screens: ScreenMap }>('/api/apps', { method: 'POST', body }),
  open: (slug: string) => call<{ active: string }>(`${at(slug)}/open`, { method: 'POST' }),
  screens: (slug: string) => call<ScreenMap>(`${at(slug)}/screens`),
  addScreen: (slug: string, title: string) => call<ScreenMap>(`${at(slug)}/screens`, { method: 'POST', body: { title } }),
  writeScreen: (slug: string, name: string, instruction: string) =>
    call<WriteResult>(`${at(slug)}/screens/${encodeURIComponent(name)}/write`, { method: 'POST', body: { instruction } }),
  undo: (slug: string, name: string) => call<ScreenMap>(`${at(slug)}/screens/${encodeURIComponent(name)}/undo`, { method: 'POST' }),
  draft: (slug: string, name: string) => call<LogicDraft>(`${at(slug)}/screens/${encodeURIComponent(name)}/draft`),
  saveDraft: (slug: string, name: string, draft: LogicDraft) =>
    call<LogicDraft>(`${at(slug)}/screens/${encodeURIComponent(name)}/draft`, { method: 'PUT', body: draft }),
  build: (slug: string, name: string) => call<BuildResult>(`${at(slug)}/screens/${encodeURIComponent(name)}/build`, { method: 'POST' }),
  rename: (slug: string, name: string, title: string) =>
    call<ScreenMap>(`${at(slug)}/screens/${encodeURIComponent(name)}`, { method: 'PATCH', body: { title } }),
  setDescription: (slug: string, name: string, description: string) =>
    call<ScreenMap>(`${at(slug)}/screens/${encodeURIComponent(name)}`, { method: 'PATCH', body: { description } }),
  describe: (slug: string, name: string, force = false) =>
    call<ScreenMap>(`${at(slug)}/screens/${encodeURIComponent(name)}/describe`, { method: 'POST', body: { force } }),
  addUnlisted: (slug: string, name: string) => call<ScreenMap>(`${at(slug)}/screens/${encodeURIComponent(name)}/list`, { method: 'POST' }),
  addLink: (slug: string, from: string, to: string) => call<ScreenMap>(`${at(slug)}/links`, { method: 'POST', body: { from, to } }),
};

/** Polls the server, faster while the open app is still starting. */
export function useApps() {
  const [state, setState] = useState<AppsState | null>(null);
  const refresh = useCallback(() => appsApi.list().then(setState, () => setState(null)), []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), state?.ready === false ? 1000 : 4000);
    return () => clearInterval(timer);
  }, [refresh, state?.ready]);
  return { state, refresh };
}

/** "A habit tracker with daily streaks" → "Habit tracker". The person can change it. */
export function nameFromIdea(idea: string): string {
  const words = idea
    .trim()
    .replace(/^(an?|the)\s+/i, '')
    .split(/\s+/);
  const cut = words.findIndex((word, i) => i > 0 && /^(with|where|for|that|to|which|so|and|of)$/i.test(word));
  const name = words.slice(0, cut > 0 ? Math.min(cut, 4) : 3).join(' ').replace(/[.,;:!?]+$/, '');
  return name ? name[0].toUpperCase() + name.slice(1) : '';
}
