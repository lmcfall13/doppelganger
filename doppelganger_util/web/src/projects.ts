import { useCallback, useEffect, useState } from 'react';
import { onEvent } from './events';
import { parseOrNull } from './json';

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
  /** How the person wants it to look and feel, for the Design agent. */
  designNotes: string;
  /** Relative to the project, when built. */
  file: string | null;
  /** The screens it is recorded to lead to. Never read from the code. */
  links: string[];
  /** The data items it needs and provides, shown in its inspector. Records only. */
  needs: string[];
  provides: string[];
}

/** `link`: passed when a screen opens. `app`: kept app-wide. `server`: loaded from the server. */
export type DataKind = 'link' | 'app' | 'server';
export type DataSide = 'needs' | 'provides';
/** An area on Build's map (vault/Decisions/0038). A gate's screens can't show unless its condition holds; a scope's work inside one chosen thing. */
export type DataArea = 'gate' | 'scope';

/** A piece of information the app passes or keeps, at a high level: Session, User profile. */
export interface DataItem {
  name: string;
  kind: DataKind;
  description: string;
  /** The area it marks round the screens that need it, or null. */
  area: DataArea | null;
  /** What must be true for its screens: "signed in". Empty with no area. */
  condition: string;
}

/** The screen `from` provides `item` to the screen `to`, which needs it. */
export interface DataWire {
  item: string;
  from: string;
  to: string;
}

/** A record that `from` leads to `to`, made on Build or by the agent. */
export interface ScreenLink {
  from: string;
  to: string;
  /** How `from` opens `to`: "a See details row on each habit". Empty when nobody said. */
  how: string;
  /** The Design agent suggested it, and the person hasn't accepted it yet. */
  suggested: boolean;
}

/** A screen file the navigator doesn't use yet, so the app can't open it. */
export interface UnlistedScreen {
  name: string;
  title: string;
  file: string;
  component: string;
}

/** A box, a comment pinned to a spot, or a freehand sketch drawn on a screen in Build's phone. */
export type AnnotationKind = 'box' | 'comment' | 'sketch';
/** `open`: still to do. `addressed`: the agent says it is done. `resolved`: a person has closed it. */
export type AnnotationStatus = 'open' | 'addressed' | 'resolved';

export interface Annotation {
  id: string;
  screen: string;
  kind: AnnotationKind;
  /** Fractions of the phone's screen, from its top left: a box, a comment's pin (w and h 0), or a sketch's bounds. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** A sketch's stroke, as fractions of the screen. */
  points: { x: number; y: number }[];
  text: string;
  author: 'person' | 'agent';
  status: AnnotationStatus;
  /** The agent's answer when it marked it addressed. */
  reply: string;
  created: string;
}

export interface ScreenMap {
  screens: Screen[];
  links: ScreenLink[];
  data: DataItem[];
  wires: DataWire[];
  annotations: Annotation[];
  /** Design briefs, oldest first (vault/Decisions/0040). */
  briefs: DesignBrief[];
  /** The fake routes no server route answers yet: what the design still needs from the server. */
  openRoutes: string[];
  unlisted: UnlistedScreen[];
  problems: string[];
}

export type BriefStatus = 'draft' | 'building' | 'needs_design' | 'testing' | 'done';

/** A route the design needs from the server, as the Design agent described it. */
export interface ContractRoute {
  route: string;
  takes: string;
  returns: string;
  why: string;
}

/** How the Design agent hands a design to the Build agent (vault/Decisions/0040). */
export interface DesignBrief {
  id: string;
  title: string;
  summary: string;
  screens: string[];
  routes: ContractRoute[];
  files: string[];
  limits: string;
  status: BriefStatus;
  note: string;
  created: string;
  updated: string;
}

export type BriefInput = { title?: string; summary?: string; screens?: string[]; routes?: ContractRoute[]; limits?: string };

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
  propose: (title: string, from?: string | null, description?: string, designNotes?: string) =>
    call<Screen>('/api/screens', { method: 'POST', body: { title, ...(from ? { from } : {}), ...(description ? { description } : {}), ...(designNotes ? { designNotes } : {}) } }),
  proposeLink: (from: string, to: string, how?: string) => call<ScreenLink>('/api/links', { method: 'POST', body: { from, to, ...(how ? { how } : {}) } }),
  /** Accepts a link the Design agent suggested. */
  acceptLink: (from: string, to: string) => call<ScreenLink>(`/api/links/${seg(from)}/${seg(to)}`, { method: 'PATCH', body: { accept: true } }),
  /** The message asking the Design agent where and how a screen is reached. */
  navigationHandoff: (name: string) => call<{ message: string }>(`/api/screens/${seg(name)}/navigation/build`, { method: 'POST' }),
  rename: (name: string, title: string) => call<Screen>(`/api/screens/${seg(name)}`, { method: 'PATCH', body: { title } }),
  describe: (name: string, description: string) => call<Screen>(`/api/screens/${seg(name)}`, { method: 'PATCH', body: { description } }),
  setDesignNotes: (name: string, designNotes: string) => call<Screen>(`/api/screens/${seg(name)}`, { method: 'PATCH', body: { designNotes } }),
  /** Takes back a proposed screen, or lets go of a gone one. */
  remove: (name: string) => call<ScreenMap>(`/api/screens/${seg(name)}`, { method: 'DELETE' }),
  removeLink: (from: string, to: string) => call<ScreenMap>(`/api/links/${seg(from)}/${seg(to)}`, { method: 'DELETE' }),
  /** The message that hands a proposed screen to the agent. */
  handoff: (name: string) => call<{ message: string }>(`/api/screens/${seg(name)}/build`, { method: 'POST' }),
  handoffLink: (from: string, to: string) => call<{ message: string }>(`/api/links/${seg(from)}/${seg(to)}/build`, { method: 'POST' }),
  addUnlisted: (name: string) => call<ScreenMap>(`/api/screens/${seg(name)}/list`, { method: 'POST' }),

  // What moves between the screens (vault/Decisions/0037). The agent makes the same records
  // through Build's tools, with the same routes.
  proposeItem: (body: { name: string; kind: DataKind; description?: string }) => call<DataItem>('/api/data', { method: 'POST', body }),
  updateItem: (name: string, patch: { name?: string; kind?: DataKind; description?: string; area?: DataArea | 'none'; condition?: string }) => call<DataItem>(`/api/data/${seg(name)}`, { method: 'PATCH', body: patch }),
  removeItem: (name: string) => call<ScreenMap>(`/api/data/${seg(name)}`, { method: 'DELETE' }),
  addUse: (node: string, item: string, side: DataSide) => call<unknown>('/api/uses', { method: 'POST', body: { node, item, side } }),
  removeUse: (node: string, item: string, side: DataSide) => call<ScreenMap>(`/api/uses/${seg(node)}/${side}/${seg(item)}`, { method: 'DELETE' }),
  /** `from` must provide the item; `to` is given the need if it doesn't have it. */
  wire: (item: string, from: string, to: string) => call<DataWire>('/api/wires', { method: 'POST', body: { item, from, to } }),
  unwire: (item: string, from: string, to: string) => call<ScreenMap>(`/api/wires/${seg(item)}/${seg(from)}/${seg(to)}`, { method: 'DELETE' }),

  // Annotations drawn on a screen in the phone. The agent reads the open ones when it builds.
  annotate: (body: { screen: string; kind: AnnotationKind; x?: number; y?: number; w?: number; h?: number; points?: { x: number; y: number }[]; text?: string }) =>
    call<Annotation>('/api/annotations', { method: 'POST', body }),
  updateAnnotation: (id: string, patch: { text?: string; status?: AnnotationStatus }) => call<Annotation>(`/api/annotations/${seg(id)}`, { method: 'PATCH', body: patch }),
  removeAnnotation: (id: string) => call<ScreenMap>(`/api/annotations/${seg(id)}`, { method: 'DELETE' }),
  /** The message that hands a screen's open annotations to the agent. */
  notesHandoff: (name: string) => call<{ message: string }>(`/api/screens/${seg(name)}/notes/build`, { method: 'POST' }),
  draftBrief: (body: BriefInput & { title: string }) => call<DesignBrief>('/api/briefs', { method: 'POST', body }),
  updateBrief: (id: string, body: BriefInput) => call<DesignBrief>(`/api/briefs/${seg(id)}`, { method: 'PATCH', body }),
  removeBrief: (id: string) => call<ScreenMap>(`/api/briefs/${seg(id)}`, { method: 'DELETE' }),
  /** Hands a brief to the Build agent: freezes its contract, and gives the message for the agent. */
  buildBrief: (id: string) => call<{ brief: DesignBrief; message: string }>(`/api/briefs/${seg(id)}/build`, { method: 'POST' }),
  testBrief: (id: string) => call<{ brief: DesignBrief; message: string }>(`/api/briefs/${seg(id)}/test`, { method: 'POST' }),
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
  useEffect(
    () =>
      onEvent('screens', (data) => {
        const next = parseOrNull<ScreenMap>(data);
        if (next) setMap(next);
      }),
    [],
  );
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
