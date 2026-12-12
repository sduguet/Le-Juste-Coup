import { signal, effect, computed } from '@preact/signals';
import { DEFAULT_GLICKO, type Glicko } from './glicko';
import type { Puzzle } from './puzzle-engine';
import { setSoundEnabled } from './sound';
import { addDays, capMissed, dayKeyOf, isDue, onFail, onSuccess, type Card } from './srs';
import { BADGES, BOARD_UNLOCK, DAILY_GOAL, earnedBadges, type BadgeContext } from './badges';

export type BoardTheme = 'lunar' | 'green' | 'wood' | 'blue' | 'grey' | 'neon' | 'inferno' | 'gold';

export interface Settings {
  theme: 'dark' | 'light';
  board: BoardTheme;
  sound: boolean;
  haptics: boolean;
  autoQueen: boolean;
  coords: boolean;
  showLegal: boolean;
  /** Push reminder (18:30 when the daily puzzle isn't done): subscribed on this device. */
  push: boolean;
  /** Chess.com username (empty when not set). */
  chesscom: string;
  /** Show my flame and records to friends who follow my Chess.com username (signed in only). */
  shareFlame: boolean;
  /** Chess.com usernames of followed friends. */
  friends: string[];
  /** Last edit of the friends list (to merge it between devices). */
  friendsAt: number;
}

export interface HistoryItem { id: string; rating: number; ok: boolean; mode: 'streak' | 'theme' | 'review'; at: number; themes: string[] }
export interface RunRecord { score: number; maxDiff: number; at: number }
export interface ThemeStat { n: number; ws: number; wt: number }

export interface Stats {
  glicko: Glicko;
  ratingHistory: { at: number; r: number }[];
  streakBest: number;
  runs: RunRecord[];
  themeStats: Record<string, ThemeStat>;
  catProgress: Record<string, { solved: number; attempts: number }>;
  history: HistoryItem[];
  days: Record<string, number>;
  totalSolved: number;
  totalAttempts: number;
  badges: Record<string, number>;
  cleanRun: number;
  missed: Puzzle[];
  /** Review schedule of each missed puzzle, by puzzle id. */
  cards: Record<string, Card>;
  /** Positions mastered in review (id → day), so another device's stale copy can't bring them back. */
  mastered: Record<string, string>;
  /** Puzzles solved per day (the daily flame needs at least one). Days turn at 2 a.m. */
  solvedDays: Record<string, number>;
  /** Longest daily flame ever. */
  flameBest: number;
  installDismissedAt: number;
  /** Last time the reminder opt-in card was answered or dismissed. */
  pushAskedAt: number;
}

const KEY = 'ljc:v1';
export { DAILY_GOAL, BADGES };

const defaultSettings: Settings = {
  theme: 'dark', board: 'lunar', sound: true, haptics: true, autoQueen: false, coords: true, showLegal: true,
  push: false, chesscom: '', shareFlame: true, friends: [], friendsAt: 0,
};
const defaultStats = (): Stats => ({
  glicko: { ...DEFAULT_GLICKO }, ratingHistory: [], streakBest: 0, runs: [], themeStats: {}, catProgress: {},
  history: [], days: {}, totalSolved: 0, totalAttempts: 0, badges: {}, cleanRun: 0, missed: [], cards: {}, mastered: {}, solvedDays: {}, flameBest: 0, installDismissedAt: 0, pushAskedAt: 0,
});

/**
 * Days with a solved puzzle, for a save from before the daily flame: exact (from the history) over the
 * period the history covers, else every day played (the old day keys turned at midnight).
 */
export function solvedDaysFromOldSave(st: Pick<Stats, 'days' | 'history'>): Record<string, number> {
  const out: Record<string, number> = {};
  const oldest = st.history.length ? Math.min(...st.history.map((h) => h.at)) : Infinity;
  const covered = Number.isFinite(oldest) ? dayKeyOf(new Date(oldest)) : '9999';
  for (const [k, n] of Object.entries(st.days)) if (n > 0 && k < covered) out[k] = 1;
  for (const h of st.history) if (h.ok) { const k = dayKeyOf(new Date(h.at)); out[k] = (out[k] ?? 0) + 1; }
  return out;
}

/** Longest run of consecutive days with a solved puzzle. */
export function longestFlame(solvedDays: Record<string, number>): number {
  let best = 0, run = 0, prev = '';
  for (const d of Object.keys(solvedDays).filter((k) => solvedDays[k] > 0).sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return best;
}

/** Set when an old save had every reminder kind off (the device must unsubscribe). */
export let pushTurnedOff = false;

function load(): { settings: Settings; stats: Stats } {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const st: Stats = { ...defaultStats(), ...p.stats };
      // saves from before the daily flame: every day played counts as a day with a solved puzzle
      if (!p.stats?.solvedDays) {
        st.solvedDays = solvedDaysFromOldSave(st);
        st.flameBest = Math.max(st.flameBest, longestFlame(st.solvedDays));
      }
      const { remindErrors: _e, remindStreak: _s, ...savedSettings } = p.settings ?? {};
      // both old reminder kinds were off: that meant no reminder at all
      if (_e === false && _s === false && savedSettings.push) { savedSettings.push = false; pushTurnedOff = true; }
      p.settings = savedSettings;
      // errors saved before spaced repetition existed are due right away
      const cards = { ...st.cards };
      for (const m of st.missed) cards[m.id] ??= { step: 0, due: dayKeyOf(new Date()) };
      return { settings: { ...defaultSettings, ...p.settings }, stats: { ...st, cards } };
    }
  } catch { /* corrupted or unavailable */ }
  const prefersLight = typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches;
  return { settings: { ...defaultSettings, theme: prefersLight ? 'light' : 'dark' }, stats: defaultStats() };
}

const initial = load();
export const settings = signal<Settings>(initial.settings);
export const stats = signal<Stats>(initial.stats);

let saveTimer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const data = { settings: settings.value, stats: stats.value };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* quota */ }
  }, 250);
});
effect(() => {
  const s = settings.value;
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = s.theme;
  document.documentElement.dataset.board = s.board;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.theme === 'dark' ? '#0b0a1a' : '#f3e9d2');
  setSoundEnabled(s.sound);
});
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => {
    try { localStorage.setItem(KEY, JSON.stringify({ settings: settings.value, stats: stats.value })); } catch { /* */ }
  });
}

export function updateSettings(patch: Partial<Settings>) {
  settings.value = { ...settings.value, ...patch };
}
export function updateStats(fn: (s: Stats) => Partial<Stats>) {
  const s = stats.value;
  stats.value = { ...s, ...fn(s) };
}
export const resetListeners: (() => void)[] = [];
export function resetProgress() {
  stats.value = defaultStats();
  if (!boardUnlocked(settings.value.board)) updateSettings({ board: 'lunar' });
  for (const f of resetListeners) f();
}
export { defaultStats };

/** Day of the app (it turns at 2 a.m. local time). */
export const dayKey = (d = new Date()) => dayKeyOf(d);

/**
 * Daily flame: consecutive days with at least one solved puzzle. Today still counts as "alive"
 * until it ends (2 a.m.), so a flame lit yesterday is shown, waiting for today's puzzle.
 */
export function flameOf(solvedDays: Record<string, number>, today: string): number {
  let d = solvedDays[today] ? today : addDays(today, -1);
  let n = 0;
  while (solvedDays[d] && n < 5000) { n++; d = addDays(d, -1); }
  return n;
}

/** Current day, refreshed every minute so the flame and the daily goal roll over at 2 a.m. */
export const today = signal(dayKey());
if (typeof window !== 'undefined') {
  setInterval(() => { const d = dayKey(); if (d !== today.value) today.value = d; }, 60e3);
  document.addEventListener?.('visibilitychange', () => { today.value = dayKey(); });
}

export const todayCount = computed(() => stats.value.days[today.value] ?? 0);
export const flame = computed(() => flameOf(stats.value.solvedDays, today.value));
/** True once a puzzle is solved today: the flame is safe until tomorrow 2 a.m. */
export const flameLit = computed(() => !!stats.value.solvedDays[today.value]);
/** @deprecated old name of the flame */
export const dayStreak = flame;

/** Called once per day, on the first solved puzzle (the flame just grew). */
export const flameListeners: ((n: number) => void)[] = [];

/** Missed puzzles whose review is due today (oldest due first). */
export const dueReviews = computed(() => {
  const t = today.value;
  const { missed, cards } = stats.value;
  return missed.filter((m) => isDue(cards[m.id], t)).sort((a, b) => (cards[a.id]?.due ?? '').localeCompare(cards[b.id]?.due ?? ''));
});

/** Median of the max difficulty reached on the last 5 runs (streak level). */
export const streakLevel = computed(() => {
  const r = stats.value.runs.slice(-5).map((x) => x.maxDiff).sort((a, b) => a - b);
  if (!r.length) return null;
  return r[Math.floor(r.length / 2)];
});

export interface AttemptInput {
  puzzle: Puzzle;
  ok: boolean;
  mode: HistoryItem['mode'];
  category?: string;
}

/** Records one finished puzzle in stats (history, daily goal, theme stats). Returns newly unlocked badges. */
export function recordAttempt({ puzzle, ok, mode, category }: AttemptInput): string[] {
  const unlocked: string[] = [];
  let lit = 0;
  updateStats((s) => {
    const day = dayKey();
    today.value = day;
    const themeStats = { ...s.themeStats };
    const w = Math.min(2, Math.max(0.25, 1 + (puzzle.rating - s.glicko.rating) / 400));
    for (const t of puzzle.themes) {
      const cur = themeStats[t] ?? { n: 0, ws: 0, wt: 0 };
      themeStats[t] = { n: cur.n + 1, ws: cur.ws + (ok ? w : 0), wt: cur.wt + w };
    }
    const catProgress = { ...s.catProgress };
    if (category) {
      const c = catProgress[category] ?? { solved: 0, attempts: 0 };
      catProgress[category] = { solved: c.solved + (ok ? 1 : 0), attempts: c.attempts + 1 };
    }
    const history = [{ id: puzzle.id, rating: puzzle.rating, ok, mode, at: Date.now(), themes: puzzle.themes }, ...s.history].slice(0, 100);
    const days = { ...s.days, [day]: (s.days[day] ?? 0) + 1 };
    // keep ~120 days
    const keys = Object.keys(days).sort();
    if (keys.length > 120) for (const k of keys.slice(0, keys.length - 120)) delete days[k];
    let missed = s.missed;
    const cards = { ...s.cards };
    let mastered = s.mastered;
    if (!ok) {
      cards[puzzle.id] = onFail(day);
      if (!missed.some((m) => m.id === puzzle.id)) missed = capMissed([puzzle, ...missed], cards, puzzle.id);
      if (mastered[puzzle.id]) { mastered = { ...mastered }; delete mastered[puzzle.id]; }
    } else if (mode === 'review') {
      const next = onSuccess(cards[puzzle.id], day);
      if (next) cards[puzzle.id] = next;
      else {
        missed = missed.filter((m) => m.id !== puzzle.id);
        delete cards[puzzle.id];
        mastered = Object.fromEntries([...Object.entries(mastered), [puzzle.id, day]].slice(-300));
      }
    }
    for (const id of Object.keys(cards)) if (!missed.some((m) => m.id === id)) delete cards[id];
    let solvedDays = s.solvedDays;
    let flameBest = s.flameBest;
    if (ok) {
      if (!solvedDays[day]) lit = 1;
      solvedDays = { ...solvedDays, [day]: (solvedDays[day] ?? 0) + 1 };
      const k = Object.keys(solvedDays).sort();
      if (k.length > 400) for (const x of k.slice(0, k.length - 400)) delete solvedDays[x];
      const f = flameOf(solvedDays, day);
      if (lit) lit = f;
      flameBest = Math.max(flameBest, f);
    }
    const next: Stats = { ...s, themeStats, catProgress, history, days, missed, cards, mastered, solvedDays, flameBest, totalSolved: s.totalSolved + (ok ? 1 : 0), totalAttempts: s.totalAttempts + 1 };
    const badges = { ...s.badges };
    for (const id of earnedBadges(next, { ok, mode, hour: new Date().getHours(), settings: settings.value })) {
      if (!badges[id]) { badges[id] = Date.now(); unlocked.push(id); }
    }
    return { ...next, badges };
  });
  if (lit) for (const f of flameListeners) f(lit);
  return unlocked;
}

/** Gives every badge the current stats deserve (e.g. after a rating change). Returns the new ones. */
export function awardBadges(ctx: BadgeContext = {}): string[] {
  const s = stats.value;
  const fresh = earnedBadges(s, { settings: settings.value, ...ctx }).filter((id) => !s.badges[id]);
  if (fresh.length) updateStats((x) => ({ badges: { ...x.badges, ...Object.fromEntries(fresh.map((id) => [id, Date.now()])) } }));
  return fresh;
}

/** A board is available when it needs no badge, or its badge is owned. */
export const boardUnlocked = (b: BoardTheme, s: Stats = stats.value) => !BOARD_UNLOCK[b] || !!s.badges[BOARD_UNLOCK[b]!];

export function giveBadge(id: string): boolean {
  if (stats.value.badges[id]) return false;
  updateStats((s) => ({ badges: { ...s.badges, [id]: Date.now() } }));
  return true;
}
