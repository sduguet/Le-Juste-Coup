/**
 * Optional Google account (Supabase): saves progress and badges online and merges them
 * between devices. Without an account everything stays on this device, as before.
 */
import { effect, signal } from '@preact/signals';
import type { SupabaseClient, Session } from '@supabase/supabase-js';
import { awardBadges, resetListeners, settings, stats, updateSettings } from './store';
import { announceBadges } from '../components/Rewards';
import { fingerprint, mergeStats } from './merge';
import { toast } from '../components/Fx';
import { friendsState, loadFriends, publishProfile, resetPublished } from './friends';

export interface Account { id: string; name: string; email: string; avatar: string }
export type CloudState = 'off' | 'loading' | 'syncing' | 'ok' | 'error' | 'offline';

export const cloudEnabled = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
export const account = signal<Account | null>(null);
export const cloud = signal<{ state: CloudState; at: number }>({ state: 'off', at: 0 });

const AUTH_KEY = 'ljc-auth';
let clientP: Promise<SupabaseClient> | null = null;
const getClient = () => (clientP ??= import('./supabase').then((m) => m.supabase));
const hasStoredSession = () => {
  try { return !!localStorage.getItem(AUTH_KEY); } catch { return false; }
};
const returningFromGoogle = () => /[?&](code|error)=/.test(location.search);

const payload = () => ({ v: 1, stats: stats.value, prefs: { chesscom: settings.value.chesscom, friends: settings.value.friends, friendsAt: settings.value.friendsAt } });
let lastSynced = '';
let applying = false;
let running: Promise<void> | null = null;
let again = false;

/** Read the online copy, merge it with this device, write back the result if it changed. */
async function syncNow(): Promise<void> {
  const a = account.value;
  if (!a) return;
  if (running) { again = true; return running; }
  running = (async () => {
    cloud.value = { ...cloud.value, state: 'syncing' };
    try {
      const c = await getClient();
      const { data, error } = await c.from('progress').select('data').eq('user_id', a.id).maybeSingle();
      if (error) throw error;
      const remote = (data?.data ?? null) as ReturnType<typeof payload> | null;
      const merged = mergeStats(stats.value, remote?.stats);
      if (fingerprint(merged) !== fingerprint(stats.value)) { applying = true; stats.value = merged; applying = false; announceBadges(awardBadges()); }
      const rc = remote?.prefs?.chesscom;
      if (typeof rc === 'string' && rc && !settings.value.chesscom) { applying = true; updateSettings({ chesscom: rc }); applying = false; }
      // friends list: the most recently edited copy wins (removals included)
      const rf = remote?.prefs?.friends;
      const rAt = Number(remote?.prefs?.friendsAt) || 0;
      if (Array.isArray(rf) && (rAt > settings.value.friendsAt || (!settings.value.friendsAt && !settings.value.friends.length && rf.length))) {
        applying = true; updateSettings({ friends: rf.filter((x): x is string => typeof x === 'string').slice(0, 30), friendsAt: rAt }); applying = false;
      }
      const next = payload();
      const fp = fingerprint(next);
      if (!remote || fingerprint(remote) !== fp) {
        const { error: e2 } = await c.from('progress').upsert({ user_id: a.id, data: next, updated_at: new Date().toISOString() });
        if (e2) throw e2;
      }
      lastSynced = fp;
      cloud.value = { state: 'ok', at: Date.now() };
      await publishProfile(c, a.id);
      if (Date.now() - friendsState.value.at > 120_000) void loadFriends(c);
    } catch (e) {
      console.warn('[cloud] sync failed', e);
      cloud.value = { ...cloud.value, state: navigator.onLine === false ? 'offline' : 'error' };
    } finally {
      running = null;
      if (again) { again = false; void syncNow(); }
    }
  })();
  return running;
}
export const syncProgress = () => syncNow();

/** Reloads the friends' flames now (signed in only). */
export async function refreshFriends() {
  if (!account.value) return;
  await loadFriends(await getClient());
}

const signedOut = () => {
  account.value = null;
  cloud.value = { state: 'off', at: 0 };
  lastSynced = '';
  resetPublished();
  friendsState.value = { rows: {}, loading: false, error: null, at: 0, taken: false };
};

function toAccount(s: Session | null): Account | null {
  const u = s?.user;
  if (!u) return null;
  const m = (u.user_metadata ?? {}) as Record<string, string>;
  return { id: u.id, email: u.email ?? '', name: m.full_name || m.name || (u.email ?? '').split('@')[0], avatar: m.avatar_url || m.picture || '' };
}

let listening = false;
async function start() {
  if (listening) return;
  listening = true;
  cloud.value = { state: 'loading', at: 0 };
  const c = await getClient();
  c.auth.onAuthStateChange((event, session) => {
    const prev = account.value?.id;
    account.value = toAccount(session);
    if (!account.value) { signedOut(); return; }
    if (event === 'SIGNED_IN' && !prev) toast({ text: `Connecté : ${account.value.name}`, icon: '☁️' });
    if (account.value.id !== prev) setTimeout(() => void syncNow(), 0);
  });
  // OAuth return: report an error, then drop ?code / ?error from the address bar
  if (returningFromGoogle()) {
    const q = new URLSearchParams(location.search);
    const err = q.get('error_description') || q.get('error');
    if (err) toast({ text: `Connexion impossible : ${err}`, icon: '⚠️', ms: 5000 });
    await c.auth.getSession();
    history.replaceState(null, '', location.pathname);
  }
}

export async function signInWithGoogle() {
  const c = await getClient();
  await start();
  const { error } = await c.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${location.origin}/settings`, queryParams: { prompt: 'select_account' } },
  });
  if (error) toast({ text: 'Connexion Google indisponible pour le moment', icon: '⚠️' });
}

export async function signOut() {
  await syncNow();
  const c = await getClient();
  await c.auth.signOut({ scope: 'local' });
  signedOut();
  toast({ text: 'Déconnecté. Ta progression reste sur cet appareil.', icon: '👋', ms: 3200 });
}

/** Deletes the online copy (the progress on this device is kept) and signs out. */
export async function deleteOnlineData() {
  const a = account.value;
  if (!a) return false;
  const c = await getClient();
  const { error } = await c.from('progress').delete().eq('user_id', a.id);
  if (error) return false;
  await c.from('profiles').delete().eq('user_id', a.id).then(() => {}, () => {});
  await c.auth.signOut({ scope: 'local' });
  signedOut();
  return true;
}

export function initCloud() {
  if (!cloudEnabled || typeof window === 'undefined') return;
  if (hasStoredSession() || returningFromGoogle()) void start();
  // upload a few seconds after each change
  let t: ReturnType<typeof setTimeout> | undefined;
  effect(() => {
    void stats.value; void settings.value.chesscom; void settings.value.friends; void settings.value.shareFlame;
    if (applying || !account.value) return;
    if (fingerprint(payload()) === lastSynced) { const id = account.value.id; void getClient().then((c) => publishProfile(c, id)); return; }
    clearTimeout(t);
    t = setTimeout(() => void syncNow(), 5000);
  });
  // pick up what was played on another device when coming back to the app
  let lastFocus = 0;
  document.addEventListener('visibilitychange', () => {
    if (!account.value) return;
    if (document.visibilityState === 'hidden') { if (fingerprint(payload()) !== lastSynced) void syncNow(); return; }
    if (Date.now() - lastFocus > 30_000) { lastFocus = Date.now(); void syncNow(); }
  });
  window.addEventListener('online', () => { if (account.value) void syncNow(); });
  // "Réinitialiser" must also clear the online copy, otherwise the merge would bring everything back
  resetListeners.push(() => {
    const a = account.value;
    if (!a) return;
    void getClient().then((c) => c.from('progress').upsert({ user_id: a.id, data: payload(), updated_at: new Date().toISOString() }))
      .then(() => { lastSynced = fingerprint(payload()); });
  });
}
