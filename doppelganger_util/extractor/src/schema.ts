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
}

/** A route the server answers, as the Routes adapter reports it: the one place routes are kept. */
export interface RouteEntry {
  method: string;
  /** The complete path, with every mount. */
  path: string;
  /** A graph node ID, or null when a library serves it (such as Swagger). */
  handler: string | null;
  note?: string;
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

/** What the page and the server read: the graph, with the Routes adapter's routes beside it. */
export interface AppGraph extends Graph {
  routes: RouteEntry[];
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

// Explanations and operations, kept in Doppelganger's database
// (vault/Decisions/0023 and vault/Specs/Agent Tools and Storage Spec.md).
// They point into the graph by node ID and never change it.

/** A glossary term's permanent ID, such as `t4`. */
export type TermId = string;

/** One term in the project glossary. A stage has no `stages`; a part lists the stages it may sit under. */
export interface GlossaryTerm {
  id: TermId;
  name: string;
  explanation: string;
  stages: TermId[];
}

/** ok: as written. check: the function's code changed since. stale: gone from the code or from this feature. */
export type AnnotationStatus = 'ok' | 'check' | 'stale';

/** One function as it appears in one feature. */
export interface Annotation {
  node: string;
  stage: TermId;
  part: TermId;
  /** Crucial in this feature, shown with ★. */
  key: boolean;
  note: string;
  status: AnnotationStatus;
}

/** An edge between two nodes. Its kind (`calls` or `next`) is read from the graph. */
export interface EdgeRef {
  from: string;
  to: string;
}

/** A named group of nodes and edges, such as the outcome "Not found". check: one of its nodes is gone. */
export interface Selection {
  id: string;
  name: string;
  text: string;
  nodes: string[];
  edges: EdgeRef[];
  status: 'ok' | 'check';
}

export type ProposalStatus = 'open' | 'approved' | 'done' | 'cancelled';

/**
 * A node a proposal adds or removes. An added node's ID is the one it will have once
 * written, `file#name`, so it is a ghost until the code has it. A removed node stays in
 * the graph, marked, until the code no longer has it.
 */
export interface ProposedNode {
  id: string;
  name: string;
  file: string;
  change: 'add' | 'remove';
}

export interface ProposedEdge extends EdgeRef {
  kind: 'calls' | 'next';
  change: 'add' | 'remove';
}

/** Drawn over the graph. It never changes the graph: only the code changing does. */
export interface Proposal {
  id: string;
  /** The feature it is drawn over, or null when it is drawn over a scope. */
  feature: FeatureKey | null;
  /** The scope it is drawn over, or null when it is drawn over a feature. */
  scope: string | null;
  status: ProposalStatus;
  nodes: ProposedNode[];
  edges: ProposedEdge[];
}

/** Everything explained about one feature. */
export interface FeatureExplanation {
  key: FeatureKey;
  stageTitles: Record<TermId, string>;
  partTitles: Record<TermId, string>;
  annotations: Annotation[];
  selections: Selection[];
  proposals: Proposal[];
}

/** Everything in the explanation layer, as sent to the page. Features with nothing explained are left out. */
/**
 * The part of the graph the agent chose to show, when no feature covers the work, such as a
 * screen that isn't built yet (vault/Decisions/0034). Edges are the graph's own between
 * these nodes; an empty list means starting from scratch.
 */
export interface Scope {
  id: string;
  title: string;
  nodes: string[];
  /** The Build screen it is for, when there is one. */
  screen: string | null;
  created: string;
}

/** A scope and the proposals drawn over it. */
export interface ScopeView extends Scope {
  proposals: Proposal[];
}

export interface Explanations {
  glossary: GlossaryTerm[];
  features: Record<FeatureKey, FeatureExplanation>;
  /** Every scope the agent set, newest last. */
  scopes: Record<string, ScopeView>;
}

// The agent panel's chat. The conversation is Claude Code's own session; the server
// passes it to the page in these shapes and keeps no copy.

/** Part of a message: text the agent or the user wrote, or a tool the agent used. */
export type ChatPart = { kind: 'text'; text: string } | { kind: 'tool'; name: string; summary: string };

export interface ChatTurn {
  role: 'user' | 'assistant';
  parts: ChatPart[];
}

/** A past conversation, newest first in a list. */
export interface ChatSession {
  id: string;
  title: string;
  /** Milliseconds since the epoch. */
  updated: number;
}

/** What the server streams to the page while the agent works, as `chat` events. */
export type ChatEvent =
  | { type: 'start'; session: string | null; text: string }
  | { type: 'session'; session: string }
  | { type: 'delta'; session: string; text: string }
  | { type: 'part'; session: string; part: ChatPart }
  | { type: 'done'; session: string | null; error?: string };

// Tests belong to the mini-app. These describe what Doppelganger reads from them.
// Each test's header states its data, read from the code as plain values.

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };

/** integration: requests sent to the API in order. unit: one function called. unstructured: no header. */
export type TestKind = 'integration' | 'unit' | 'unstructured';

export interface TestStep {
  /** The given user whose token is sent. */
  as?: string;
  request: { method: string; path: string; body?: Json };
  /** The status, and the parts of the body that must match. */
  expect: { status: number; body?: Json };
}

export interface IntegrationSpec {
  kind: 'integration';
  given: { users?: string[]; todos?: Record<string, string[]> };
  steps: TestStep[];
  /** Whether it also checks something in code that the header can't say. */
  hasCheck: boolean;
}

export interface UnitSpec {
  kind: 'unit';
  /** The function called, as written. */
  call: string;
  input: Json[];
  expect: Json;
  hasCheck: boolean;
}

export type TestSpec = IntegrationSpec | UnitSpec;

export interface TestInfo {
  id: TestId;
  name: string;
  package: string;
  file: string;
  line: number;
  kind: TestKind;
  /** The header, or null for an unstructured test. */
  spec: TestSpec | null;
  /** Parts of the header that aren't plain data, or a missing header. */
  problems: string[];
}

export interface TestList {
  tests: TestInfo[];
  unnumbered: { file: string; line: number; name: string }[];
  duplicates: TestId[];
  /** Numbered tests written without a header. */
  unstructured: TestId[];
}

/** The outcome of an on-demand run. Never stored. */
export interface TestResult {
  id: TestId;
  status: 'passed' | 'failed' | 'skipped';
  durationMs: number;
  failure?: string;
  /** What actually came back: each step's status and body, or the value a unit test's call returned. */
  actual?: unknown;
}

/** The mini-app's database as it is right now. Never stored. */
export interface DatabaseTable {
  name: string;
  columns: string[];
  rows: (string | number | null)[][];
  truncated: boolean;
  /** Why there are no rows to show, when the database could not be read. Absent when the rows are real. */
  why?: string;
}

export interface DatabaseDump {
  file: string;
  missing: boolean;
  tables: DatabaseTable[];
  /** When `missing`: why the Database adapters have nothing, in their words. */
  why?: string;
}
