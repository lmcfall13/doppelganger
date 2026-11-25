import { useCallback, useEffect, useState } from 'react';
import { onEvent } from './events';

// The projects in the repo's projects/ folder, which one is open, and the Build tab's
// screens and links in it. See server/src/api/projects.ts and server/src/api/screens.ts.

export interface ProjectInfo {
  /** The folder's name. */
  slug: string;
  name: string;
  description: string;
  /** `projects/todo-app`. */
  root: string;
  opened: string | null;
}

export interface ProjectsState {
  /** The open project. */
  active: string | null;
  /** The phone can load the open project. */
  ready: boolean;
  projects: ProjectInfo[];
}

/** `proposed`: drawn on Build, not in the code yet. `built`: the code has it. `gone`: it was built, and has left the code. */
export type ScreenStatus = 'proposed' | 'built' | 'gone';

export interface Screen {
  name: string;
  title: string;
  status: ScreenStatus;
  /** What the screen is for. `person`: written by someone, and the truth. `generated`: the agent's guess. */
  description: string;
  descriptionFrom: 'person' | 'generated' | 'none';
  /** Relative to the project, when built. */
  file: string | null;
  /** The screens it is recorded to lead to. Never read from the code. */
  links: string[];
  /** The data items it needs (pins on its left) and provides (on its right). Records only. */
  needs: string[];
  provides: string[];
}

/** `link`: passed when a screen opens. `app`: kept app-wide. `server`: loaded from the server. */
export type DataKind = 'link' | 'app' | 'server';
export type StorageKind = 'device' | 'app' | 'server' | 'other';
export type DataSide = 'needs' | 'provides';

/** A piece of information the app passes or keeps, at a high level: Session, User profile. */
export interface DataItem {
  name: string;
  kind: DataKind;
  description: string;
}

/** Somewhere the app keeps data, drawn as a node beside the screens. */
export interface StorageNode {
  name: string;
  title: string;
  kind: StorageKind;
  description: string;
  needs: string[];
  provides: string[];
}

/** `from` provides `item` to `to`, which needs it. */
export interface DataWire {
  item: string;
  from: string;
  to: string;
}

/** A record that `from` leads to `to`, made on Build or by the agent. */
export interface ScreenLink {
  from: string;
  to: string;
}

/** A screen file the navigator doesn't use yet, so the app can't open it. */
export interface UnlistedScreen {
  name: string;
  title: string;
  file: string;
  component: string;
}

export interface ScreenMap {
  screens: Screen[];
  links: ScreenLink[];
  data: DataItem[];
  storage: StorageNode[];
  wires: DataWire[];
  unlisted: UnlistedScreen[];
  problems: string[];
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

const seg = encodeURIComponent;

export const projectsApi = {
  list: () => call<ProjectsState>('/api/projects'),
  create: (body: { name: string; description: string; screens: string[] }) => call<{ project: ProjectInfo }>('/api/projects', { method: 'POST', body }),
  open: (slug: string) => call<{ active: string }>(`/api/projects/${seg(slug)}/open`, { method: 'POST' }),
};

/** The Build tab's calls, on the open project. Drawing only proposes; it never writes code. */
export const buildApi = {
  screens: () => call<ScreenMap>('/api/screens'),
  propose: (title: string, from?: string | null) => call<Screen>('/api/screens', { method: 'POST', body: { title, ...(from ? { from } : {}) } }),
  proposeLink: (from: string, to: string) => call<ScreenLink>('/api/links', { method: 'POST', body: { from, to } }),
  rename: (name: string, title: string) => call<Screen>(`/api/screens/${seg(name)}`, { method: 'PATCH', body: { title } }),
  describe: (name: string, description: string) => call<Screen>(`/api/screens/${seg(name)}`, { method: 'PATCH', body: { description } }),
  /** Takes back a proposed screen, or lets go of a gone one. */
  remove: (name: string) => call<ScreenMap>(`/api/screens/${seg(name)}`, { method: 'DELETE' }),
  removeLink: (from: string, to: string) => call<ScreenMap>(`/api/links/${seg(from)}/${seg(to)}`, { method: 'DELETE' }),
  /** The message that hands a proposed screen to the agent. */
  handoff: (name: string) => call<{ message: string }>(`/api/screens/${seg(name)}/build`, { method: 'POST' }),
  handoffLink: (from: string, to: string) => call<{ message: string }>(`/api/links/${seg(from)}/${seg(to)}/build`, { method: 'POST' }),
  addUnlisted: (name: string) => call<ScreenMap>(`/api/screens/${seg(name)}/list`, { method: 'POST' }),

  // What moves between the screens (vault/Decisions/0036). The agent makes the same records
  // through Build's tools, with the same routes.
  proposeItem: (body: { name: string; kind: DataKind; description?: string }) => call<DataItem>('/api/data', { method: 'POST', body }),
  updateItem: (name: string, patch: { name?: string; kind?: DataKind; description?: string }) => call<DataItem>(`/api/data/${seg(name)}`, { method: 'PATCH', body: patch }),
  removeItem: (name: string) => call<ScreenMap>(`/api/data/${seg(name)}`, { method: 'DELETE' }),
  addStorage: (body: { title: string; kind: StorageKind; description?: string }) => call<StorageNode>('/api/storage', { method: 'POST', body }),
  updateStorage: (name: string, patch: { title?: string; kind?: StorageKind; description?: string }) => call<StorageNode>(`/api/storage/${seg(name)}`, { method: 'PATCH', body: patch }),
  removeStorage: (name: string) => call<ScreenMap>(`/api/storage/${seg(name)}`, { method: 'DELETE' }),
  addUse: (node: string, item: string, side: DataSide) => call<unknown>('/api/uses', { method: 'POST', body: { node, item, side } }),
  removeUse: (node: string, item: string, side: DataSide) => call<ScreenMap>(`/api/uses/${seg(node)}/${side}/${seg(item)}`, { method: 'DELETE' }),
  /** `from` must provide the item; `to` is given the need if it doesn't have it. */
  wire: (item: string, from: string, to: string) => call<DataWire>('/api/wires', { method: 'POST', body: { item, from, to } }),
  unwire: (item: string, from: string, to: string) => call<ScreenMap>(`/api/wires/${seg(item)}/${seg(from)}/${seg(to)}`, { method: 'DELETE' }),
};

/** Polls the server, faster while the open project is still starting. */
export function useProjects() {
  const [state, setState] = useState<ProjectsState | null>(null);
  const refresh = useCallback(() => projectsApi.list().then(setState, () => setState(null)), []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), state?.ready === false ? 1000 : 4000);
    return () => clearInterval(timer);
  }, [refresh, state?.ready]);
  return { state, refresh };
}

/** The open project's screens, kept live by the server's `screens` stream. */
export function useScreens(): ScreenMap | null {
  const [map, setMap] = useState<ScreenMap | null>(null);
  useEffect(() => onEvent('screens', (data) => setMap(JSON.parse(data) as ScreenMap)), []);
  return map;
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
