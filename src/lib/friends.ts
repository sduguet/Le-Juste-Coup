/**
 * Friends: Chess.com's public API has no friends list, so friends are added by Chess.com username.
 * Each signed-in player who linked a Chess.com username (and keeps "Partager ma flamme" on) has a
 * small public row in Supabase `profiles`; friends read it to see the flame and records.
 */
import { signal } from '@preact/signals';
import type { SupabaseClient } from '@supabase/supabase-js';
import { addDays } from './srs';
import { flame, settings, stats, today, updateSettings } from './store';
import { chesscom, lookup, USERNAME } from './chesscom';

export interface FriendRow {
  chesscom: string;
  avatar: string | null;
  flame: number;
  flame_day: string | null;
  /** End of the owner's last played day (2 a.m. in the owner's time zone). */
  lit_until: string | null;
  flame_best: number;
  streak_best: number;
}

export const MAX_FRIENDS = 30;
export type FriendsState = { rows: Record<string, FriendRow>; loading: boolean; error: 'setup' | 'network' | null; at: number;
  /** My Chess.com username is already linked to another account. */
  taken: boolean };
export const friendsState = signal<FriendsState>({ rows: {}, loading: false, error: null, at: 0, taken: false });

/** End of a day of the app (next day, 2 a.m. local time of this device). */
export function dayEnd(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d + 1, 2, 0, 0);
}

/**
 * Flame as seen now, in the owner's time: alive until 24 h after the end of their last played day.
 * Older rows without lit_until fall back to the viewer's day.
 */
export function liveFlame(r: Pick<FriendRow, 'flame' | 'flame_day' | 'lit_until'>, now = Date.now(), day = today.value) {
  if (!r.flame_day || !r.flame) return 0;
  if (r.lit_until) return now < Date.parse(r.lit_until) + 864e5 ? r.flame : 0;
  return r.flame_day < addDays(day, -1) ? 0 : r.flame;
}
/** The friend's day has turned and they haven't played yet: the flame waits for today's puzzle. */
export function pending(r: Pick<FriendRow, 'flame' | 'flame_day' | 'lit_until'>, now = Date.now(), day = today.value) {
  if (liveFlame(r, now, day) <= 0) return false;
  return r.lit_until ? now >= Date.parse(r.lit_until) : r.flame_day !== day;
}

const missingTable = (e: any) => e && (e.code === '42P01' || e.code === 'PGRST205' || e.code === 'PGRST202' || /relation .*profiles|profiles.*schema cache|friends_lookup/i.test(e.message ?? ''));

/** This player's own row, as it would be published. */
export function myRow(): FriendRow | null {
  const u = settings.value.chesscom.toLowerCase();
  if (!u) return null;
  const solved = Object.keys(stats.value.solvedDays).sort();
  const avatar = chesscom.value.data?.username.toLowerCase() === u ? chesscom.value.data.avatar ?? null : null;
  return {
    chesscom: u,
    avatar: avatar && avatar.startsWith('https://') && avatar.length < 400 ? avatar : null,
    flame: flame.value,
    flame_day: solved[solved.length - 1] ?? null,
    lit_until: solved.length ? dayEnd(solved[solved.length - 1]).toISOString() : null,
    flame_best: stats.value.flameBest,
    streak_best: stats.value.streakBest,
  };
}

let published = '';
/** Publishes (or removes) this player's public row. Never throws: friends are a bonus. */
export async function publishProfile(c: SupabaseClient, userId: string) {
  const row = settings.value.shareFlame ? myRow() : null;
  const key = row ? JSON.stringify(row) : 'none';
  if (key === published) return;
  try {
    const { error } = row
      ? await c.from('profiles').upsert({ user_id: userId, ...row }, { onConflict: 'user_id' })
      : await c.from('profiles').delete().eq('user_id', userId);
    if (error) {
      if (missingTable(error)) friendsState.value = { ...friendsState.value, error: 'setup' };
      else if (error.code === '23505') { friendsState.value = { ...friendsState.value, taken: true }; published = key; }
      else console.warn('[friends] publish', error);
      return;
    }
    published = key;
    if (friendsState.value.taken) friendsState.value = { ...friendsState.value, taken: false };
  } catch (e) { console.warn('[friends] publish', e); }
}
export const resetPublished = () => { published = ''; friendsState.value = { ...friendsState.value, taken: false }; };

/** Reads the rows of the followed usernames. */
export async function loadFriends(c: SupabaseClient) {
  const names = settings.value.friends.map((x) => x.toLowerCase()).slice(0, MAX_FRIENDS);
  if (!names.length) { friendsState.value = { ...friendsState.value, rows: {}, loading: false, error: null, at: Date.now() }; return; }
  friendsState.value = { ...friendsState.value, loading: true };
  try {
    // only through friends_lookup(): the table itself can't be listed
    const { data, error } = await c.rpc('friends_lookup', { names });
    if (error) throw error;
    const rows: Record<string, FriendRow> = {};
    for (const r of (data ?? []) as FriendRow[]) rows[r.chesscom] = r;
    friendsState.value = { ...friendsState.value, rows, loading: false, error: null, at: Date.now() };
  } catch (e) {
    friendsState.value = { ...friendsState.value, loading: false, error: missingTable(e) ? 'setup' : 'network' };
  }
}

/** Adds a friend after checking the username exists on Chess.com. Returns an error message, or null. */
export async function addFriend(input: string): Promise<string | null> {
  const name = input.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?chess\.com\/member\//i, '').replace(/\/.*$/, '');
  if (!USERNAME.test(name)) return 'Pseudo invalide : lettres, chiffres, - et _ uniquement.';
  const list = settings.value.friends;
  if (name.toLowerCase() === settings.value.chesscom.toLowerCase()) return 'C’est ton propre pseudo 🙂';
  if (list.some((f) => f.toLowerCase() === name.toLowerCase())) return 'Déjà dans tes amis.';
  if (list.length >= MAX_FRIENDS) return `${MAX_FRIENDS} amis au maximum.`;
  const r = await lookup(name);
  if (typeof r === 'string') return r;
  const display = r.url?.split('/').pop() || r.username;
  updateSettings({ friends: [...settings.value.friends, USERNAME.test(display) ? display : r.username], friendsAt: Date.now() });
  return null;
}

export function removeFriend(name: string) {
  updateSettings({ friends: settings.value.friends.filter((f) => f.toLowerCase() !== name.toLowerCase()), friendsAt: Date.now() });
}
