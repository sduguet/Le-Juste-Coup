import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Move } from 'chess.js';
import { PuzzleEngine, type Puzzle, uciToObj } from '../lib/puzzle-engine';
import { play, vibrate } from '../lib/sound';
import { settings } from '../lib/store';
import type { Arrow, Mark } from '../components/Board';
import { checkSquare } from '../components/Board';
import { applyOwnMoves } from '../lib/blind';

export type Phase = 'idle' | 'opponent' | 'player' | 'wrong' | 'solution' | 'replay' | 'solved' | 'failed' | 'redo' | 'redone';

export interface PuzzleCallbacks {
  onSolved?: () => void;
  onWrong?: (uci: string) => void;
  onSolutionDone?: () => void;
  /** The player replayed the whole solution after a failure (conclave idea 5). */
  onRedone?: () => void;
}

export interface StartOptions {
  /**
   * Blind calculation (conclave idea 19): the opponent's replies are announced, not played on the board.
   * The player keeps the line in their head; the board only shows their own moves.
   */
  blind?: boolean;
}

const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function moveSound(m: Move | null) {
  if (!m) return;
  if (m.san.includes('+') || m.san.includes('#')) play('check');
  else if (m.captured) play('capture');
  else play('move');
}

/** Drives one puzzle on the board: opponent replies, verdicts, feedback, solution playback. */
export function usePuzzle(cb: PuzzleCallbacks) {
  const engine = useRef<PuzzleEngine | null>(null);
  const cbRef = useRef(cb);
  cbRef.current = cb;
  const timers = useRef<number[]>([]);
  const token = useRef(0);
  const wrongOnBoard = useRef(false);
  // timing (conclave idea 2): from the first moment the player can move
  const t0 = useRef(0);
  const tFirst = useRef(0);
  const tEnd = useRef(0);
  // blind calculation
  const blind = useRef<{ on: boolean; base: string; own: string[] }>({ on: false, base: '', own: [] });
  const [announced, setAnnounced] = useState<string[]>([]);

  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [fen, setFen] = useState('8/8/8/8/8/8/8/8 w - - 0 1');
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [phase, setPhaseState] = useState<Phase>('idle');
  const phaseRef = useRef<Phase>('idle');
  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseState(p); };
  const [badge, setBadge] = useState<{ sq: string; kind: 'good' | 'bad' | 'win' } | null>(null);
  const [hintSq, setHintSq] = useState<string | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [shake, setShake] = useState(0);
  const [progress, setProgress] = useState({ done: 0, total: 1 });

  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  const later = (ms: number, fn: () => void) => {
    const t = token.current;
    timers.current.push(window.setTimeout(() => { if (t === token.current) fn(); }, ms));
  };
  useEffect(() => () => { clear(); token.current++; }, []);

  const blindOn = () => blind.current.on;
  const showReal = () => {
    const e = engine.current!;
    const last = e.chess.history({ verbose: true }).at(-1) ?? null;
    setFen(e.fen);
    setLastMove(last ? [last.from, last.to] : null);
  };

  const sync = (m: Move | null) => {
    const e = engine.current!;
    if (blindOn()) {
      setFen(applyOwnMoves(blind.current.base, blind.current.own));
      const own = blind.current.own.at(-1);
      setLastMove(own ? [own.slice(0, 2), own.slice(2, 4)] : null);
    } else {
      setFen(e.fen);
      setLastMove(m ? [m.from, m.to] : null);
    }
    setProgress(e.progress);
  };

  /** Leaves blind mode and shows the real position (end of the puzzle, solution, replay). */
  const endBlind = () => {
    if (!blind.current.on) return;
    blind.current.on = false;
    showReal();
  };

  const toPlayer = (target: Phase) => {
    setPhase(target);
    if (target === 'player' && !t0.current) t0.current = performance.now();
  };

  const start = (p: Puzzle, opts: StartOptions = {}) => {
    clear();
    token.current++;
    wrongOnBoard.current = false;
    t0.current = 0; tFirst.current = 0; tEnd.current = 0;
    const e = new PuzzleEngine(p);
    engine.current = e;
    blind.current = { on: false, base: '', own: [] };
    setAnnounced([]);
    (window as any).__ljcPuzzle = p; // handy for e2e tests and debugging (solutions are client-side anyway)
    setPuzzle(p);
    setFen(p.fen);
    setLastMove(null);
    setBadge(null);
    setHintSq(null);
    setArrows([]);
    setProgress(e.progress);
    setPhase('opponent');
    later(reduced() ? 250 : 650, () => {
      const m = e.playOpponent();
      moveSound(m);
      sync(m);
      // blind mode starts once the position to solve is on the board (puzzles of 3 player moves or more)
      if (opts.blind && e.puzzle.moves.length >= 6) blind.current = { on: true, base: e.fen, own: [] };
      toPlayer('player');
    });
  };

  const opponentReply = (back: Phase) => {
    later(blindOn() ? 520 : 380, () => {
      const e = engine.current!;
      const m = e.playOpponent();
      if (blindOn()) {
        // announced, not played on the board
        if (m) setAnnounced((a) => [...a, m.san]);
        play('move');
      } else moveSound(m);
      sync(m);
      setPhase(back);
    });
  };

  const markEnd = () => { if (!tEnd.current) tEnd.current = performance.now(); };

  const userMove = (uci: string) => {
    const e = engine.current;
    const ph = phaseRef.current;
    if (!e || (ph !== 'player' && ph !== 'redo')) return;
    const redo = ph === 'redo';
    if (!redo && !tFirst.current) tFirst.current = performance.now();
    const verdict = e.evaluate(uci);
    if (verdict === 'illegal') {
      // in blind mode the player may forget where a piece stands: an impossible move is a miss
      if (blindOn() && !redo) {
        wrongOnBoard.current = false;
        setShake((s) => s + 1);
        setPhase('wrong');
        play('wrong');
        if (settings.value.haptics) vibrate([40, 40, 80]);
        cbRef.current.onWrong?.(uci);
      }
      return;
    }
    const { move } = e.play(uci);
    if (!move) return;
    setHintSq(null);
    setArrows([]);
    if (blindOn()) blind.current.own = [...blind.current.own, uci];
    sync(move);
    if (verdict === 'wrong') {
      wrongOnBoard.current = true;
      setBadge({ sq: move.to, kind: 'bad' });
      setShake((s) => s + 1);
      play('wrong');
      if (settings.value.haptics) vibrate([40, 40, 80]);
      if (redo) {
        // show the right move, then let them play it
        later(650, () => {
          takeBackWrong();
          const ex = engine.current?.expected;
          if (ex) { const o = uciToObj(ex); setArrows([{ from: o.from, to: o.to, color: 'green' }]); }
          setPhase('redo');
        });
        setPhase('wrong');
        return;
      }
      setPhase('wrong');
      cbRef.current.onWrong?.(uci);
      return;
    }
    moveSound(move);
    if (verdict === 'solved') {
      setBadge({ sq: move.to, kind: 'win' });
      setProgress({ done: e.progress.total, total: e.progress.total });
      if (redo) {
        setPhase('redone');
        later(120, () => play('correct'));
        cbRef.current.onRedone?.();
        return;
      }
      markEnd();
      endBlind();
      setBadge({ sq: move.to, kind: 'win' });
      setPhase('solved');
      later(120, () => play('solved'));
      if (settings.value.haptics) vibrate(30);
      cbRef.current.onSolved?.();
      return;
    }
    setBadge({ sq: move.to, kind: 'good' });
    later(90, () => play('correct'));
    setPhase('opponent');
    opponentReply(redo ? 'redo' : 'player');
  };

  const takeBackWrong = () => {
    const e = engine.current;
    if (!e || !wrongOnBoard.current) return;
    wrongOnBoard.current = false;
    e.undo();
    if (blindOn()) {
      blind.current.own = blind.current.own.slice(0, -1);
      sync(null);
    } else {
      const prev = e.chess.history({ verbose: true }).at(-1) ?? null;
      setFen(e.fen);
      setLastMove(prev ? [prev.from, prev.to] : null);
    }
    setBadge(null);
  };

  /** Undo the wrong move so the player can try again. */
  const retry = (delay = 650) => {
    later(delay, () => {
      takeBackWrong();
      setPhase('player');
    });
  };

  /** Steps through the rest of the solution with arrows, then calls done. */
  const runSolution = (e: PuzzleEngine, done: () => void) => {
    const step = () => {
      if (e.solved || !e.expected) { done(); return; }
      const uci = e.expected;
      const isPlayer = e.ply % 2 === 1;
      if (isPlayer) {
        const o = uciToObj(uci);
        setArrows([{ from: o.from, to: o.to, color: 'green' }]);
        later(reduced() ? 200 : 650, () => {
          const m = e.playExpected();
          moveSound(m);
          sync(m);
          setBadge(m ? { sq: m.to, kind: 'good' } : null);
          setArrows([]);
          later(560, step);
        });
      } else {
        const m = e.playOpponent();
        moveSound(m);
        sync(m);
        setBadge(null);
        later(620, step);
      }
    };
    step();
  };

  /** Plays the remaining solution with arrows. Undoes a wrong move first if needed. */
  const showSolution = (delay = 700) => {
    const e = engine.current;
    if (!e) return;
    setHintSq(null);
    markEnd();
    later(delay, () => {
      setPhase('solution');
      const had = wrongOnBoard.current;
      takeBackWrong();
      endBlind();
      later(had ? 420 : 0, () => runSolution(e, () => {
        setPhase('failed');
        cbRef.current.onSolutionDone?.();
      }));
    });
  };

  /** Fresh engine at the start position, opponent's setup move played, then `then`. */
  const restart = (intro: Phase, then: (e: PuzzleEngine) => void) => {
    const p = puzzle;
    if (!p) return;
    clear();
    token.current++;
    wrongOnBoard.current = false;
    blind.current = { on: false, base: '', own: [] };
    const e = new PuzzleEngine(p);
    engine.current = e;
    setFen(p.fen);
    setLastMove(null);
    setBadge(null);
    setHintSq(null);
    setArrows([]);
    setProgress(e.progress);
    setPhase(intro);
    later(reduced() ? 300 : 900, () => {
      const m = e.playOpponent();
      moveSound(m);
      sync(m);
      then(e);
    });
  };

  /** Back to the starting position, then replays the opponent's move and the whole solution. Repeatable. */
  const replay = () => {
    const ph = phaseRef.current;
    if (ph !== 'failed' && ph !== 'replay' && ph !== 'redone') return;
    restart('replay', (e) => later(700, () => runSolution(e, () => setPhase(ph === 'redone' ? 'redone' : 'failed'))));
  };

  /** After the solution was shown, the player replays it move by move (conclave idea 5). */
  const startRedo = () => {
    if (phaseRef.current !== 'failed') return;
    restart('opponent', () => setPhase('redo'));
  };

  const hint = () => {
    const e = engine.current;
    if (!e?.expected || phaseRef.current !== 'player') return;
    setHintSq(e.expected.slice(0, 2));
  };

  /** Time to the first move and total time (ms) of the attempt. */
  const timing = () => {
    const start = t0.current || performance.now();
    const end = tEnd.current || performance.now();
    return { first: Math.round((tFirst.current || end) - start), total: Math.round(end - start) };
  };

  const e = engine.current;
  const marks = useMemo(() => {
    const m: Record<string, Mark> = {};
    const chk = blind.current.on ? null : checkSquare(fen);
    if (chk) m[chk] = 'check';
    if (hintSq) m[hintSq] = 'hint';
    if (badge?.kind === 'bad') m[badge.sq] = 'bad';
    else if (badge) m[badge.sq] = 'good';
    return m;
  }, [fen, hintSq, badge]);
  // With auto-queen on, still offer the piece choice when the expected move is an under-promotion.
  const expected = phase === 'player' || phase === 'redo' ? e?.expected : undefined;
  const underPromo = !!expected && /[nrb]$/.test(expected);

  return {
    puzzle, fen, lastMove, phase, badge, arrows, shake, marks, progress,
    playerColor: e?.playerColor ?? 'w',
    underPromo,
    blind: blind.current.on,
    announced,
    /** Position where the player first moves (FEN), for the analysis link. */
    solveFen: () => {
      const p = puzzle;
      if (!p) return null;
      const x = new PuzzleEngine(p);
      x.playOpponent();
      return x.fen;
    },
    start, userMove, retry, showSolution, replay, startRedo, hint, setPhase, later, timing,
    stop: () => { clear(); token.current++; blind.current = { on: false, base: '', own: [] }; setPhase('idle'); },
  };
}
