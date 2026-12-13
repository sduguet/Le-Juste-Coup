import { get, set } from 'idb-keyval';

/** Local log of seen puzzles (id -> last seen timestamp). Never blocks startup. */
const KEY = 'seen:v1';
const MAX = 20000;
const RECENT_MS = 30 * 864e5;

let seen = new Map<string, number>();
let loaded = false;
const ready = (typeof indexedDB === 'undefined' ? Promise.resolve(undefined) : get<[string, number][]>(KEY))
  .then((v) => { if (v) seen = new Map([...v, ...seen]); })
  .catch(() => {})
  .finally(() => { loaded = true; });

export const seenReady = () => ready;
export const isLoaded = () => loaded;

export function isRecentlySeen(id: string) {
  const t = seen.get(id);
  return t !== undefined && Date.now() - t < RECENT_MS;
}
export function seenAt(id: string) { return seen.get(id) ?? 0; }

let saveTimer: ReturnType<typeof setTimeout> | undefined;
export function markSeen(id: string) {
  seen.delete(id);
  seen.set(id, Date.now());
  if (seen.size > MAX) {
    const extra = seen.size - MAX;
    let i = 0;
    for (const k of seen.keys()) { if (i++ >= extra) break; seen.delete(k); }
  }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { void set(KEY, [...seen.entries()]).catch(() => {}); }, 1000);
}
