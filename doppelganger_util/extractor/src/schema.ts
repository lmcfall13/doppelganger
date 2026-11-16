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

// A feature's client path: the code a person's action runs in the app itself, read
// from the code by the route finder as it walks to the requests. Never stored.
// What each kind means: vault/Decisions/0026.

/**
 * event: the interaction itself, where the path starts. function: a function it runs.
 * state: a useState value it sets. effect: a hook that runs because that state changed.
 * navigate: opening another screen. request: a call to the server, which joins the server graph.
 */
export type ClientNodeKind = 'event' | 'function' | 'state' | 'effect' | 'navigate' | 'request';

export interface ClientNode {
  kind: ClientNodeKind;
  label: string;
  /** Relative to the app's root. Empty for a navigate or request, which point elsewhere. */
  file: string;
  lines: [number, number];
  /** Requests only: the server route it reaches, matching a handler's `entry`. */
  route?: string;
}

export type ClientEdgeKind = 'calls' | 'sets' | 'runs' | 'navigates' | 'requests';

export interface ClientEdge {
  from: string;
  to: string;
  kind: ClientEdgeKind;
}

export interface ClientPath {
  /** Keyed by `file#Owner.name` for a named function, and `file#Owner/<kind>@line` or `<kind>:<target>` otherwise. */
  nodes: Record<string, ClientNode>;
  edges: ClientEdge[];
}

/** An interaction and the routes it can reach, such as `DELETE /todos/:id`. */
export interface InteractionRoutes extends Interaction {
  /** The named function it runs, or null for an inline handler. */
  handler: string | null;
  routes: string[];
  unresolved: RouteProblem[];
  /** The code it runs in the app on the way. */
  client: ClientPath;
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
  /** The code its triggers run in the app, merged. Computed each time, never stored. Empty when stale. */
  client: ClientPath;
}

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
}

export interface DatabaseDump {
  file: string;
  missing: boolean;
  tables: DatabaseTable[];
}

// Logic drafts: what a person draws on a screen's logic graph (level 2) before it is
// built into code. Kept in the app's .doppelganger/drafts/<Screen>.json. After a build
// the code is the truth, and the screen's client paths are read back from it (0026, 0027).

/**
 * button: an element on the screen that starts a flow. setState: change a value the screen keeps.
 * show: an element that shows a value. navigate: open another screen. scaffold: a step described
 * in words, written as a function the agent fills in.
 */
export type LogicNodeKind = 'button' | 'setState' | 'show' | 'navigate' | 'scaffold';

/** How a Set state node changes its value. */
export type StateChange = 'add 1' | 'subtract 1' | 'toggle' | 'set to';

export interface LogicNode {
  id: string;
  kind: LogicNodeKind;
  position: { x: number; y: number };
  /** button: its text. scaffold: what the step should do. */
  text?: string;
  /** setState and show: the value's name, such as `count`. */
  state?: string;
  /** setState only. */
  change?: StateChange;
  /** setState with `set to`: the text it is set to. */
  value?: string;
  /** navigate only: the screen's route name. */
  screen?: string;
  /**
   * button only: the button is already on the screen (found by its text), so Build wires its
   * onPress instead of adding a new one.
   */
  existing?: boolean;
}

/** An execution wire: when `from` finishes, `to` runs. */
export interface LogicWire {
  from: string;
  to: string;
}

export interface LogicDraft {
  nodes: LogicNode[];
  wires: LogicWire[];
}
