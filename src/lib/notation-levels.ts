/** « Lis le coup » levels (kept apart from notation.ts so the hub doesn't load chess.js). */
export type Level = 'pawns' | 'pieces' | 'captures' | 'special' | 'ambiguous';
export const LEVEL_NAMES: Record<Level, string> = {
  pawns: 'Pions',
  pieces: 'Pièces',
  captures: 'Prises et échecs',
  special: 'Roques et promotions',
  ambiguous: 'Ambiguës',
};
export const LEVELS = Object.keys(LEVEL_NAMES) as Level[];

/** The levels ticked by the player (at least one, in the canonical order, without duplicates or unknown ids). */
export function cleanLevels(levels: readonly string[] | undefined, fallback: Level = 'pawns'): Level[] {
  const set = new Set(levels ?? []);
  const out = LEVELS.filter((l) => set.has(l));
  return out.length ? out : [fallback];
}

/** "Pions", "Pions + Ambiguës", "Tous les coups". */
export function levelsLabel(levels: readonly Level[]): string {
  const ls = cleanLevels(levels);
  if (ls.length === LEVELS.length) return 'Tous les coups';
  return ls.map((l) => LEVEL_NAMES[l]).join(' + ');
}

/**
 * Record key of a run: one record per set of levels, notation language and coordinates shown or hidden.
 * A single level with coordinates keeps its old key ("pawns|fr"), so the records already set stay.
 */
export function readKey(levels: readonly Level[], lang: 'fr' | 'en', hideCoords = false): string {
  return `${cleanLevels(levels).join('+')}|${lang}${hideCoords ? '|nc' : ''}`;
}
