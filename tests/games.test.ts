import { afterEach, describe, expect, it, vi } from 'vitest';
import { Chess } from 'chess.js';
import { MATE, mateScore, parseInfo, Uci, type Engine, type EngineLine } from '../src/lib/uci';
import { isCandidate, isUnique, material, scanGame } from '../src/lib/gamescan';
import { nextGames, toMeta } from '../src/lib/games';

describe('UCI', () => {
  it('reads centipawn and mate lines, from the side to move', () => {
    expect(parseInfo('info depth 12 seldepth 18 multipv 2 score cp -35 nodes 1 nps 1 time 1 pv e7e5 g1f3')).toMatchObject({ k: 2, depth: 12, move: 'e7e5', cp: -35, pv: ['e7e5', 'g1f3'] });
    expect(parseInfo('info depth 5 multipv 1 score mate 2 nodes 1 pv d1h5 g7g6 h5f7')).toMatchObject({ mate: 2, cp: MATE - 200 });
    expect(parseInfo('info depth 5 multipv 1 score mate -3 nodes 1 pv a2a3')!.cp).toBe(-(MATE - 300));
    expect(parseInfo('info depth 9 score cp 20 lowerbound pv e2e4')).toBeNull();
    expect(parseInfo('info string NNUE enabled')).toBeNull();
    expect(mateScore(1)).toBeGreaterThan(mateScore(3));
  });

  it('runs one search at a time and keeps the last line of each MultiPV slot', async () => {
    const sent: string[] = [];
    let u!: Uci;
    const reply = (c: string) => {
      sent.push(c);
      queueMicrotask(() => {
        if (c === 'uci') u.receive('id name SF\nuciok');
        if (c === 'isready') u.receive('readyok');
        if (c.startsWith('go')) {
          u.receive('info depth 1 multipv 1 score cp 10 pv e2e4\ninfo depth 1 multipv 2 score cp 5 pv d2d4');
          u.receive('info depth 2 multipv 1 score cp 30 pv g1f3 g8f6\ninfo depth 2 multipv 2 score cp 12 pv e2e4 e7e5');
          u.receive('bestmove g1f3 ponder g8f6');
        }
      });
    };
    u = new Uci(reply);
    const [a, b] = await Promise.all([
      u.analyze('startpos-fen-1', { depth: 2, multipv: 2 }),
      u.analyze('startpos-fen-2', { movetime: 100, multipv: 2 }),
    ]);
    expect(a.map((l) => [l.move, l.cp])).toEqual([['g1f3', 30], ['e2e4', 12]]);
    expect(b).toHaveLength(2);
    expect(sent.filter((c) => c.startsWith('setoption'))).toEqual(['setoption name MultiPV value 2']);
    expect(sent.indexOf('position fen startpos-fen-2')).toBeGreaterThan(sent.indexOf('go depth 2'));
  });
});

describe('what counts as a missed tactic', () => {
  it('a clear win thrown away', () => {
    expect(isCandidate(350, 20)).toBe(true); // +3.5 → equal
    expect(isCandidate(250, 120)).toBe(false); // still better, small drop
    expect(isCandidate(120, -300)).toBe(false); // a blunder, not a missed win
    expect(isCandidate(900, 450)).toBe(false); // still clearly winning
    expect(isCandidate(MATE - 200, 300)).toBe(true); // mate in 2 missed
    expect(isCandidate(MATE - 400, 1500)).toBe(false); // mate in 4 missed but still crushing
    expect(isCandidate(MATE - 100, MATE - 300)).toBe(false); // still mating
  });
  it('the best move must stand out', () => {
    const l = (cp: number): EngineLine => ({ move: 'a', cp, pv: ['a'] });
    expect(isUnique([l(450), l(80)])).toBe(true);
    expect(isUnique([l(450), l(300)])).toBe(false);
    expect(isUnique([l(MATE - 100), l(MATE - 100)])).toBe(true); // any mate in 1 is accepted
    expect(isUnique([l(MATE - 300), l(MATE - 500)])).toBe(false); // two ways to mate
    expect(isUnique([l(300)])).toBe(true); // only move
  });
  it('material from one side', () => {
    expect(material('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'w')).toBe(0);
    expect(material('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'w')).toBe(9);
    expect(material('rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', 'b')).toBe(-9);
  });
});

/** Tiny 2-ply engine (material + mate in 1): enough to drive the scanner on a known trap. */
function fakeEngine(): Engine {
  const V: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  return {
    async analyze(fen, o) {
      const c = new Chess(fen);
      const me = c.turn();
      const base = material(fen, me);
      const out = c.moves({ verbose: true }).map((m) => {
        c.move(m);
        let cp: number, mate: number | undefined, reply: string | undefined;
        if (c.isCheckmate()) { cp = MATE - 100; mate = 1; }
        else {
          let best = 0;
          for (const r of c.moves({ verbose: true })) {
            const g = r.captured ? V[r.captured] : 0;
            if (g > best || !reply) { if (g >= best) best = g; reply = r.lan; }
          }
          cp = (base + (m.captured ? V[m.captured] : 0) - best) * 100;
        }
        c.undo();
        return { move: m.lan, cp, mate, pv: reply ? [m.lan, reply] : [m.lan] };
      }).sort((a, b) => b.cp - a.cp);
      return out.slice(0, o.multipv ?? 1);
    },
    quit() {},
  };
}

describe('scanGame', () => {
  it('finds the mate in 1 missed in a Légal trap', async () => {
    // 7. Nd5# was there; white played 7. Kxd1
    const pgn = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Kxd1 dxe5 8. Bb3 Nf6 9. d3 Nc6 *';
    const seen: string[] = [];
    const found = await scanGame(fakeEngine(), { gid: 'g1', url: 'https://www.chess.com/game/live/1', pgn, color: 'w', opp: 'bob' }, { rating: 1234, onPuzzle: (p) => { seen.push(p.id); } });
    const p = found.find((x) => x.moves[1] === 'c3d5');
    expect(p).toBeDefined();
    expect(p!.moves).toEqual(['e8e7', 'c3d5']);
    expect(p!.themes).toContain('mateIn1');
    expect(p!.rating).toBe(1234);
    expect(p!.ctx).toMatchObject({ played: 'e1d1', playedSan: 'Kxd1', moveNo: 7, opp: 'bob', color: 'w' });
    expect(new Chess(p!.fen).turn()).toBe('b'); // fen is before the opponent's move
    expect(seen).toContain(p!.id);
  }, 30000);

  it('ignores the opponent’s mistakes', async () => {
    const pgn = '1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 4. Nc3 g6 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Kxd1 dxe5 8. Bb3 Nf6 9. d3 Nc6 *';
    const found = await scanGame(fakeEngine(), { gid: 'g1', url: '', pgn, color: 'b', opp: 'x' }, { rating: 1500 });
    expect(found.every((p) => p.ctx.color === 'b' && new Chess(p.fen).turn() === 'w')).toBe(true);
    expect(found.some((p) => p.moves[1] === 'c3d5')).toBe(false);
  }, 30000);
});

describe('Chess.com games', () => {
  afterEach(() => vi.unstubAllGlobals());
  const game = (i: number, extra: Record<string, unknown> = {}) => ({
    url: `https://www.chess.com/game/live/${i}`, uuid: `u${i}`, end_time: 1_700_000_000 + i, rules: 'chess', time_class: 'blitz',
    pgn: '[Event "Live"]\n\n1. e4 e5 *',
    white: { username: i % 2 ? 'Simon' : 'opp', rating: 1200, result: i % 3 ? 'win' : 'resigned' },
    black: { username: i % 2 ? 'opp' : 'simon', rating: 1250, result: i % 3 ? 'resigned' : 'win' },
    ...extra,
  });

  it('keeps standard games of the player, with the right side and result', () => {
    expect(toMeta(game(1), 'simon')!.meta).toMatchObject({ id: 'u1', color: 'w', opp: 'opp', oppRating: 1250, myRating: 1200, result: 'win' });
    expect(toMeta(game(2), 'SIMON')!.meta).toMatchObject({ color: 'b', opp: 'opp', result: 'loss' });
    expect(toMeta(game(3), 'simon')!.meta.result).toBe('loss');
    expect(toMeta(game(4, { rules: 'chess960' }), 'simon')).toBeNull();
    expect(toMeta(game(5, { initial_setup: '8/8/8/8/8/8/8/K1k5 w - - 0 1' }), 'simon')).toBeNull();
    expect(toMeta(game(6), 'someone')).toBeNull();
  });

  it('takes the 10 newest games not analysed yet, across months', async () => {
    const months: Record<string, unknown[]> = {
      '2026/12': [game(30), game(29), game(28, { rules: 'bughouse' }), game(27)],
      '2026/11': Array.from({ length: 12 }, (_, i) => game(26 - i)),
    };
    const fetchMock = vi.fn(async (url: string) => {
      const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json' } });
      if (url.includes('archives=1')) return json({ archives: ['https://api.chess.com/pub/player/simon/games/2026/11', 'https://api.chess.com/pub/player/simon/games/2026/12'] });
      const m = /month=(\d{4})%2F(\d{2})|month=(\d{4}\/\d{2})/.exec(url);
      const key = m ? (m[3] ?? `${m[1]}/${m[2]}`) : '';
      return json({ games: months[key] ?? [] });
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = await nextGames('simon', new Set());
    expect(first.map((q) => q.meta.id)).toEqual(['u30', 'u29', 'u27', 'u26', 'u25', 'u24', 'u23', 'u22', 'u21', 'u20']);
    const second = await nextGames('simon', new Set(first.map((q) => q.meta.id)));
    expect(second.map((q) => q.meta.id)).toEqual(['u19', 'u18', 'u17', 'u16', 'u15']);
  });
});
