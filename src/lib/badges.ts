import { huntBest } from './coords';
/**
 * Badges and the rewards they unlock. Pure: no store import at runtime, so it can be tested alone.
 * A badge is owned once its id is in stats.badges; `earned` says whether the current stats deserve it
 * (badges earned in the moment, like a streak of 20, are given by the game screens instead).
 */
import type { BoardTheme, PlayMode, Settings, Stats } from './store';

export type BadgeGroup = 'flame' | 'streak' | 'volume' | 'rating' | 'review' | 'coords' | 'defense' | 'special';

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

/** @deprecated the daily goal is now the daily session; kept for older call sites. */
export const DAILY_GOAL = 10;

const goalDays = (s: Stats) => Object.keys(s.sessionDays ?? {}).length;
const rated = (s: Stats) => (s.glicko.rd <= 120 ? Math.round(s.glicko.rating) : 0);
const flameP = (n: number) => (s: Stats) => [Math.min(n, s.flameBest ?? 0), n] as [number, number];
const solvedP = (n: number) => (s: Stats) => [Math.min(n, s.totalSolved), n] as [number, number];
const ratingP = (n: number) => (s: Stats) => [Math.min(n, rated(s)), n] as [number, number];
const huntP = (n: number, pred?: (k: string) => boolean) => (s: Stats) => [Math.min(n, huntBest(s.coords?.best ?? {}, pred)), n] as [number, number];
const defP = (n: number, key: 'saves' | 'ghosts' | 'cleanBest') => (s: Stats) => [Math.min(n, s.defense?.[key] ?? 0), n] as [number, number];

export const BADGE_GROUPS: { id: BadgeGroup; name: string }[] = [
  { id: 'flame', name: 'Flamme quotidienne' },
  { id: 'streak', name: 'Streak de puzzles' },
  { id: 'rating', name: 'Rating tactique' },
  { id: 'volume', name: 'Puzzles résolus' },
  { id: 'review', name: 'Vieux démons' },
  { id: 'coords', name: 'Coordonnées' },
  { id: 'defense', name: 'Défense' },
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
  goal: { name: 'Objectif du jour', desc: 'Terminer une séance du jour', icon: '📅', group: 'volume', progress: (s) => [Math.min(1, goalDays(s)), 1] },
  goal7: { name: 'Assidu', desc: 'Terminer 7 séances du jour', icon: '🗓️', group: 'volume', progress: (s) => [Math.min(7, goalDays(s)), 7] },
  goal30: { name: 'Régulier', desc: 'Terminer 30 séances du jour', icon: '📈', group: 'volume', progress: (s) => [Math.min(30, goalDays(s)), 30] },
  // review
  reviewed: { name: 'Exorciste', desc: 'Terrasser un de tes vieux démons', icon: '😈', group: 'review' },
  mastered10: { name: 'Mémoire d’éléphant', desc: 'Chasser 10 vieux démons pour de bon', icon: '🐘', group: 'review', progress: (s) => [Math.min(10, Object.keys(s.mastered ?? {}).length), 10] },
  // coordinates (« Chasse aux cases », 60 s)
  cadet: { name: 'Cadet', desc: 'Chasse aux cases : 20 cases en 60 s', icon: '🛰️', group: 'coords', progress: huntP(20) },
  navigator: { name: 'Navigateur', desc: 'Chasse aux cases : 40 cases en 60 s', icon: '🗺️', group: 'coords', progress: huntP(40) },
  nightPilot: { name: 'Pilote de nuit', desc: '30 cases côté Noirs, sans coordonnées', icon: '🌙', group: 'coords', progress: huntP(30, (k) => k.startsWith('find|b|none')) },
  // defence
  shield10: { name: 'Bouclier de bronze', desc: 'Sauver 10 parties en défense', icon: '🛡️', group: 'defense', progress: defP(10, 'saves') },
  shield50: { name: 'Bouclier d’argent', desc: 'Sauver 50 parties en défense', icon: '🛡️', group: 'defense', progress: defP(50, 'saves') },
  shield200: { name: 'Bouclier d’or', desc: 'Sauver 200 parties en défense', icon: '🛡️', group: 'defense', progress: defP(200, 'saves') },
  ghost100: { name: 'Le Fantôme', desc: 'Éviter 100 catastrophes', icon: '👻', group: 'defense', progress: defP(100, 'ghosts') },
  coolHead: { name: 'Sang-froid', desc: '10 défenses justes d’affilée', icon: '🧊', group: 'defense', progress: defP(10, 'cleanBest') },
  // challenges
  explorer: { name: 'Explorateur', desc: 'Jouer 10 thèmes différents', icon: '🧭', group: 'special', progress: (s) => [Math.min(10, Object.keys(s.catProgress).length), 10] },
  explorer25: { name: 'Globe-trotteur', desc: 'Jouer 25 thèmes différents', icon: '🌍', group: 'special', progress: (s) => [Math.min(25, Object.keys(s.catProgress).length), 25] },
  clean20: { name: 'Sans indice', desc: '20 puzzles de thèmes réussis d’affilée au 1er essai', icon: '🎯', group: 'special' },
  earlyBird: { name: 'Lève-tôt', desc: 'Résoudre un puzzle entre 5 h et 8 h', icon: '🌅', group: 'special' },
  linked: { name: 'Double vie', desc: 'Relier ton compte Chess.com', icon: '🔗', group: 'special' },
};

export interface BadgeContext {
  /** The attempt that just ended, if any. */
  ok?: boolean;
  mode?: PlayMode;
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
  if (ctx.ok && ctx.mode === 'review') out.push('reviewed');
  if (ctx.ok && ctx.hour !== undefined) {
    if (ctx.hour >= 5 && ctx.hour < 8) out.push('earlyBird');
  }
  if (ctx.settings?.chesscom) out.push('linked');
  return out;
}

/** Board themes and the badge that unlocks them (absent = always available). */
export const BOARD_UNLOCK: Partial<Record<BoardTheme, string>> = Object.fromEntries(
  Object.entries(BADGES).filter(([, b]) => b.reward).map(([id, b]) => [b.reward!, id]),
);
