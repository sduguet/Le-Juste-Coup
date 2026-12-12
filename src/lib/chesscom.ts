/** Chess.com public data (profile + ratings) for the username saved in the settings. */
import { signal } from '@preact/signals';
import { settings } from './store';

export interface CcRating { last?: number; best?: number; win: number; loss: number; draw: number }
export interface ChessComData {
  username: string;
  name?: string;
  avatar?: string;
  title?: string;
  country?: string; // ISO 3166-1 alpha-2
  url?: string;
  joined?: number;
  lastOnline?: number;
  followers?: number;
  league?: string;
  ratings: { rapid?: CcRating; blitz?: CcRating; bullet?: CcRating; daily?: CcRating };
  tactics?: { highest?: number; lowest?: number };
  puzzleRush?: number;
  fide?: number;
  fetchedAt: number;
}

export const USERNAME = /^[A-Za-z0-9_-]{2,30}$/;
const CACHE = 'ljc:chesscom';
const FRESH = 3 * 3600e3;

function readCache(): ChessComData | null {
  try { return JSON.parse(localStorage.getItem(CACHE) ?? 'null'); } catch { return null; }
}
export const chesscom = signal<{ data: ChessComData | null; loading: boolean; error: string | null }>({ data: readCache(), loading: false, error: null });

function rating(x: any): CcRating | undefined {
  if (!x?.last?.rating) return undefined;
  return { last: x.last.rating, best: x.best?.rating, win: x.record?.win ?? 0, loss: x.record?.loss ?? 0, draw: x.record?.draw ?? 0 };
}

export function normalize(profile: any, stats: any): ChessComData {
  return {
    username: profile.username ?? '',
    name: profile.name || undefined,
    avatar: profile.avatar || undefined,
    title: profile.title || undefined,
    country: typeof profile.country === 'string' ? profile.country.split('/').pop()?.toUpperCase() : undefined,
    url: profile.url,
    joined: profile.joined,
    lastOnline: profile.last_online,
    followers: profile.followers,
    league: profile.league || undefined,
    ratings: { rapid: rating(stats?.chess_rapid), blitz: rating(stats?.chess_blitz), bullet: rating(stats?.chess_bullet), daily: rating(stats?.chess_daily) },
    tactics: stats?.tactics ? { highest: stats.tactics.highest?.rating, lowest: stats.tactics.lowest?.rating } : undefined,
    puzzleRush: stats?.puzzle_rush?.best?.score,
    fide: stats?.fide || undefined,
    fetchedAt: Date.now(),
  };
}

async function fetchRaw(u: string): Promise<{ profile: any; stats: any } | 'not_found'> {
  // our Vercel function first (cached, no CORS issue), then Chess.com directly (local dev)
  try {
    const r = await fetch(`/api/chesscom?u=${encodeURIComponent(u)}`, { headers: { accept: 'application/json' } });
    if (r.headers.get('content-type')?.includes('json')) {
      if (r.status === 404) return 'not_found';
      if (r.ok) return r.json();
    }
  } catch { /* fall through */ }
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}`;
  const p = await fetch(base);
  if (p.status === 404) return 'not_found';
  if (!p.ok) throw new Error(`chess.com ${p.status}`);
  const s = await fetch(`${base}/stats`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return { profile: await p.json(), stats: s };
}

/** Looks a username up. Returns the data, or an error message in French. */
export async function lookup(u: string): Promise<ChessComData | string> {
  const name = u.trim();
  if (!USERNAME.test(name)) return 'Pseudo invalide : lettres, chiffres, - et _ uniquement.';
  try {
    const raw = await fetchRaw(name);
    if (raw === 'not_found') return `Aucun joueur « ${name} » sur Chess.com.`;
    return normalize(raw.profile, raw.stats);
  } catch {
    return navigator.onLine === false ? 'Hors ligne : réessaie une fois connecté.' : 'Chess.com ne répond pas, réessaie dans un instant.';
  }
}

function store(d: ChessComData | null) {
  try { d ? localStorage.setItem(CACHE, JSON.stringify(d)) : localStorage.removeItem(CACHE); } catch { /* */ }
}

/** Refreshes the saved player's data when it's missing or older than a few hours. */
export async function refreshChessCom(force = false) {
  const u = settings.value.chesscom;
  const cur = chesscom.value;
  if (!u) { if (cur.data) { chesscom.value = { data: null, loading: false, error: null }; store(null); } return; }
  const same = cur.data && cur.data.username.toLowerCase() === u.toLowerCase();
  if (!force && same && Date.now() - cur.data!.fetchedAt < FRESH) return;
  if (cur.loading) return;
  chesscom.value = { ...cur, loading: true, error: null };
  const r = await lookup(u);
  if (typeof r === 'string') chesscom.value = { data: same ? cur.data : null, loading: false, error: r };
  else { chesscom.value = { data: r, loading: false, error: null }; store(r); }
}

/** Saves (or clears) the username after checking it exists. */
export async function setChessComUser(u: string): Promise<string | null> {
  const name = u.trim();
  if (!name) {
    settings.value = { ...settings.value, chesscom: '' };
    chesscom.value = { data: null, loading: false, error: null };
    store(null);
    return null;
  }
  chesscom.value = { ...chesscom.value, loading: true, error: null };
  const r = await lookup(name);
  if (typeof r === 'string') { chesscom.value = { ...chesscom.value, loading: false, error: r }; return r; }
  settings.value = { ...settings.value, chesscom: r.username };
  chesscom.value = { data: r, loading: false, error: null };
  store(r);
  return null;
}

export const flag = (cc?: string) =>
  cc && /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '';

/** Starting level suggestion from Chess.com (tactics peak, else rapid), for new players. */
export function suggestedLevel(d: ChessComData | null): number | null {
  const v = d?.tactics?.highest ?? d?.ratings.rapid?.last ?? d?.ratings.blitz?.last;
  return v ? Math.max(600, Math.min(2600, Math.round(v / 10) * 10)) : null;
}
