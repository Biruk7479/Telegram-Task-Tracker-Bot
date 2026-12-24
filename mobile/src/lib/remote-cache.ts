// The in-memory half of lib/remote.ts: what each key holds and who is showing it.
const memory = new Map<string, unknown>();
const listeners = new Set<() => void>();
const newest = new Map<string, number>(); // per key: the last request started
let requests = 0;

const tell = () => listeners.forEach((l) => l());

export const peek = <T>(key: string) => memory.get(key) as T | undefined;

export const put = (key: string, data: unknown) => {
  memory.set(key, data);
  tell();
};

export const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

export const nextRequest = (key: string) => {
  newest.set(key, ++requests);
  return requests;
};
export const isNewest = (key: string, request: number) => newest.get(key) === request;

/** On logout: nothing of the old login may be shown to the next one. */
export function forgetRemote() {
  memory.clear();
  newest.clear();
  tell();
}
