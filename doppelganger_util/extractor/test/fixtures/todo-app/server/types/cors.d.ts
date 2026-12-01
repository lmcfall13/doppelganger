// The frozen copy has no install of its own, so nothing provides `cors`. This says only what
// the server uses of it, so the reader sees `cors()` as a call into a library, as it does in
// the real app (which has @types/cors).
declare module 'cors' {
  import type { RequestHandler } from 'express';
  export default function cors(): RequestHandler;
}
