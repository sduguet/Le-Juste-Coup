/**
 * Theoretical endgames (conclave idea 22): checks the handwritten lines with Stockfish and writes
 * public/data/endgames.json.
 *
 *   npm i --no-save stockfish@17 && node scripts/endgames-build.ts [path/to/stockfish.js]
 *
 * For each position: my moves are the reference moves written in endgames-src.ts (the method to learn);
 * the defender's replies are Stockfish's best defence. Every reference move is checked: it must keep
 * the result (win stays a win, draw stays a draw). Other moves that keep the result are stored as
 * "also good" (accepted, then the reference is shown).
 */
import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { Chess } from 'chess.js';
import { ENDGAMES } from './endgames-src.ts';

const require = createRequire(import.meta.url);
const sfPath = process.argv[2] ?? require.resolve('stockfish/src/stockfish-17.1-lite-single-03e3232.js');
const DEPTH = Number(process.env.DEPTH ?? 18);

class Engine {
  p = spawn(process.execPath, [sfPath], { stdio: ['pipe', 'pipe', 'inherit'] });
  buf = '';
  waiters: ((l: string) => boolean)[] = [];
  constructor() {
    this.p.stdout.on('data', (d) => {
      this.buf += d;
      let i;
      while ((i = this.buf.indexOf('\n')) >= 0) {
        const line = this.buf.slice(0, i).trim();
        this.buf = this.buf.slice(i + 1);
        this.waiters = this.waiters.filter((w) => !w(line));
      }
    });
  }
  send(c: string) { this.p.stdin.write(c + '\n'); }
  until(pred: (l: string) => boolean, onLine?: (l: string) => void) {
    return new Promise<void>((res) => this.waiters.push((l) => { onLine?.(l); if (pred(l)) { res(); return true; } return false; }));
  }
  async init() { this.send('uci'); await this.until((l) => l === 'uciok'); this.send('setoption name Hash value 64'); this.send('isready'); await this.until((l) => l === 'readyok'); }
  /** Score (cp from the side to move, mates as ±100000) of the best `multi` moves. */
  async analyse(fen: string, multi = 6): Promise<{ uci: string; score: number }[]> {
    this.send(`setoption name MultiPV value ${multi}`);
    this.send('ucinewgame');
    this.send(`position fen ${fen}`);
    const out = new Map<number, { uci: string; score: number }>();
    this.send(`go depth ${DEPTH}`);
    await this.until((l) => l.startsWith('bestmove'), (l) => {
      const m = l.match(/ depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/);
      if (!m || +m[1] < DEPTH - 1) return;
      const v = m[3] === 'mate' ? (+m[4] > 0 ? 100000 - +m[4] : -100000 - +m[4]) : +m[4];
      out.set(+m[2], { uci: m[5], score: v });
    });
    return [...out.values()].sort((a, b) => b.score - a.score);
  }
  quit() { this.send('quit'); }
}

const WIN = 250, DRAW = 90;
const keeps = (goal: 'win' | 'draw', score: number) => (goal === 'win' ? score >= WIN : score > -DRAW);

const eng = new Engine();
await eng.init();
const out = [];
let problems = 0;
for (const e of ENDGAMES) {
  const chess = new Chess(e.fen);
  const me = e.side ?? chess.turn();
  const moves: string[] = [];
  const alts: Record<number, string[]> = {};
  let ri = 0;
  for (let ply = 0; ply < 40; ply++) {
    if (chess.isGameOver()) break;
    const mine = chess.turn() === me;
    if (mine && ri >= e.mine.length) break;
    const fen = chess.fen();
    const res = await eng.analyse(fen, mine ? 6 : 1);
    if (!res.length) break;
    let san: string;
    if (mine) {
      let ref = e.mine[ri++];
      if (ref === '*') { const b = res[0].uci; ref = chess.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] as any }).san; chess.undo(); }
      let mv;
      try { mv = chess.move(ref); chess.undo(); } catch { problems++; console.error(`✗ ${e.id} ply ${ply}: ${ref} illegal`); break; }
      const uci = mv.from + mv.to + (mv.promotion ?? '');
      const r = res.find((x) => x.uci === uci);
      // the reference may be outside the top lines: analyse it on its own
      let score = r?.score;
      if (score === undefined) {
        chess.move(ref);
        const after = await eng.analyse(chess.fen(), 1);
        chess.undo();
        score = after.length ? -after[0].score : chess.isCheckmate() ? 100000 : 0;
      }
      if (!keeps(e.goal, score)) { problems++; console.error(`✗ ${e.id} ply ${ply}: ${ref} gives ${score} (best ${res[0].uci} ${res[0].score})`); }
      // also good: keeps the result and is about as fast (for a win: mate not much slower)
      const best = res[0].score;
      const close = (x: number) => e.goal === 'draw' || (best >= 90000 ? x >= best - 3 : x >= Math.min(best - 200, 900));
      alts[ply] = res.filter((x) => x.uci !== uci && keeps(e.goal, x.score) && close(x.score)).map((x) => x.uci);
      san = ref;
    } else {
      const forced = e.theirs?.[moves.length];
      if (forced) san = forced;
      else { const b = res[0].uci; san = chess.move({ from: b.slice(0, 2), to: b.slice(2, 4), promotion: b[4] as any }).san; chess.undo(); }
    }
    chess.move(san);
    moves.push(chess.history().at(-1)!);
  }
  const final = await eng.analyse(chess.fen(), 1);
  console.error(`${e.id}: ${moves.join(' ')}  (end ${chess.isGameOver() ? 'game over' : final[0]?.score})`);
  out.push({ id: e.id, name: e.name, group: e.group, goal: e.goal, fen: e.fen, color: me, moves, alts, ideas: e.ideas });
}
eng.quit();
writeFileSync(new URL('../public/data/endgames.json', import.meta.url), JSON.stringify({ version: 1, positions: out }));
console.error(problems ? `${problems} problem(s)` : `OK: ${out.length} positions`);
process.exit(problems ? 1 : 0);
