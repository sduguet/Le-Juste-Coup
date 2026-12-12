import { signal, effect, computed } from '@preact/signals';
import { DEFAULT_GLICKO, type Glicko } from './glicko';
import type { Puzzle } from './puzzle-engine';
import { setSoundEnabled } from './sound';
import { dayKeyOf, isDue, onFail, onSuccess, type Card } from './srs';

export type BoardTheme = 'lunar' | 'green' | 'wood' | 'blue' | 'grey';

export interface Settings {
  theme: 'dark' | 'light';
  board: BoardTheme;
  sound: boolean;
  haptics: boolean;
  autoQueen: boolean;
  coords: boolean;
  showLegal: boolean;
  /** Push reminders: subscribed on this device, and which kinds. */
  push: boolean;
  remindErrors: boolean;
  remindStreak: boolean;
  /** Chess.com username (empty when not set). */
  chesscom: string;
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
  installDismissedAt: number;
  /** Last time the reminder opt-in card was answered or dismissed. */
  pushAskedAt: number;
}

const KEY = 'ljc:v1';
export const DAILY_GOAL = 10;

const defaultSettings: Settings = {
  theme: 'dark', board: 'lunar', sound: true, haptics: true, autoQueen: false, coords: true, showLegal: true,
  push: false, remindErrors: true, remindStreak: true, chesscom: '',
};
const defaultStats = (): Stats => ({
  glicko: { ...DEFAULT_GLICKO }, ratingHistory: [], streakBest: 0, runs: [], themeStats: {}, catProgress: {},
  history: [], days: {}, totalSolved: 0, totalAttempts: 0, badges: {}, cleanRun: 0, missed: [], cards: {}, mastered: {}, installDismissedAt: 0, pushAskedAt: 0,
});

function load(): { settings: Settings; stats: Stats } {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw);
      const st: Stats = { ...defaultStats(), ...p.stats };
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
  for (const f of resetListeners) f();
}
export { defaultStats };

export const dayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const todayCount = computed(() => stats.value.days[dayKey()] ?? 0);

/** Consecutive days with the daily goal met; one automatic "freeze" per ISO week bridges a missed day. */
export const dayStreak = computed(() => {
  const days = stats.value.days;
  const d = new Date();
  let streak = (days[dayKey(d)] ?? 0) >= DAILY_GOAL ? 1 : 0;
  const freezeUsed = new Set<string>();
  const week = (x: Date) => {
    const t = new Date(Date.UTC(x.getFullYear(), x.getMonth(), x.getDate()));
    const dn = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dn);
    const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
    return `${t.getUTCFullYear()}-${Math.ceil(((+t - +y) / 864e5 + 1) / 7)}`;
  };
  for (let i = 1; i < 400; i++) {
    d.setDate(d.getDate() - 1);
    if ((days[dayKey(d)] ?? 0) >= DAILY_GOAL) { streak++; continue; }
    const w = week(d);
    // a freeze only bridges a gap if an earlier day was played
    const prev = new Date(d); prev.setDate(prev.getDate() - 1);
    if (!freezeUsed.has(w) && streak > 0 && (days[dayKey(prev)] ?? 0) >= DAILY_GOAL) { freezeUsed.add(w); continue; }
    break;
  }
  return streak;
});

/** Missed puzzles whose review is due today (oldest due first). */
export const dueReviews = computed(() => {
  const today = dayKey();
  const { missed, cards } = stats.value;
  return missed.filter((m) => isDue(cards[m.id], today)).sort((a, b) => (cards[a.id]?.due ?? '').localeCompare(cards[b.id]?.due ?? ''));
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
  updateStats((s) => {
    const day = dayKey();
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
      if (!missed.some((m) => m.id === puzzle.id)) missed = [puzzle, ...missed].slice(0, 60);
      cards[puzzle.id] = onFail(day);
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
    const badges = { ...s.badges };
    const give = (id: string) => { if (!badges[id]) { badges[id] = Date.now(); unlocked.push(id); } };
    if (ok && mode === 'review') give('reviewed');
    const played = Object.keys(catProgress).length;
    if (played >= 10) give('explorer');
    if ((s.totalSolved + (ok ? 1 : 0)) >= 100) give('hundred');
    if (days[day] === DAILY_GOAL) give('goal');
    return { themeStats, catProgress, history, days, missed, cards, mastered, badges, totalSolved: s.totalSolved + (ok ? 1 : 0), totalAttempts: s.totalAttempts + 1 };
  });
  return unlocked;
}

export function giveBadge(id: string): boolean {
  if (stats.value.badges[id]) return false;
  updateStats((s) => ({ badges: { ...s.badges, [id]: Date.now() } }));
  return true;
}

export const BADGES: Record<string, { name: string; desc: string; icon: string }> = {
  first: { name: 'Premier pas', desc: 'Résoudre un premier puzzle', icon: '🌱' },
  streak5: { name: 'Bien lancé', desc: 'Streak de 5', icon: '🔥' },
  streak10: { name: 'En feu', desc: 'Streak de 10', icon: '⚡' },
  streak20: { name: 'Inarrêtable', desc: 'Streak de 20', icon: '🚀' },
  streak30: { name: 'Machine tactique', desc: 'Streak de 30', icon: '🏆' },
  streak50: { name: 'Légende', desc: 'Streak de 50', icon: '👑' },
  explorer: { name: 'Explorateur', desc: 'Jouer 10 thèmes différents', icon: '🧭' },
  clean20: { name: 'Sans indice', desc: '20 puzzles de thèmes réussis d’affilée au 1er essai', icon: '🎯' },
  reviewed: { name: 'Revu et maîtrisé', desc: 'Réussir un puzzle raté en révision', icon: '🔁' },
  goal: { name: 'Objectif du jour', desc: `Résoudre ${DAILY_GOAL} puzzles en une journée`, icon: '📅' },
  hundred: { name: 'Centurion', desc: 'Résoudre 100 puzzles', icon: '💯' },
};
