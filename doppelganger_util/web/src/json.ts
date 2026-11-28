/** Parses what a stream sent, or null if it is empty or not JSON, so one bad message can't stop the page. */
export function parseOrNull<T>(text: string): T | null {
  if (text.trim() === '') return null;
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}
