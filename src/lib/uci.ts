/**
 * Minimal UCI driver: one search at a time, MultiPV aware. Transport agnostic
 * (a Web Worker running Stockfish WASM in the app, the npm module in tests).
 */
export interface EngineLine {
  /** First move, UCI notation. */
  move: string;
  /** Centipawns from the side to move (mates folded in, see `MATE`). */
  cp: number;
  /** Moves to mate: > 0 the side to move mates, < 0 it gets mated. */
  mate?: number;
  pv: string[];
}
export interface SearchOpts { depth?: number; movetime?: number; nodes?: number; multipv?: number }
export interface Engine {
  analyze(fen: string, o: SearchOpts): Promise<EngineLine[]>;
  quit(): void;
}

export const MATE = 100000;
export const mateScore = (n: number) => (n > 0 ? MATE - n * 100 : -MATE - n * 100);

export function parseInfo(line: string): (EngineLine & { k: number; depth: number }) | null {
  if (!line.startsWith('info ') || !line.includes(' pv ') || line.includes(' lowerbound') || line.includes(' upperbound')) return null;
  const t = line.split(' ');
  const at = (key: string) => t.indexOf(key);
  const num = (key: string) => (at(key) >= 0 ? parseInt(t[at(key) + 1], 10) : NaN);
  const pv = t.slice(at('pv') + 1).filter(Boolean);
  if (!pv.length) return null;
  const k = num('multipv');
  const depth = num('depth');
  const s = at('score');
  if (s < 0) return null;
  const kind = t[s + 1];
  const v = parseInt(t[s + 2], 10);
  if (Number.isNaN(v)) return null;
  const mate = kind === 'mate' ? v : undefined;
  return { k: Number.isNaN(k) ? 1 : k, depth: Number.isNaN(depth) ? 0 : depth, move: pv[0], cp: mate != null ? mateScore(mate) : v, mate, pv };
}

export class Uci implements Engine {
  private queue: Promise<unknown> = Promise.resolve();
  private onLine: ((l: string) => void) | null = null;
  private ready: Promise<void>;
  private multipv = 1;

  constructor(private send: (cmd: string) => void, private stop: () => void = () => {}) {
    this.ready = new Promise((res) => {
      this.onLine = (l) => { if (l === 'uciok') { this.onLine = null; res(); } };
    });
    send('uci');
  }

  /** Feed every line the engine prints. */
  receive(line: string) {
    for (const l of line.split('\n')) if (l) this.onLine?.(l.trim());
  }

  private wait(pred: (l: string) => boolean, collect?: (l: string) => void) {
    return new Promise<string>((res) => {
      this.onLine = (l) => { collect?.(l); if (pred(l)) { this.onLine = null; res(l); } };
    });
  }

  analyze(fen: string, o: SearchOpts): Promise<EngineLine[]> {
    const run = async () => {
      await this.ready;
      const mpv = o.multipv ?? 1;
      if (mpv !== this.multipv) { this.send(`setoption name MultiPV value ${mpv}`); this.multipv = mpv; }
      const sync = this.wait((l) => l === 'readyok');
      this.send('isready');
      await sync;
      const lines = new Map<number, EngineLine>();
      const done = this.wait((l) => l.startsWith('bestmove'), (l) => {
        const i = parseInfo(l);
        if (i) lines.set(i.k, { move: i.move, cp: i.cp, mate: i.mate, pv: i.pv });
      });
      this.send(`position fen ${fen}`);
      this.send(`go${o.depth ? ` depth ${o.depth}` : ''}${o.nodes ? ` nodes ${o.nodes}` : ''}${o.movetime ? ` movetime ${o.movetime}` : ''}`);
      const best = await done;
      const out = [...lines.entries()].sort((a, b) => a[0] - b[0]).map((e) => e[1]);
      // a search that ended with no scored line (e.g. stopped instantly): fall back on bestmove
      if (!out.length) { const m = best.split(' ')[1]; if (m && m !== '(none)') out.push({ move: m, cp: 0, pv: [m] }); }
      return out;
    };
    const p = this.queue.then(run, run);
    this.queue = p.catch(() => {});
    return p;
  }

  quit() { try { this.send('quit'); } catch { /* */ } this.stop(); this.onLine = null; }
}
