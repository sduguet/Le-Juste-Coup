/**
 * Spaced repetition shared by "Mes vieux démons", the opening lines and the theoretical endgames.
 * A simplified SM-2 ladder (not full FSRS: far too few reviews per card to fit its parameters):
 *   rungs J+1, J+3, J+7, J+16, J+35, J+90.
 *   - success on a due card: one rung up (the last success masters the card);
 *   - slow success (or with the "routine" hint): same rung again;
 *   - failure: two rungs down, back tomorrow (not back to zero: what was known is not all lost).
 * A success before the due date (extra practice) leaves the schedule unchanged.
 */
export const INTERVALS = [1, 3, 7, 16, 35, 90] as const;

export interface Card {
  /** Rung of the ladder (index in INTERVALS) the card is waiting on. */
  step: number;
  /** Due day (YYYY-MM-DD, app day). */
  due: string;
  /** Number of failures since the card was created. */
  lapses?: number;
}

export type Grade = 'fail' | 'slow' | 'ok';

/** A "day" of the app starts and ends at 2 a.m. local time (late-night play still counts for the evening). */
export const DAY_START_HOUR = 2;

export const dayKeyOf = (d: Date) => {
  const t = new Date(d.getTime() - DAY_START_HOUR * 3600e3);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  const [ya, ma, da] = a.split('-').map(Number);
  const [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 864e5);
}

export const isDue = (c: Card | undefined, today: string) => !c || c.due <= today;

/** A brand-new card (first failure): back tomorrow. */
export const newCard = (today: string): Card => ({ step: 0, due: addDays(today, INTERVALS[0]), lapses: 1 });

/**
 * Next schedule after a review. Returns null when the card is mastered (success on the last rung).
 * `today` is the app day of the review.
 */
export function schedule(c: Card | undefined, grade: Grade, today: string): Card | null {
  if (!c) return grade === 'ok' ? null : newCard(today);
  const last = INTERVALS.length - 1;
  const cur = Math.min(Math.max(0, c.step), last);
  if (grade === 'fail') {
    const step = Math.max(0, cur - 2);
    return { step, due: addDays(today, INTERVALS[0]), lapses: (c.lapses ?? 0) + 1 };
  }
  if (c.due > today) return c; // early practice: the schedule doesn't move
  if (grade === 'slow') return { ...c, step: cur, due: addDays(today, INTERVALS[cur]) };
  const step = cur + 1;
  if (step > last) return null;
  return { ...c, step, due: addDays(today, INTERVALS[step]) };
}

/** @deprecated kept for older call sites: failure = new card back tomorrow. */
export const onFail = (today: string): Card => newCard(today);
/** @deprecated kept for older call sites. */
export const onSuccess = (c: Card | undefined, today: string): Card | null => schedule(c ?? { step: 0, due: today }, 'ok', today);

/** Most missed puzzles kept as "vieux démons". */
export const MAX_MISSED = 200;

/** A failure only becomes a demon when the puzzle was within reach (not far above the player's level). */
export const DEMON_MAX_GAP = 250;

/**
 * Keeps the review list under MAX_MISSED without silently dropping old, unmastered errors:
 * the cards closest to mastery go first, then the least urgent (furthest due date).
 * `keep` (the puzzle just missed) is never dropped. The order of the list is preserved.
 */
export function capMissed<T extends { id: string }>(list: T[], cards: Record<string, Card | undefined>, keep?: string, max = MAX_MISSED): T[] {
  if (list.length <= max) return list;
  const drop = new Set(
    list
      .filter((m) => m.id !== keep)
      .sort((a, b) => (cards[b.id]?.step ?? 0) - (cards[a.id]?.step ?? 0) || (cards[b.id]?.due ?? '').localeCompare(cards[a.id]?.due ?? ''))
      .slice(0, list.length - max)
      .map((m) => m.id),
  );
  return list.filter((m) => !drop.has(m.id));
}

/**
 * Twin puzzle (conclave idea 4): at the J+7 and J+16 reviews, the demon is replaced by an unseen puzzle
 * of the same motif, so the review checks the pattern rather than the memory of one picture.
 */
export const twinDue = (c: Card | undefined) => !!c && (c.step === 2 || c.step === 3);
