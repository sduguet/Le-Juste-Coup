/** « Lis le coup » levels (kept apart from notation.ts so the hub doesn't load chess.js). */
export type Level = 'pawns' | 'pieces' | 'captures' | 'special' | 'ambiguous';
export const LEVEL_NAMES: Record<Level, string> = {
  pawns: 'Pions',
  pieces: 'Pièces',
  captures: 'Prises et échecs',
  special: 'Roques et promotions',
  ambiguous: 'Ambiguës',
};
