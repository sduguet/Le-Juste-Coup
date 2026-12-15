import { signal, effect, computed } from '@preact/signals';
import { DEFAULT_GLICKO, type Glicko } from './glicko';
import type { Puzzle } from './puzzle-engine';
import { setSoundEnabled } from './sound';
import { addDays, capMissed, dayKeyOf, DEMON_MAX_GAP, isDue, schedule, type Card, type Grade } from './srs';
import { updatePerf, expectedScore, LEVEL_BAND, type TagPerf } from './perf';
import { mainTheme } from './categories';
import { BADGES, BOARD_UNLOCK, DAILY_GOAL, earnedBadges, type BadgeContext } from './badges';
import type { SquareStat } from './coords';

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

export type PlayMode = 'streak' | 'theme' | 'review' | 'learn' | 'session' | 'opening' | 'warmup' | 'games' | 'defense' | 'candidates';
export interface HistoryItem { id: string; rating: number; ok: boolean; mode: PlayMode; at: number; themes: string[] }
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
  /** Reliable per-motif performance (observed − expected, decayed). */
  themePerf: Record<string, TagPerf>;
  /** Last rated puzzle (ms): the rating's uncertainty grows back with the days away. */
  ratedAt: number;
  /** Days of the daily session completed (the daily goal). */
  sessionDays: Record<string, number>;
  /** Rest days used to keep the flame alive (day → 1). */
  restDays: Record<string, number>;
  /** Rest days in stock (max 2), one earned per 7 completed sessions. */
  restStock: number;
  /** Completed sessions already turned into rest days. */
  restEarned: number;
  /** Opening repertoire (idea 21): chosen openings, node cards, learned lines. */
  rep: Repertoire;
  /** Theoretical endgames (idea 22): node cards and learned positions. */
  endgames: { cards: Record<string, Card>; learned: Record<string, string> };
  /** "Save your progress" card dismissed (ms). */
  loginAskedAt: number;
  coords: CoordStats;
  notation: NotationStats;
  defense: DefenseStats;
}

/** Coordinates training (conclave « Coordonnées »). */
export interface CoordStats {
  /** Best score per set of settings (see `recordKey`); for « sans chrono » runs, the best time in ms. */
  best: Record<string, number>;
  /** Longest run of right answers per set of settings. */
  series: Record<string, number>;
  /** Per square, seen from a side: "we4", "bd5". */
  sq: Record<string, SquareStat>;
  /** Last runs (to know a beginner and to show progress). */
  runs: { k: string; score: number; at: number }[];
}
/** « Lis le coup »: best score per level and notation ("pieces|fr"). */
export interface NotationStats { best: Record<string, number>; runs: number }
/** The defence modes (conclave « La seule défense qui tienne »). */
export interface DefenseStats {
  /** Rating of the « Défends-toi » puzzles, apart from the tactics rating. */
  glicko: Glicko;
  ratedAt: number;
  ratingHistory: { at: number; r: number }[];
  /** Defence puzzles played and saved (all defence modes). */
  played: number;
  saves: number;
  /** Saves where a threat was on the board (« catastrophes évitées »), and those where it was a mate. */
  ghosts: number;
  matesAvoided: number;
  /** Right defences in a row, and the best such run (« Sang-froid »). */
  clean: number;
  cleanBest: number;
  /** Threats spotted / asked (step 0 and « Quelle est la menace ? »). */
  seen: number;
  asked: number;
  /** The last mistake was a threat not seen: the threat step is required again. */
  needThreat: boolean;
  survivalBest: number;
  /** What went wrong on a defence that became a demon: threat not seen, or wrong parry. */
  tags: Record<string, 'threat' | 'parry'>;
}

export interface Repertoire {
  /** Chosen opening ids. */
  chosen: string[];
  /** Node cards (position where it's my move) by node id. */
  cards: Record<string, Card>;
  /** Lines learned (line id → day learned). */
  learned: Record<string, string>;
  /** New lines started per day (max 3). */
  newByDay: Record<string, number>;
  /** My move at the variant choices of an opening ("opening id|moves before" → my move); absent: the default move. */
  prefer?: Record<string, string>;
}

const KEY = 'ljc:v1';
export { DAILY_GOAL, BADGES };
/** Rest days: one earned per 7 completed sessions, at most 2 in stock. */
export const REST_EVERY = 7, REST_MAX = 2;

const defaultSettings: Settings = {
  theme: 'dark', board: 'lunar', sound: true, haptics: true, autoQueen: false, coords: true, showLegal: true,
  push: false, chesscom: '', shareFlame: true, friends: [], friendsAt: 0,
};
const defaultStats = (): Stats => ({
  glicko: { ...DEFAULT_GLICKO }, ratingHistory: [], streakBest: 0, runs: [], themeStats: {}, catProgress: {},
  history: [], days: {}, totalSolved: 0, totalAttempts: 0, badges: {}, cleanRun: 0, missed: [], cards: {}, mastered: {}, solvedDays: {}, flameBest: 0, installDismissedAt: 0, pushAskedAt: 0,
  themePerf: {}, ratedAt: 0, sessionDays: {}, restDays: {}, restStock: 0, restEarned: 0,
  rep: { chosen: [], cards: {}, learned: {}, newByDay: {} }, endgames: { cards: {}, learned: {} }, loginAskedAt: 0,
  coords: defaultCoords(), notation: { best: {}, runs: 0 }, defense: defaultDefense(),
});
export const defaultCoords = (): CoordStats => ({ best: {}, series: {}, sq: {}, runs: [] });
export const defaultDefense = (): DefenseStats => ({
  glicko: { ...DEFAULT_GLICKO }, ratedAt: 0, ratingHistory: [], played: 0, saves: 0, ghosts: 0, matesAvoided: 0,
  clean: 0, cleanBest: 0, seen: 0, asked: 0, needThreat: false, survivalBest: 0, tags: {},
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
      st.coords = { ...defaultCoords(), ...st.coords };
      st.defense = { ...defaultDefense(), ...st.defense };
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

/** Set when the last save failed (storage full or blocked): the shell shows a warning. */
export const saveFailed = signal(false);
function persist(data: unknown) {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    if (saveFailed.value) saveFailed.value = false;
  } catch {
    saveFailed.value = true;
  }
}

let saveTimer: ReturnType<typeof setTimeout> | undefined;
effect(() => {
  const data = { settings: settings.value, stats: stats.value };
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => persist(data), 250);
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
  window.addEventListener('pagehide', () => persist({ settings: settings.value, stats: stats.value }));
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
 * A rest day keeps the flame alive without adding to it.
 */
export function flameOf(solvedDays: Record<string, number>, today: string, restDays: Record<string, number> = {}): number {
  let d = solvedDays[today] ? today : addDays(today, -1);
  let n = 0, guard = 0;
  while ((solvedDays[d] || restDays[d]) && guard++ < 5000) { if (solvedDays[d]) n++; d = addDays(d, -1); }
  return n;
}

/**
 * Spends rest days on the missed days just before today, when it saves a flame (a gap no longer than the
 * stock, right after a lit day). Pure: returns the patch to apply, or null.
 */
export function restPatch(s: Pick<Stats, 'solvedDays' | 'restDays' | 'restStock'>, today: string): Pick<Stats, 'restDays' | 'restStock'> | null {
  if (!s.restStock) return null;
  const gap: string[] = [];
  let d = addDays(today, -1);
  while (!s.solvedDays[d] && !s.restDays[d] && gap.length <= s.restStock) { gap.push(d); d = addDays(d, -1); }
  if (!gap.length || gap.length > s.restStock || !(s.solvedDays[d] || s.restDays[d])) return null;
  return { restDays: { ...s.restDays, ...Object.fromEntries(gap.map((g) => [g, 1])) }, restStock: s.restStock - gap.length };
}

/** Turns completed sessions into rest days (one per 7, max 2 in stock). */
export function restEarnPatch(s: Pick<Stats, 'sessionDays' | 'restStock' | 'restEarned'>): Pick<Stats, 'restStock' | 'restEarned'> | null {
  const done = Object.keys(s.sessionDays).length;
  let { restStock, restEarned } = s;
  while (done - restEarned >= REST_EVERY) { restEarned += REST_EVERY; restStock = Math.min(REST_MAX, restStock + 1); }
  return restEarned !== s.restEarned ? { restStock, restEarned } : null;
}

/** Current day, refreshed every minute so the flame and the daily goal roll over at 2 a.m. */
export const today = signal(dayKey());
if (typeof window !== 'undefined') {
  setInterval(() => { const d = dayKey(); if (d !== today.value) today.value = d; }, 60e3);
  document.addEventListener?.('visibilitychange', () => { today.value = dayKey(); });
}

export const todayCount = computed(() => stats.value.days[today.value] ?? 0);
export const flame = computed(() => flameOf(stats.value.solvedDays, today.value, stats.value.restDays));
/** The daily goal: today's session completed. */
export const sessionDone = computed(() => !!stats.value.sessionDays[today.value]);

/** Applies pending rest days (on start and when the day turns). */
export function checkRestDays() {
  const p = restPatch(stats.value, today.value);
  if (p) updateStats(() => p);
}
if (typeof window !== 'undefined') effect(() => { void today.value; queueMicrotask(checkRestDays); });

/** Marks today's session as done (the daily goal) and earns rest days. Returns true the first time today. */
export function completeSession(): boolean {
  const d = dayKey();
  if (stats.value.sessionDays[d]) return false;
  updateStats((s) => {
    // never trimmed: one key per day, and rest days are earned from their count
    const sessionDays = { ...s.sessionDays, [d]: 1 };
    const next = { ...s, sessionDays };
    return { sessionDays, ...(restEarnPatch({ ...next, restEarned: Math.min(s.restEarned, Object.keys(sessionDays).length) }) ?? {}) };
  });
  return true;
}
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
  /** Solved (with or without the routine hint). */
  ok: boolean;
  mode: PlayMode;
  category?: string;
  /** Result for stats: 1 first try, 0.5 with the routine hint, 0 failed. Defaults to ok ? 1 : 0. */
  score?: 0 | 0.5 | 1;
  /** The demon card this attempt reviews (the demon itself, or its twin). */
  reviewOf?: string;
  /** Grade for that card (computed by the caller: slow success, hint...). */
  grade?: Grade;
  /** A failure may become a demon (not when replaying an error inside a session). */
  canCreateDemon?: boolean;
  /** Counted in per-motif performance (no hint beyond the routine). */
  countPerf?: boolean;
  /** Moves demon cards (false for a puzzle replayed later in the same session: already handled). */
  touchCards?: boolean;
}

/** Records one finished puzzle in stats (history, daily goal, theme stats, demons). Returns newly unlocked badges. */
export function recordAttempt({ puzzle, ok, mode, category, score, reviewOf, grade, canCreateDemon = true, countPerf = true, touchCards = true }: AttemptInput): string[] {
  const unlocked: string[] = [];
  let lit = 0;
  const o = score ?? (ok ? 1 : 0);
  updateStats((s) => {
    const day = dayKey();
    today.value = day;
    const nowS = Math.round(Date.now() / 1000);
    const player = s.glicko.rating;
    const themeStats = { ...s.themeStats };
    const w = Math.min(2, Math.max(0.25, 1 + (puzzle.rating - player) / 400));
    for (const t of puzzle.themes) {
      const cur = themeStats[t] ?? { n: 0, ws: 0, wt: 0 };
      themeStats[t] = { n: cur.n + 1, ws: cur.ws + (o * w), wt: cur.wt + w };
    }
    let themePerf = s.themePerf;
    if (countPerf) {
      themePerf = { ...s.themePerf };
      const e = expectedScore(player, puzzle.rating);
      const atLevel = Math.abs(puzzle.rating - player) <= LEVEL_BAND;
      for (const t of puzzle.themes) themePerf[t] = updatePerf(themePerf[t], o, e, nowS, atLevel);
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
    const cardId = !touchCards ? undefined : reviewOf ?? (missed.some((m) => m.id === puzzle.id) ? puzzle.id : undefined);
    if (cardId && grade) {
      // a review (the demon or its twin): move its card on the ladder
      const next = schedule(cards[cardId], grade, day);
      if (next) cards[cardId] = next;
      else {
        missed = missed.filter((m) => m.id !== cardId);
        delete cards[cardId];
        mastered = Object.fromEntries([...Object.entries(mastered), [cardId, day]].slice(-300));
      }
    } else if (!ok && touchCards && canCreateDemon && !cardId && !cards[puzzle.id] && puzzle.rating < player + DEMON_MAX_GAP) {
      // a new demon: only puzzles within reach (not far above the level), back tomorrow
      cards[puzzle.id] = schedule(undefined, 'fail', day)!;
      missed = capMissed([puzzle, ...missed], cards, puzzle.id);
      if (mastered[puzzle.id]) { mastered = { ...mastered }; delete mastered[puzzle.id]; }
    } else if (!ok && cardId && !grade) {
      // failed again outside a review (e.g. met in another mode): back to the review tomorrow
      cards[cardId] = schedule(cards[cardId], 'fail', day)!;
    }
    for (const id of Object.keys(cards)) if (!missed.some((m) => m.id === id)) delete cards[id];
    let solvedDays = s.solvedDays;
    let flameBest = s.flameBest;
    if (ok) {
      if (!solvedDays[day]) lit = 1;
      solvedDays = { ...solvedDays, [day]: (solvedDays[day] ?? 0) + 1 };
      const k = Object.keys(solvedDays).sort();
      if (k.length > 400) for (const x of k.slice(0, k.length - 400)) delete solvedDays[x];
      const f = flameOf(solvedDays, day, s.restDays);
      if (lit) lit = f;
      flameBest = Math.max(flameBest, f);
    }
    const next: Stats = { ...s, themeStats, themePerf, catProgress, history, days, missed, cards, mastered, solvedDays, flameBest, totalSolved: s.totalSolved + (ok ? 1 : 0), totalAttempts: s.totalAttempts + 1 };
    const badges = { ...s.badges };
    const reviewWin = !!cardId && !!grade && grade !== 'fail';
    for (const id of earnedBadges(next, { ok, mode: reviewWin ? 'review' : mode, hour: new Date().getHours(), settings: settings.value })) {
      if (!badges[id]) { badges[id] = Date.now(); unlocked.push(id); }
    }
    return { ...next, badges };
  });
  if (lit) for (const f of flameListeners) f(lit);
  return unlocked;
}

/**
 * A finished training run that isn't a puzzle (coordinates, notation, threats) keeps the daily flame alive,
 * like one solved puzzle (conclave: « une partie compte comme 1 puzzle pour la flamme »).
 */
export function creditFlame() {
  let lit = 0;
  updateStats((s) => {
    const day = dayKey();
    today.value = day;
    if (!s.solvedDays[day]) lit = 1;
    const solvedDays = { ...s.solvedDays, [day]: (s.solvedDays[day] ?? 0) + 1 };
    const f = flameOf(solvedDays, day, s.restDays);
    if (lit) lit = f;
    return { solvedDays, flameBest: Math.max(s.flameBest, f) };
  });
  if (lit) for (const f of flameListeners) f(lit);
}

/** Main motif of a puzzle (for the journal and stats). */
export const motifOf = (p: Puzzle) => mainTheme(p.themes);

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
