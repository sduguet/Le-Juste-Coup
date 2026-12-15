/**
 * Defence puzzles (conclave « La seule défense qui tienne »): positions where one move holds and the others
 * lose, with the opponent's threat and the refutation of the tempting moves (scripts/build-defense.ts).
 */
import { Chess } from 'chess.js';
import { normalizeUci, uciToObj, type Puzzle } from './puzzle-engine';
import { pickFromPool } from './puzzles';
import { codeText, isMate, verdict } from './defense-line';
import { startEngine } from './engine';
import type { Engine } from './uci';
import { toFrench } from './notation';
import { awardBadges, recordAttempt, stats, updateStats, type PlayMode } from './store';
import { glickoUpdate, inflateRd } from './glicko';
import { markSeen } from './seen';

/** Served from /data/ (cached for offline use by the service worker, like openings and endgames). */
const FILE = '/data/defense-v1.json';

/** A line that wins for the opponent (UCI, opponent first) and what it wins. */
export interface DefLine { line: string[]; code: string }
export interface DefPuzzle extends Puzzle {
  /** What the opponent threatens in the position to solve (clear and unique threats only). */
  threat: DefLine | null;
  /** Refutation of the tempting moves that lose, by move (UCI). */
  refs: Record<string, DefLine>;
}

type Raw = [string, string, string, number, number[], string, string[]];

const parseLine = (s: string): DefLine => {
  const [line, code] = s.split('|');
  return { line: line.split(' '), code };
};

let fileP: Promise<DefPuzzle[]> | null = null;
export function loadDefense(): Promise<DefPuzzle[]> {
  fileP ??= fetch(FILE)
    .then((r) => {
      if (!r.ok) throw new Error('defense');
      return r.json() as Promise<{ t: string[]; p: Raw[] }>;
    })
    .then(({ t, p }) => p.map(([id, fen, moves, rating, th, threat, refs]) => ({
      id, fen, moves: moves.split(' '), rating, themes: th.map((i) => t[i]),
      threat: threat ? parseLine(threat) : null,
      refs: Object.fromEntries(refs.map((r) => {
        const i = r.indexOf('|');
        return [r.slice(0, i), parseLine(r.slice(i + 1))];
      })),
    })));
  fileP.catch(() => { fileP = null; });
  return fileP;
}

/**
 * A puzzle around `rating` (widening), fresh first, among those that pass `ok`. `exclude` holds the session's
 * puzzles: once all were played, it is emptied and the pool starts again.
 */
export async function pickDefense(rating: number, exclude: Set<string>, ok: (p: DefPuzzle) => boolean = () => true): Promise<DefPuzzle> {
  const pool = (await loadDefense()).filter(ok);
  const near = [150, 300, 600, 5000].map((w) => (x: Puzzle) => Math.abs(x.rating - rating) <= w);
  let p = pickFromPool(pool, near, exclude);
  if (!p && exclude.size) { exclude.clear(); p = pickFromPool(pool, near, exclude); }
  if (!p) throw new Error('empty');
  return p as DefPuzzle;
}

/** The position to solve: after the opponent's setup move. */
export function solveFen(p: Puzzle): string {
  const c = new Chess(p.fen);
  c.move(uciToObj(p.moves[0]));
  return c.fen();
}

/** SAN (in French) of each move of `line` from `fen`. */
export function sanLine(fen: string, line: string[]): string[] {
  const c = new Chess(fen);
  const out: string[] = [];
  for (const u of line) {
    try { out.push(toFrench(c.move(uciToObj(normalizeUci(c, u))).san)); } catch { break; }
  }
  return out;
}

/** Positions along a line: [fen before, after 1 move, …], with each move's squares. */
export function linePositions(fen: string, line: string[]): { fen: string; move: [string, string] | null }[] {
  const c = new Chess(fen);
  const out: { fen: string; move: [string, string] | null }[] = [{ fen, move: null }];
  for (const u of line) {
    try { const m = c.move(uciToObj(normalizeUci(c, u))); out.push({ fen: c.fen(), move: [m.from, m.to] }); } catch { break; }
  }
  return out;
}

/** « Dxh7, mat en 2 » */
export function lineText(fen: string, l: DefLine): string {
  const san = sanLine(fen, l.line);
  return `${san[0] ?? '?'}, ${codeText(l.code)}`;
}

/** The threat seen as a move of the opponent, from the position to solve (side to move switched). */
export function threatFen(fen: string): string {
  const f = fen.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  return f.join(' ');
}

/** Family of a threat, for « Menaces les plus ratées ». */
export function threatKind(fen: string, l: DefLine): string {
  if (isMate(l.code)) return 'les menaces de mat';
  const c = new Chess(threatFen(fen));
  try {
    const m = c.move(uciToObj(l.line[0]));
    if (m.san.includes('+')) return 'les échecs qui gagnent du matériel';
    if (m.captured) return 'les prises';
  } catch { /* */ }
  return 'les attaques de pièces';
}

/* ---------- live refutation (a losing move that is not in the file) ---------- */
let engineP: Promise<Engine> | null = null;
/** Refutation of `uci` played from `fen` by the browser's engine; null if it can't (offline, old browser) or the move holds. */
export async function refuteLive(fen: string, uci: string): Promise<DefLine | null> {
  const c = new Chess(fen);
  try { c.move(uciToObj(normalizeUci(c, uci))); } catch { return null; }
  if (c.isGameOver()) return null;
  try {
    engineP ??= startEngine();
    engineP.catch(() => { engineP = null; });
    const e = await engineP;
    const [l] = await e.analyze(c.fen(), { depth: 14, multipv: 1 });
    if (!l || l.cp < 150) return null;
    return verdict(c.fen(), l.pv, l.mate);
  } catch { return null; }
}

/* ---------- results ---------- */
export interface DefenseResult {
  p: DefPuzzle;
  ok: boolean;
  /** The threat step: seen, missed, or not asked (null). */
  threatSeen: boolean | null;
  /** Never played before: counts for the defence rating. */
  rated: boolean;
  mode?: PlayMode;
}

/** Records a « Défends-toi » / « Survie » attempt. Returns the new badges and the rating change. */
export function recordDefense({ p, ok, threatSeen, rated, mode = 'defense' }: DefenseResult): { badges: string[]; delta: number | null } {
  markSeen(p.id);
  const badges = recordAttempt({ puzzle: p, ok, mode, countPerf: false });
  let delta: number | null = null;
  updateStats((s) => {
    const d = { ...s.defense };
    d.played++;
    if (threatSeen !== null) { d.asked++; if (threatSeen) d.seen++; }
    if (ok) {
      d.saves++;
      if (p.threat) { d.ghosts++; if (isMate(p.threat.code)) d.matesAvoided++; }
      d.clean++;
      d.cleanBest = Math.max(d.cleanBest, d.clean);
    } else {
      d.clean = 0;
      // a demon from a defence: was it the threat or the parry?
      d.tags = Object.fromEntries([...Object.entries(d.tags).filter(([k]) => k !== p.id), [p.id, p.threat && threatSeen !== true ? 'threat' : 'parry']].slice(-300));
    }
    // the threat step comes back after a threat not seen
    if (p.threat && threatSeen !== null) d.needThreat = !threatSeen;
    else if (!ok && p.threat) d.needThreat = true;
    if (rated) {
      const days = d.ratedAt ? (Date.now() - d.ratedAt) / 864e5 : 0;
      const ng = glickoUpdate(inflateRd(d.glicko, days), p.rating, 80, ok ? 1 : 0);
      delta = Math.round(ng.rating) - Math.round(d.glicko.rating);
      d.glicko = ng;
      d.ratedAt = Date.now();
      d.ratingHistory = [...d.ratingHistory, { at: Date.now(), r: Math.round(ng.rating) }].slice(-200);
    }
    return { defense: d };
  });
  for (const id of awardBadges()) if (!badges.includes(id)) badges.push(id);
  return { badges, delta };
}

/** The threat step is required for the first puzzles and after a threat not seen; optional (with a bonus) after. */
export const threatRequired = () => stats.value.defense.played < 5 || stats.value.defense.needThreat;

/** Records threats asked outside a defence (« Quelle est la menace ? »). */
export function recordThreats(asked: number, seen: number) {
  updateStats((s) => ({ defense: { ...s.defense, asked: s.defense.asked + asked, seen: s.defense.seen + seen } }));
}

export const defenseRating = () => Math.round(stats.value.defense.glicko.rating);
