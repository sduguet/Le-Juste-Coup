/**
 * Spaced repetition for missed puzzles ("Revoir mes erreurs").
 * Fixed, growing intervals: J+1, J+3, J+7, J+16, J+35.
 * A success on a due card moves it one step further; a failure sends it back to J+1.
 * A success at the last step (J+35) means the position is mastered and leaves the list.
 */
export const INTERVALS = [1, 3, 7, 16, 35] as const;

export interface Card { step: number; due: string }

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

/** New schedule after a failure (first miss or failed review). */
export const onFail = (today: string): Card => ({ step: 0, due: addDays(today, INTERVALS[0]) });

/**
 * New schedule after a success in review. Returns null when the card is mastered.
 * A success before the due date (extra practice) leaves the schedule unchanged.
 */
export function onSuccess(c: Card | undefined, today: string): Card | null {
  const cur = c ?? { step: 0, due: today };
  if (cur.due > today) return cur;
  const step = cur.step + 1;
  if (step >= INTERVALS.length) return null;
  return { step, due: addDays(today, INTERVALS[step]) };
}
