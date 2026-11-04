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
// source and never stored. Interactions that run the same named function are one
// feature, keyed by that function; an interaction with an inline handler is a
// feature on its own, keyed by itself.

/**
 * A named handler, `file#Owner.name` (for example `mobile/src/screens/LoginScreen.tsx#LoginScreen.submit`),
 * or an interaction, `<file>#<Component>/<Element>[<name>]/<event>`. Files are relative to the app's root.
 */
export type FeatureKey = string;

export interface Interaction {
  key: FeatureKey;
  file: string;
  line: number;
  component: string;
  element: string;
  name: string;
  /** Where the name came from: a naming attribute, the element's text, its handler, or its position. */
  nameFrom: 'label' | 'text' | 'handler' | 'position';
  event: string;
  /** Expressions kept out of the name because they are data, such as `todo.title`. */
  data: string[];
}

/** A request the route finder reached but could not read. It is reported, never guessed. */
export interface RouteProblem extends Unresolved {
  file: string;
}

/** An interaction and the routes it can reach, such as `DELETE /todos/:id`. */
export interface InteractionRoutes extends Interaction {
  /** The named function it runs, or null for an inline handler. */
  handler: string | null;
  routes: string[];
  unresolved: RouteProblem[];
}

// Features live in doppelganger_util/features.json, one record per interaction.

/** T followed by three digits, written at the start of a test's name in the mini-app. */
export type TestId = string;

export interface Feature {
  description: string;
  tests: TestId[];
  /** How the graph looks for this feature: node ID to position. Empty until drag and drop. */
  layout: Record<string, { x: number; y: number }>;
}

export interface FeatureFile {
  features: Record<FeatureKey, Feature>;
}

/** What the page receives: a saved record merged with what the source says today. */
export interface FeatureView extends Feature {
  key: FeatureKey;
  /** Computed from the source each time, never stored. Empty when stale. */
  routes: string[];
  unresolved: RouteProblem[];
  /** current: parsed and saved. new: parsed, no record yet. stale: saved, no longer in the source. */
  status: 'current' | 'new' | 'stale';
  /** The named function its triggers run, or null for an inline handler. */
  handler: string | null;
  /** The interactions that run it, such as a button and the Enter key. Empty when stale. */
  triggers: Interaction[];
  /** The database tables its subgraph touches. Computed each time, never stored. */
  tables: string[];
}

// Tests belong to the mini-app. These describe what Doppelganger reads from them.

export interface TestInfo {
  id: TestId;
  name: string;
  package: string;
  file: string;
  line: number;
}

export interface TestList {
  tests: TestInfo[];
  unnumbered: { file: string; line: number; name: string }[];
  duplicates: TestId[];
}

/** The outcome of an on-demand run. Never stored. */
export interface TestResult {
  id: TestId;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  failure?: string;
}

/** The mini-app's database as it is right now. Never stored. */
export interface DatabaseTable {
  name: string;
  columns: string[];
  rows: (string | number | null)[][];
  truncated: boolean;
}

export interface DatabaseDump {
  file: string;
  missing: boolean;
  tables: DatabaseTable[];
}
