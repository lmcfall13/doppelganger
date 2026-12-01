// What one helper is given: the project it reads, the settings the adapter passes it, and the
// arguments the adapter was run with (such as `--tests T001`).
export interface KitContext {
  /** Absolute path of the project's folder. */
  projectDir: string;
  settings: Record<string, unknown>;
  args: string[];
}

/** A helper returns its output's fields, or `{ unavailable }`. The adapter that calls it prints them. */
export type Helper = (context: KitContext) => unknown | Promise<unknown>;
