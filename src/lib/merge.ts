/**
 * Merges two copies of the player's progress (this device and the cloud), without losing
 * anything played on either side. Pure and idempotent: merge(a, merge(a, b)) == merge(a, b).
 */
import { longestFlame, type Stats } from './store';
import { capMissed, type Card } from './srs';

const byKey = <T>(items: T[], key: (x: T) => string) => {
  const m = new Map<string, T>();
  for (const x of items) if (!m.has(key(x))) m.set(key(x), x);
  return [...m.values()];
};

function pickPerKey<T>(a: Record<string, T>, b: Record<string, T>, better: (x: T, y: T) => boolean) {
  const out: Record<string, T> = { ...a };
  for (const [k, v] of Object.entries(b)) if (!(k in out) || better(v, out[k])) out[k] = v;
  return out;
}

const lastAt = (s: Stats) => s.ratingHistory[s.ratingHistory.length - 1]?.at ?? 0;
const betterCard = (x: Card, y: Card) => x.step > y.step || (x.step === y.step && x.due > y.due);

export function mergeStats(local: Stats, remote: Partial<Stats> | null | undefined): Stats {
  if (!remote) return local;
  const r = { ...local, ...remote } as Stats; // fills fields missing on an older remote copy
  const newer = lastAt(r) > lastAt(local) || (lastAt(r) === lastAt(local) && r.totalAttempts > local.totalAttempts) ? r : local;

  const mastered = { ...(r.mastered ?? {}), ...(local.mastered ?? {}) };
  const allCards = pickPerKey(local.cards ?? {}, r.cards ?? {}, betterCard);
  const missed = capMissed(byKey([...local.missed, ...r.missed], (m) => m.id).filter((m) => !mastered[m.id]), allCards);
  const ids = new Set(missed.map((m) => m.id));
  const cards = Object.fromEntries(Object.entries(allCards).filter(([id]) => ids.has(id)));

  const badges: Record<string, number> = { ...local.badges };
  for (const [k, t] of Object.entries(r.badges ?? {})) badges[k] = badges[k] ? Math.min(badges[k], t) : t;
  const days: Record<string, number> = { ...local.days };
  for (const [k, n] of Object.entries(r.days ?? {})) days[k] = Math.max(days[k] ?? 0, n);
  const solvedDays: Record<string, number> = { ...(local.solvedDays ?? {}) };
  for (const [k, n] of Object.entries(r.solvedDays ?? {})) solvedDays[k] = Math.max(solvedDays[k] ?? 0, n);

  return {
    ...local,
    glicko: newer.glicko,
    ratingHistory: byKey([...local.ratingHistory, ...r.ratingHistory], (x) => `${x.at}`).sort((a, b) => a.at - b.at).slice(-200),
    streakBest: Math.max(local.streakBest, r.streakBest ?? 0),
    runs: byKey([...local.runs, ...r.runs], (x) => `${x.at}`).sort((a, b) => a.at - b.at).slice(-50),
    themeStats: pickPerKey(local.themeStats, r.themeStats ?? {}, (x, y) => x.n > y.n),
    catProgress: pickPerKey(local.catProgress, r.catProgress ?? {}, (x, y) => x.attempts > y.attempts),
    history: byKey([...local.history, ...r.history], (h) => `${h.id}@${h.at}`).sort((a, b) => b.at - a.at).slice(0, 100),
    days,
    totalSolved: Math.max(local.totalSolved, r.totalSolved ?? 0),
    totalAttempts: Math.max(local.totalAttempts, r.totalAttempts ?? 0),
    badges,
    cleanRun: newer.cleanRun,
    missed,
    cards,
    mastered,
    solvedDays,
    // days played on each device can join into a longer flame than either side saw
    flameBest: Math.max(local.flameBest ?? 0, r.flameBest ?? 0, longestFlame(solvedDays)),
    // device-only fields stay local
    installDismissedAt: local.installDismissedAt,
    pushAskedAt: local.pushAskedAt,
  };
}

/** Stable fingerprint, to know whether a merge changed anything worth uploading. */
export const fingerprint = (s: unknown) => {
  const t = JSON.stringify(s);
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0;
  return `${t.length}:${h}`;
};
