/**
 * Defense pool (conclave « La seule défense qui tienne »): positions where one move holds and the natural
 * alternatives lose, with the opponent's threat and the refutation of the tempting moves, checked by Stockfish.
 *
 *   node --experimental-transform-types scripts/build-defense.ts <lichess_db_puzzle.csv[.zst]> [path/to/stockfish]
 *
 * Source: Lichess puzzles tagged `equality` (save a compromised game), or `defensiveMove` without
 * `crushing`/mate (the only move that doesn't lose), popularity ≥ 50.
 * Kept when, on the position to solve (player to move):
 *   - the puzzle's move is Stockfish's best, holds (≥ −0.5) and isn't already crushing (≤ +3);
 *   - the second best move loses (≤ −2.5): the defence is really unique.
 * Stored for each kept position:
 *   - the threat: the opponent's best move if the player passed (null move), when it is clear (wins ≥ 2 pawns
 *     over the real evaluation, or mates) and unique (the second threat is ≥ 1.5 pawns weaker);
 *   - up to 5 tempting moves (Stockfish's next choices, captures, checks) that lose, each with its refutation.
 * Every stored line is replayed with chess.js.
 *
 * Output: public/data/defense-v1.json (served from /data/, cached offline by the service worker)
 *   { t: [tags], p: [[id, fen, "uci ...", rating, [tag index ...], threat, [ref, ...]], ...] }
 *   threat: "" or "uci uci …|code", ref: "uci|uci uci …|code" (decoy, refutation from the opponent's reply on)
 *   code: "M3" mate in 3 opponent moves, "Q" wins the queen, "R" a rook, "B" a bishop or knight, "P" pawns,
 *         "L" a lost position without immediate material.
 */
import { spawn } from 'node:child_process';
import { createReadStream, mkdirSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { createZstdDecompress } from 'node:zlib';
import { Chess } from 'chess.js';
import { replayPuzzle, uciToObj } from '../src/lib/puzzle-engine.ts';
import { Uci, type EngineLine } from '../src/lib/uci.ts';
import { verdict } from '../src/lib/defense-line.ts';

const SRC = process.argv[2] ?? '../data/lichess_db_puzzle.csv.zst';
const SF = process.argv[3] ?? 'stockfish';
const OUT = 'public/data/defense-v1.json';
const WORKERS = Number(process.env.WORKERS ?? 4);
const NODES_MAIN = Number(process.env.NODES ?? 800_000);
const NODES_SIDE = Math.round(NODES_MAIN / 2);
const PER_BAND = Number(process.env.PER_BAND ?? 110);
const MARGIN = Number(process.env.MARGIN ?? 3.5);
const MIN_POP = 50, MIN_PLAYS = 100, MAX_RD = 90;
const HOLD = -50, MAX_BEST = 300, LOSE = -250, THREAT_GAIN = 200, THREAT_GAP = 150, MAX_REFS = 5;
const BAND_MIN = 400, BAND_MAX = 2800;
const band = (r: number) => Math.min(BAND_MAX, Math.max(BAND_MIN, Math.floor(r / 100) * 100));

interface Row { id: string; fen: string; moves: string[]; rating: number; themes: string[]; score: number }
interface Out extends Row { threat: string; refs: string[] }

/* ---------- 1. candidates ---------- */
const buckets = new Map<number, Row[]>();
let total = 0;
const input = SRC.endsWith('.zst') ? createReadStream(SRC).pipe(createZstdDecompress()) : createReadStream(SRC);
for await (const line of createInterface({ input, crlfDelay: Infinity })) {
  if (total++ === 0 && line.startsWith('PuzzleId')) continue;
  const f = line.split(',');
  const rating = +f[3], rd = +f[4], pop = +f[5], plays = +f[6];
  if (!(pop >= MIN_POP && plays >= MIN_PLAYS && rd <= MAX_RD)) continue;
  const themes = f[7].split(' ').filter(Boolean);
  const defensive = themes.includes('defensiveMove') && !themes.includes('crushing') && !themes.some((t) => t.startsWith('mate'));
  if (!themes.includes('equality') && !defensive) continue;
  const row: Row = { id: f[0], fen: f[1], moves: f[2].split(' '), rating, themes, score: pop + Math.min(plays, 20000) / 4000 };
  if (!replayPuzzle({ id: row.id, fen: row.fen, moves: row.moves, rating, themes })) continue;
  const b = band(rating);
  const list = buckets.get(b) ?? [];
  list.push(row);
  buckets.set(b, list);
}
// most popular first in each band, with a margin for the Stockfish filter (about 1 in 4 is kept)
const queue: Row[] = [];
for (const [, list] of [...buckets].sort((a, b) => a[0] - b[0])) {
  list.sort((a, b) => b.score - a.score);
  queue.push(...list.slice(0, Math.round(PER_BAND * MARGIN)));
}
console.log(`${total} puzzles lus, ${[...buckets.values()].reduce((n, l) => n + l.length, 0)} candidats, ${queue.length} analysés`);

/* ---------- 2. Stockfish ---------- */
function engine(): Uci {
  const p = spawn(SF, [], { stdio: ['pipe', 'pipe', 'inherit'] });
  const u = new Uci((c) => p.stdin.write(c + '\n'), () => p.kill());
  let buf = '';
  p.stdout.on('data', (d) => {
    buf += d;
    const i = buf.lastIndexOf('\n');
    if (i >= 0) { u.receive(buf.slice(0, i)); buf = buf.slice(i + 1); }
  });
  for (const o of ['Threads value 1', 'Hash value 64']) p.stdin.write(`setoption name ${o}\n`);
  return u;
}

/** Score in centipawns for the side to move (mates folded in by the UCI parser). */
const score = (l: EngineLine | undefined) => (l ? l.cp : -Infinity);

function nullMove(fen: string): string {
  const f = fen.split(' ');
  f[1] = f[1] === 'w' ? 'b' : 'w';
  f[3] = '-';
  return f.join(' ');
}

async function analyse(u: Uci, r: Row): Promise<Out | null> {
  const c = new Chess(r.fen);
  c.move(uciToObj(r.moves[0]));
  const fen = c.fen();
  const sol = r.moves[1];
  const lines = await u.analyze(fen, { nodes: NODES_MAIN, multipv: 5 });
  if (lines.length < 2 || lines[0].move !== sol) return null;
  const e0 = score(lines[0]);
  if (e0 < HOLD || e0 > MAX_BEST || score(lines[1]) > LOSE) return null;

  // the threat (not when in check: the check is the threat)
  let threat = '';
  if (!c.inCheck()) {
    const nf = nullMove(fen);
    let legal = true;
    try { new Chess(nf); } catch { legal = false; }
    if (legal) {
      const t = await u.analyze(nf, { nodes: NODES_SIDE, multipv: 2 });
      const s1 = score(t[0]), s2 = t[1] ? score(t[1]) : -Infinity;
      if (t[0] && s1 + e0 >= THREAT_GAIN && s1 - s2 >= THREAT_GAP) {
        const v = verdict(nf, t[0].pv, t[0].mate);
        if (v && v.code !== 'L') threat = `${v.line.join(' ')}|${v.code}`;
      }
    }
  }

  // tempting moves that lose: Stockfish's next choices, then captures and checks
  const refs: string[] = [];
  const seen = new Set([sol]);
  const add = (decoy: string, after: string, l: EngineLine | undefined) => {
    if (!l || score(l) < -LOSE) return; // must win for the opponent by 2.5 pawns or more
    const v = verdict(after, l.pv, l.mate);
    if (v) refs.push(`${decoy}|${v.line.join(' ')}|${v.code}`);
  };
  for (const l of lines.slice(1)) {
    if (refs.length >= MAX_REFS) break;
    seen.add(l.move);
    if (score(l) > LOSE || l.pv.length < 2) continue;
    const x = new Chess(fen);
    x.move(uciToObj(l.move));
    add(l.move, x.fen(), { ...l, move: l.pv[1], cp: -l.cp, mate: l.mate != null ? -l.mate : undefined, pv: l.pv.slice(1) });
  }
  const natural = c.moves({ verbose: true }).filter((m) => (m.captured || m.san.includes('+')) && !seen.has(m.from + m.to + (m.promotion ?? '')));
  for (const m of natural) {
    if (refs.length >= MAX_REFS) break;
    const uci = m.from + m.to + (m.promotion ?? '');
    const x = new Chess(fen);
    x.move(m);
    if (x.isGameOver()) continue;
    const [l] = await u.analyze(x.fen(), { nodes: NODES_SIDE, multipv: 1 });
    add(uci, x.fen(), l);
  }
  if (!threat && !refs.length) return null;
  return { ...r, threat, refs };
}

const results: Out[] = [];
let next = 0, done = 0;
const t0 = Date.now();
await Promise.all(Array.from({ length: WORKERS }, async () => {
  const u = engine();
  while (next < queue.length) {
    const r = queue[next++];
    try {
      const o = await analyse(u, r);
      if (o) results.push(o);
    } catch (e) { console.warn(r.id, e); }
    if (++done % 100 === 0) console.log(`${done}/${queue.length} analysés, ${results.length} gardés, ${Math.round((Date.now() - t0) / 1000)} s`);
  }
  u.quit();
}));

/* ---------- 3. output ---------- */
const perBand = new Map<number, Out[]>();
for (const o of results) {
  const b = band(o.rating);
  perBand.set(b, [...(perBand.get(b) ?? []), o]);
}
const kept: Out[] = [];
for (const list of perBand.values()) kept.push(...list.sort((a, b) => b.score - a.score).slice(0, PER_BAND));
kept.sort((a, b) => a.rating - b.rating);

const dict: string[] = [];
const at = (t: string) => { let i = dict.indexOf(t); if (i < 0) { i = dict.length; dict.push(t); } return i; };
const p = kept.map((o) => [o.id, o.fen, o.moves.join(' '), o.rating, o.themes.map(at), o.threat, o.refs]);
mkdirSync('public/data', { recursive: true });
writeFileSync(OUT, JSON.stringify({ t: dict, p }));
const count = (f: (o: Out) => boolean) => kept.filter(f).length;
console.log(`Gardés : ${kept.length} (menace : ${count((o) => !!o.threat)}, 2 leurres ou + : ${count((o) => o.refs.length >= 2)})`);
console.log('Par tranche :', Object.fromEntries([...perBand].sort((a, b) => a[0] - b[0]).map(([b, l]) => [b, Math.min(l.length, PER_BAND)])));
