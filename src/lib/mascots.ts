import { CATEGORIES, getCategory, MOTIF_PRIORITY } from './categories';

/**
 * Custom illustrations: map a theme id to an image in public/mascots/ to replace the drawn mascot.
 * Example: fork: '/mascots/fork.webp'
 */
export const MASCOT_IMAGES: Record<string, string> = {};

const tagToCat = new Map<string, string>();
for (const c of CATEGORIES) for (const t of c.tags) if (!tagToCat.has(t)) tagToCat.set(t, c.id);

/** Category (mascot) for a solved puzzle: the trained category, else the puzzle's main motif. */
const pick = (id: string) => ({ id, name: getCategory(id)!.name });

/**
 * Mascot for a solved puzzle: the trained category, else the puzzle's main Lichess motif,
 * else a motif we detect on the board (fork, promotion), else its endgame type, else "material won".
 */
export function mascotFor(themes: string[], category?: string, detected?: string | null): { id: string; name: string } {
  if (category && getCategory(category)) return pick(category);
  const isEndgame = (id: string) => getCategory(id)!.family === 'endgames';
  for (const t of MOTIF_PRIORITY) {
    const id = themes.includes(t) ? tagToCat.get(t) : undefined;
    if (id && !isEndgame(id)) return pick(id);
  }
  const found = detected ? tagToCat.get(detected) : undefined;
  if (found) return pick(found);
  for (const t of themes) {
    const id = tagToCat.get(t);
    if (id) return pick(id);
  }
  if (detected === 'material') return { id: 'material', name: 'Gain de matériel' };
  return { id: 'default', name: 'Coup gagnant' };
}
