export interface Store {
  size(): number;
}

// Two implementations, so a call through Store cannot name one.
export function memoryStore(): Store {
  return { size: () => 0 };
}

export function fileStore(): Store {
  return { size: () => 1 };
}
