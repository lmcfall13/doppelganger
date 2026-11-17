import type { IncomingMessage, ServerResponse } from 'node:http';

// What every group of API routes shares: errors, reading and checking the body,
// sending JSON, and matching a path with parameters.

const MAX_BODY = 1024 * 1024;
export const LOCAL_NAMES = new Set(['localhost', '127.0.0.1']);

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** One request, as a group of routes sees it. */
export interface RouteContext {
  req: IncomingMessage;
  res: ServerResponse;
  method: string;
  pathname: string;
  /** Throws unless the request may change data: from this machine, with a JSON body. */
  checkWrite(): void;
  /** The same check for a request with no body, such as a delete or an action. */
  checkOrigin(): void;
}

/** Answers the request and returns true, or returns false when none of its routes match. */
export type Routes = (context: RouteContext) => Promise<boolean>;

// Any web page can send requests to localhost. A page that rebinds its own
// domain to this machine arrives with a Host other than these names.
export function isLocalHost(req: IncomingMessage): boolean {
  return LOCAL_NAMES.has((req.headers.host ?? '').replace(/:\d+$/, ''));
}

/**
 * Matches `/api/features/:key/annotations/:node` against a path. Each parameter is one
 * URL-encoded segment, so keys and node IDs with `/` or `#` in them work. Null when it doesn't match.
 */
export function match(pattern: string, pathname: string): Record<string, string> | null {
  const want = pattern.split('/');
  const got = pathname.split('/');
  if (want.length !== got.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) params[want[i].slice(1)] = decodeKey(got[i]);
    else if (want[i] !== got[i]) return null;
  }
  return params;
}

export function decodeKey(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    throw new ApiError(400, 'The key is not valid URL encoding');
  }
}

export async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ApiError(413, 'The body is too large');
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (text.trim() === '') return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new ApiError(400, 'The body is not valid JSON');
  }
}

/** Reads a JSON object body, or fails with 400. */
export async function readObject(req: IncomingMessage): Promise<Record<string, unknown>> {
  const body = await readJson(req);
  if (!isObject(body)) throw new ApiError(400, 'Send an object');
  return body;
}

export function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function stringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new ApiError(400, `${field} must be a list of strings`);
  }
  return value as string[];
}

/** A string field: required ones must be present, optional ones may be missing. */
export function text(body: Record<string, unknown>, field: string, required: true): string;
export function text(body: Record<string, unknown>, field: string, required?: false): string | undefined;
export function text(body: Record<string, unknown>, field: string, required = false): string | undefined {
  const value = body[field];
  if (value === undefined && !required) return undefined;
  if (typeof value !== 'string') throw new ApiError(400, `${field} must be a string`);
  return value;
}

export function flag(body: Record<string, unknown>, field: string): boolean | undefined {
  const value = body[field];
  if (value === undefined) return undefined;
  if (typeof value !== 'boolean') throw new ApiError(400, `${field} must be true or false`);
  return value;
}

export function optionalList(body: Record<string, unknown>, field: string): string[] | undefined {
  return body[field] === undefined ? undefined : stringList(body[field], field);
}

export function safeUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}
