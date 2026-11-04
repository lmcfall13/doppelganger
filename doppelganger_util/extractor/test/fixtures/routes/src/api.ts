export function request(method: string, path: string) {
  return fetch(path, { method });
}

export const listA = () => request('GET', '/a');
export const listB = () => request('GET', '/b');
export const removeA = (id: string) => request('DELETE', `/a/${id}`);
export const missing = () => request('GET', '/nope');
export const computed = (path: string) => request('GET', path);
