/**
 * Review reminders: app-icon badge, and Web Push subscription synced with /api/push.
 * The server only receives a small summary (due review days, daily flame, last day with a solved puzzle, time zone).
 */
import { effect, signal } from '@preact/signals';
import { dayKey, dueReviews, flame, flameListeners, pushTurnedOff, settings, stats, updateSettings, updateStats } from './store';
import { addDays } from './srs';
import { navigate } from './router';

export type PushSupport = 'ok' | 'ios-install' | 'unsupported';

const standalone = () => matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
const ios = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function pushSupport(): PushSupport {
  if (typeof window === 'undefined') return 'unsupported';
  const api = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (ios() && !standalone()) return 'ios-install';
  return api ? 'ok' : 'unsupported';
}

/** VAPID public key served by /api/push; null when the server isn't configured (or offline). */
export const pushKey = signal<string | null | undefined>(undefined);
export const permission = signal<NotificationPermission | 'unsupported'>(
  typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
);

async function loadKey() {
  if (pushKey.value) return pushKey.value;
  try {
    const r = await fetch('/api/push', { headers: { accept: 'application/json' } });
    const j = r.ok && r.headers.get('content-type')?.includes('json') ? await r.json() : null;
    pushKey.value = j?.publicKey ?? null;
  } catch { pushKey.value = null; }
  return pushKey.value;
}

function b64ToBytes(b64: string) {
  const s = atob((b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** What the server needs to decide whether a reminder is useful today. */
export function summary() {
  const s = stats.value;
  const today = dayKey();
  const due = s.missed.map((m) => s.cards[m.id]?.due ?? today).sort().slice(0, 60);
  const lit = !!s.solvedDays[today];
  const solved = Object.keys(s.solvedDays).sort();
  return {
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris',
    due,
    streak: flame.value,
    streakDay: lit ? today : addDays(today, -1),
    // the day only counts with a solved puzzle: opening the app isn't enough
    lastPlayed: solved[solved.length - 1] ?? '',
  };
}

async function registration() {
  if (!('serviceWorker' in navigator)) return null;
  return Promise.race([navigator.serviceWorker.ready, new Promise<null>((r) => setTimeout(() => r(null), 4000))]);
}

async function post(sub: PushSubscription, test = false) {
  const r = await fetch('/api/push', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ subscription: sub.toJSON(), state: summary(), ...(test ? { test: true } : {}) }),
    keepalive: !test, // still delivered when the app is being closed
  });
  if (!r.ok) throw new Error(`push ${r.status}`);
  return r.json().catch(() => ({}));
}

/** Sends a real notification to this device right away, through the server (checks the whole chain). */
export async function sendTestPush(): Promise<'sent' | 'wait' | 'failed' | 'unavailable'> {
  if (!settings.value.push || typeof Notification === 'undefined' || Notification.permission !== 'granted') return 'unavailable';
  try {
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return 'unavailable';
    const j = await post(sub, true);
    return j.test === 'sent' || j.test === 'wait' ? j.test : 'failed';
  } catch {
    return 'failed';
  }
}

/** Asks for permission (must run from a tap) and subscribes this device. */
export async function enablePush(): Promise<'ok' | 'denied' | 'unavailable' | 'error'> {
  if (pushSupport() !== 'ok') return 'unavailable';
  const key = await loadKey();
  if (!key) return 'unavailable';
  const perm = await Notification.requestPermission();
  permission.value = perm;
  updateStats(() => ({ pushAskedAt: Date.now() }));
  if (perm !== 'granted') return 'denied';
  try {
    const reg = await registration();
    if (!reg) return 'unavailable';
    const sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(key) }));
    await post(sub);
    updateSettings({ push: true });
    return 'ok';
  } catch {
    return 'error';
  }
}

export async function disablePush() {
  updateSettings({ push: false });
  updateStats(() => ({ pushAskedAt: Date.now() })); // a choice: the default reminder won't come back
  try {
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) {
      await fetch('/api/push', { method: 'DELETE', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }).catch(() => {});
      await sub.unsubscribe();
    }
  } catch { /* */ }
}

let syncTimer: ReturnType<typeof setTimeout> | undefined;
let dirty = false;
async function sync() {
  clearTimeout(syncTimer);
  if (!settings.value.push || typeof Notification === 'undefined') return;
  permission.value = Notification.permission;
  if (Notification.permission !== 'granted') { updateSettings({ push: false }); return; }
  try {
    const reg = await registration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) { updateSettings({ push: false }); return; }
    dirty = false;
    await post(sub);
  } catch { dirty = true; /* offline: next time */ }
}

export function initReminders() {
  if (typeof window === 'undefined') return;
  // icon badge = positions to review today (installed app, where supported)
  effect(() => {
    const n = dueReviews.value.length;
    const nav = navigator as any;
    if (!nav.setAppBadge) return;
    (n > 0 ? nav.setAppBadge(n) : nav.clearAppBadge()).catch(() => {});
  });
  // keep the server summary fresh: on open, then a few seconds after each change
  let first = true;
  effect(() => {
    void stats.value; void settings.value.push;
    dirty = true;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, first ? 1500 : 15000);
    first = false;
  });
  // the first solved puzzle of the day must reach the server at once, or the 18:30 reminder would go out anyway
  flameListeners.push(() => { clearTimeout(syncTimer); syncTimer = setTimeout(sync, 800); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && dirty) void sync(); });
  // reminders switched off in the old per-kind settings: unsubscribe this device
  if (pushTurnedOff) void disablePush();
  // a tapped notification asks an open window to route in-app
  navigator.serviceWorker?.addEventListener('message', (e) => {
    if (e.data?.type === 'navigate' && typeof e.data.url === 'string' && e.data.url.startsWith('/')) navigate(e.data.url);
  });
  if (pushSupport() === 'ok') void loadKey();
}
