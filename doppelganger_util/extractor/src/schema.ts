// The process graph written to doppelganger_util/graph.json.
// What each field means: vault/Specs/Graph and Feature Spec.md.

export type Role = 'handler' | 'middleware' | `implements ${string}` | 'plain';

export type Phase = 'request' | 'setup' | 'unreached';

export interface GraphNode {
  package: string;
  file: string;
  lines: [number, number];
  owner: string | null;
  role: Role;
  phase: Phase;
  /** Handlers only: the HTTP method plus the full path. */
  entry?: string;
}

export interface Unresolved {
  line: number;
  code: string;
  why: string;
}

export interface Graph {
  /** The app's folder, relative to the repo. Node files are relative to it. */
  root: string;
  packages: string[];
  nodes: Record<string, GraphNode>;
  /** A's code calls B, and B returns to A. */
  calls: Record<string, string[]>;
  /** Express hands the request from A to B, because of registration order. */
  next: Record<string, string[]>;
  /** Code the extractor could not follow. It is never guessed. */
  unresolved: Record<string, Unresolved[]>;
}

// Interactions are what a person can do in the app. They are parsed from its
// source and never stored. A feature is keyed by one.

/** `<file>#<Component>/<Element>[<name>]/<event>`, with file relative to the app's root. */
export type FeatureKey = string;

export interface Interaction {
  key: FeatureKey;
  file: string;
  line: number;
  component: string;
  element: string;
  name: string;
  event: string;
  /** Expressions kept out of the name because they are data, such as `todo.title`. */
  data: string[];
}
