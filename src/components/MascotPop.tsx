import { useMemo } from 'preact/hooks';
import { Mascot } from './Mascot';
import { mascotFor } from '../lib/mascots';
import { detectMotif } from '../lib/motif';
import type { Puzzle } from '../lib/puzzle-engine';

const CHEERS = ['Bien joué !', 'Bravo !', 'Joli coup !', 'Bien vu !', 'Impeccable !', 'Superbe !'];

/** Pop-up shown on the board when a puzzle is solved: the theme's mascot and a speech bubble. */
export function MascotPop({ puzzle, category }: { puzzle: Puzzle; category?: string }) {
  const m = useMemo(() => mascotFor(puzzle.themes, category, detectMotif(puzzle)), [puzzle, category]);
  const seed = puzzle.id;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const cheer = CHEERS[Math.abs(h) % CHEERS.length];
  return (
    <div class="mascot-pop" role="status" aria-live="polite">
      <Mascot theme={m.id} class="mascot-pop-img" size={120} />
      <div class="mascot-bubble">
        <small>{cheer} C’était…</small>
        <b>{m.name}</b>
      </div>
    </div>
  );
}
