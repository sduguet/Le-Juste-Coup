/**
 * Badges and the rewards they unlock. Pure: no store import at runtime, so it can be tested alone.
 * A badge is owned once its id is in stats.badges; `earned` says whether the current stats deserve it
 * (badges earned in the moment, like a streak of 20, are given by the game screens instead).
 */
import type { BoardTheme, Settings, Stats } from './store';

export type BadgeGroup = 'flame' | 'streak' | 'volume' | 'rating' | 'review' | 'special';

export interface BadgeDef {
  name: string;
  desc: string;
  icon: string;
  group: BadgeGroup;
  /** Current value and target, for the progress bar of a locked badge. */
  progress?: (s: Stats) => [number, number];
  /** Unlocked board. */
  reward?: BoardTheme;
}

export const DAILY_GOAL = 10;

const goalDays = (s: Stats) => Object.values(s.days).filter((n) => n >= DAILY_GOAL).length;
const rated = (s: Stats) => (s.glicko.rd <= 120 ? Math.round(s.glicko.rating) : 0);
const flameP = (n: number) => (s: Stats) => [Math.min(n, s.flameBest ?? 0), n] as [number, number];
const solvedP = (n: number) => (s: Stats) => [Math.min(n, s.totalSolved), n] as [number, number];
const ratingP = (n: number) => (s: Stats) => [Math.min(n, rated(s)), n] as [number, number];

export const BADGE_GROUPS: { id: BadgeGroup; name: string }[] = [
  { id: 'flame', name: 'Flamme quotidienne' },
  { id: 'streak', name: 'Streak de puzzles' },
  { id: 'rating', name: 'Rating tactique' },
  { id: 'volume', name: 'Puzzles résolus' },
  { id: 'review', name: 'Révisions' },
  { id: 'special', name: 'Défis' },
];

export const BADGES: Record<string, BadgeDef> = {
  // flame: one solved puzzle per day, the day turns at 2 a.m.
  flame3: { name: 'Étincelle', desc: 'Flamme de 3 jours', icon: '✨', group: 'flame', progress: flameP(3) },
  flame7: { name: 'Feu de camp', desc: 'Flamme de 7 jours', icon: '🏕️', group: 'flame', progress: flameP(7), reward: 'neon' },
  flame14: { name: 'Brasier', desc: 'Flamme de 14 jours', icon: '🔥', group: 'flame', progress: flameP(14) },
  flame30: { name: 'Volcan', desc: 'Flamme de 30 jours', icon: '🌋', group: 'flame', progress: flameP(30), reward: 'inferno' },
  flame100: { name: 'Soleil', desc: 'Flamme de 100 jours', icon: '☀️', group: 'flame', progress: flameP(100) },
  flame365: { name: 'Éternel', desc: 'Flamme de 365 jours', icon: '♾️', group: 'flame', progress: flameP(365) },
  // puzzle streak (given by the streak screen)
  first: { name: 'Premier pas', desc: 'Résoudre un premier puzzle', icon: '🌱', group: 'streak' },
  streak5: { name: 'Bien lancé', desc: 'Streak de 5', icon: '🚩', group: 'streak' },
  streak10: { name: 'En feu', desc: 'Streak de 10', icon: '⚡', group: 'streak' },
  streak20: { name: 'Inarrêtable', desc: 'Streak de 20', icon: '🚀', group: 'streak' },
  streak30: { name: 'Machine tactique', desc: 'Streak de 30', icon: '🏆', group: 'streak', reward: 'gold' },
  streak50: { name: 'Légende', desc: 'Streak de 50', icon: '👑', group: 'streak' },
  // rating (once it is reliable)
  r1400: { name: 'Club', desc: 'Rating tactique de 1400', icon: '♟️', group: 'rating', progress: ratingP(1400) },
  r1600: { name: 'Compétiteur', desc: 'Rating tactique de 1600', icon: '♞', group: 'rating', progress: ratingP(1600) },
  r1800: { name: 'Expert', desc: 'Rating tactique de 1800', icon: '♜', group: 'rating', progress: ratingP(1800) },
  r2000: { name: 'Maître', desc: 'Rating tactique de 2000', icon: '♛', group: 'rating', progress: ratingP(2000) },
  // volume
  hundred: { name: 'Centurion', desc: 'Résoudre 100 puzzles', icon: '💯', group: 'volume', progress: solvedP(100) },
  s500: { name: 'Marathonien', desc: 'Résoudre 500 puzzles', icon: '🏃', group: 'volume', progress: solvedP(500) },
  s1000: { name: 'Millénaire', desc: 'Résoudre 1000 puzzles', icon: '🏛️', group: 'volume', progress: solvedP(1000) },
  goal: { name: 'Objectif du jour', desc: `Jouer ${DAILY_GOAL} puzzles en une journée`, icon: '📅', group: 'volume' },
  goal7: { name: 'Assidu', desc: `Atteindre l’objectif du jour 7 fois`, icon: '🗓️', group: 'volume', progress: (s) => [Math.min(7, goalDays(s)), 7] },
  // review
  reviewed: { name: 'Revu et maîtrisé', desc: 'Réussir un puzzle raté en révision', icon: '🔁', group: 'review' },
  mastered10: { name: 'Mémoire d’éléphant', desc: 'Maîtriser 10 positions ratées (fin de la révision)', icon: '🐘', group: 'review', progress: (s) => [Math.min(10, Object.keys(s.mastered ?? {}).length), 10] },
  // challenges
  explorer: { name: 'Explorateur', desc: 'Jouer 10 thèmes différents', icon: '🧭', group: 'special', progress: (s) => [Math.min(10, Object.keys(s.catProgress).length), 10] },
  explorer25: { name: 'Globe-trotteur', desc: 'Jouer 25 thèmes différents', icon: '🌍', group: 'special', progress: (s) => [Math.min(25, Object.keys(s.catProgress).length), 25] },
  clean20: { name: 'Sans indice', desc: '20 puzzles de thèmes réussis d’affilée au 1er essai', icon: '🎯', group: 'special' },
  earlyBird: { name: 'Lève-tôt', desc: 'Résoudre un puzzle entre 5 h et 8 h', icon: '🌅', group: 'special' },
  nightOwl: { name: 'Oiseau de nuit', desc: 'Résoudre un puzzle entre minuit et 2 h', icon: '🦉', group: 'special' },
  linked: { name: 'Double vie', desc: 'Relier ton compte Chess.com', icon: '🔗', group: 'special' },
};

export interface BadgeContext {
  /** The attempt that just ended, if any. */
  ok?: boolean;
  mode?: 'streak' | 'theme' | 'review';
  hour?: number;
  settings?: Pick<Settings, 'chesscom'>;
}

/** Badges deserved by these stats (plus the attempt that just ended). Owned ones included. */
export function earnedBadges(s: Stats, ctx: BadgeContext = {}): string[] {
  const out: string[] = [];
  for (const [id, b] of Object.entries(BADGES)) {
    if (b.progress) {
      const [cur, target] = b.progress(s);
      if (cur >= target) out.push(id);
    }
  }
  if (Object.values(s.days).some((n) => n >= DAILY_GOAL)) out.push('goal');
  if (ctx.ok && ctx.mode === 'review') out.push('reviewed');
  if (ctx.ok && ctx.hour !== undefined) {
    if (ctx.hour >= 5 && ctx.hour < 8) out.push('earlyBird');
    if (ctx.hour >= 0 && ctx.hour < 2) out.push('nightOwl');
  }
  if (ctx.settings?.chesscom) out.push('linked');
  return out;
}

/** Board themes and the badge that unlocks them (absent = always available). */
export const BOARD_UNLOCK: Partial<Record<BoardTheme, string>> = Object.fromEntries(
  Object.entries(BADGES).filter(([, b]) => b.reward).map(([id, b]) => [b.reward!, id]),
);
