/**
 * Merges two copies of the player's progress (this device and the cloud), without losing
 * anything played on either side. Pure and idempotent: merge(a, merge(a, b)) == merge(a, b).
 */
import { defaultCoords, defaultDefense, longestFlame, REST_EVERY, REST_MAX, type CoordStats, type DefenseStats, type Stats } from './store';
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

const maxPerKey = (a: Record<string, number>, b: Record<string, number>) => pickPerKey(a, b, (x, y) => x > y);

function mergeCoords(a: CoordStats, b: CoordStats): CoordStats {
  // « sans chrono » records are times: the lower wins
  const best: Record<string, number> = { ...a.best };
  for (const [k, v] of Object.entries(b.best)) best[k] = !(k in best) ? v : k.endsWith('|nt') ? Math.min(best[k], v) : Math.max(best[k], v);
  // the daily challenge: only the latest day is kept
  const lastDaily = Object.keys(best).filter((k) => k.startsWith('daily|')).sort().at(-1);
  const latest = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('daily|') || k === lastDaily));
  return {
    best: latest(best),
    series: latest(maxPerKey(a.series, b.series)),
    sq: pickPerKey(a.sq, b.sq, (x, y) => x.n > y.n),
    runs: byKey([...a.runs, ...b.runs], (x) => `${x.at}${x.k}`).sort((x, y) => x.at - y.at).slice(-30),
  };
}

function mergeDefense(a: DefenseStats, b: DefenseStats): DefenseStats {
  // ties are broken the same way whichever side is local, so merging is symmetric
  const newer = b.ratedAt > a.ratedAt || (b.ratedAt === a.ratedAt && b.glicko.rating > a.glicko.rating) ? b : a;
  const most = b.played > a.played || (b.played === a.played && b.clean > a.clean) ? b : a;
  return {
    // the current run and the threat step belong to the device that played the most
    clean: most.clean,
    needThreat: most.needThreat,
    glicko: newer.glicko,
    ratedAt: newer.ratedAt,
    ratingHistory: byKey([...a.ratingHistory, ...b.ratingHistory], (x) => `${x.at}`).sort((x, y) => x.at - y.at).slice(-200),
    played: Math.max(a.played, b.played),
    saves: Math.max(a.saves, b.saves),
    ghosts: Math.max(a.ghosts, b.ghosts),
    matesAvoided: Math.max(a.matesAvoided, b.matesAvoided),
    cleanBest: Math.max(a.cleanBest, b.cleanBest),
    seen: Math.max(a.seen, b.seen),
    asked: Math.max(a.asked, b.asked),
    survivalBest: Math.max(a.survivalBest, b.survivalBest),
    tags: Object.fromEntries(Object.entries({ ...b.tags, ...a.tags }).slice(-300)),
  };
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

  const sessionDays: Record<string, number> = { ...(local.sessionDays ?? {}) };
  for (const [k, n] of Object.entries(r.sessionDays ?? {})) sessionDays[k] = Math.max(sessionDays[k] ?? 0, n);
  const restDays: Record<string, number> = { ...(local.restDays ?? {}), ...(r.restDays ?? {}) };
  const lp = local.rep ?? { chosen: [], cards: {}, learned: {}, newByDay: {} };
  const rp = r.rep ?? lp;
  const newByDay: Record<string, number> = { ...lp.newByDay };
  for (const [k, n] of Object.entries(rp.newByDay ?? {})) newByDay[k] = Math.max(newByDay[k] ?? 0, n);
  const le = local.endgames ?? { cards: {}, learned: {} };
  const re = r.endgames ?? le;

  return {
    ...local,
    glicko: newer.glicko,
    ratedAt: Math.max(local.ratedAt ?? 0, r.ratedAt ?? 0),
    themePerf: pickPerKey(local.themePerf ?? {}, r.themePerf ?? {}, (x, y) => x.n > y.n || (x.n === y.n && x.at > y.at)),
    sessionDays,
    restDays,
    restEarned: Math.max(local.restEarned ?? 0, r.restEarned ?? 0),
    restStock: mergeRestStock(local, r, restDays),
    rep: {
      chosen: newer.rep?.chosen ?? lp.chosen,
      cards: pickPerKey(lp.cards ?? {}, rp.cards ?? {}, betterCard),
      learned: { ...(rp.learned ?? {}), ...(lp.learned ?? {}) },
      newByDay,
      prefer: newer.rep?.prefer ?? lp.prefer ?? {},
    },
    endgames: { cards: pickPerKey(le.cards ?? {}, re.cards ?? {}, betterCard), learned: { ...(re.learned ?? {}), ...(le.learned ?? {}) } },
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
    coords: mergeCoords({ ...defaultCoords(), ...local.coords }, { ...defaultCoords(), ...r.coords }),
    notation: { best: maxPerKey(local.notation?.best ?? {}, r.notation?.best ?? {}), runs: Math.max(local.notation?.runs ?? 0, r.notation?.runs ?? 0) },
    defense: mergeDefense({ ...defaultDefense(), ...local.defense }, { ...defaultDefense(), ...r.defense }),
    // device-only fields stay local
    installDismissedAt: local.installDismissedAt,
    pushAskedAt: local.pushAskedAt,
    loginAskedAt: local.loginAskedAt ?? 0,
  };
}

/** Stable fingerprint, to know whether a merge changed anything worth uploading. */
export const fingerprint = (s: unknown) => {
  const t = JSON.stringify(s);
  let h = 0;
  for (let i = 0; i < t.length; i++) h = (Math.imul(h, 31) + t.charCodeAt(i)) | 0;
  return `${t.length}:${h}`;
};

/**
 * Rest days in stock after a merge: what was earned (best copy) minus the rest days spent on either device,
 * minus what a device lost by being already full (stock capped at 2). Never synced as a raw number, so a rest
 * day is neither lost nor counted twice.
 */
export function mergeRestStock(a: Partial<Stats>, b: Partial<Stats>, restDays: Record<string, number>): number {
  const credits = (s: Partial<Stats>) => Math.floor((s.restEarned ?? 0) / REST_EVERY);
  const lost = (s: Partial<Stats>) => Math.max(0, credits(s) - Object.keys(s.restDays ?? {}).length - (s.restStock ?? 0));
  const earned = Math.max(credits(a), credits(b));
  return Math.max(0, Math.min(REST_MAX, earned - Object.keys(restDays).length - Math.max(lost(a), lost(b))));
}
