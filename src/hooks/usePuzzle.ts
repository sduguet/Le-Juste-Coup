import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Move } from 'chess.js';
import { PuzzleEngine, type Puzzle, uciToObj } from '../lib/puzzle-engine';
import { play, vibrate } from '../lib/sound';
import { settings } from '../lib/store';
import type { Arrow, Mark } from '../components/Board';
import { checkSquare } from '../components/Board';

export type Phase = 'idle' | 'opponent' | 'player' | 'wrong' | 'solution' | 'replay' | 'solved' | 'failed';

export interface PuzzleCallbacks {
  onSolved?: () => void;
  onWrong?: (uci: string) => void;
  onSolutionDone?: () => void;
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

  const [puzzle, setPuzzle] = useState<Puzzle | null>(null);
  const [fen, setFen] = useState('8/8/8/8/8/8/8/8 w - - 0 1');
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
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

  const sync = (m: Move | null) => {
    const e = engine.current!;
    setFen(e.fen);
    setLastMove(m ? [m.from, m.to] : null);
    setProgress(e.progress);
  };

  const start = (p: Puzzle) => {
    clear();
    token.current++;
    wrongOnBoard.current = false;
    const e = new PuzzleEngine(p);
    engine.current = e;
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
      setPhase('player');
    });
  };

  const opponentReply = () => {
    later(380, () => {
      const e = engine.current!;
      const m = e.playOpponent();
      moveSound(m);
      sync(m);
      setPhase('player');
    });
  };

  const userMove = (uci: string) => {
    const e = engine.current;
    if (!e || phase !== 'player') return;
    const verdict = e.evaluate(uci);
    if (verdict === 'illegal') return;
    const { move } = e.play(uci);
    if (!move) return;
    setHintSq(null);
    setArrows([]);
    sync(move);
    if (verdict === 'wrong') {
      wrongOnBoard.current = true;
      setBadge({ sq: move.to, kind: 'bad' });
      setShake((s) => s + 1);
      setPhase('wrong');
      play('wrong');
      if (settings.value.haptics) vibrate([40, 40, 80]);
      cbRef.current.onWrong?.(uci);
      return;
    }
    moveSound(move);
    if (verdict === 'solved') {
      setBadge({ sq: move.to, kind: 'win' });
      setPhase('solved');
      setProgress({ done: e.progress.total, total: e.progress.total });
      later(120, () => play('solved'));
      if (settings.value.haptics) vibrate(30);
      cbRef.current.onSolved?.();
      return;
    }
    setBadge({ sq: move.to, kind: 'good' });
    later(90, () => play('correct'));
    setPhase('opponent');
    opponentReply();
  };

  const takeBackWrong = () => {
    const e = engine.current;
    if (!e || !wrongOnBoard.current) return;
    wrongOnBoard.current = false;
    e.undo();
    const prev = e.chess.history({ verbose: true }).at(-1) ?? null;
    setFen(e.fen);
    setLastMove(prev ? [prev.from, prev.to] : null);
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
    later(delay, () => {
      setPhase('solution');
      const had = wrongOnBoard.current;
      takeBackWrong();
      later(had ? 420 : 0, () => runSolution(e, () => {
        setPhase('failed');
        cbRef.current.onSolutionDone?.();
      }));
    });
  };

  /** Back to the starting position, then replays the opponent's move and the whole solution. Repeatable. */
  const replay = () => {
    const p = puzzle;
    if (!p || (phase !== 'failed' && phase !== 'replay')) return;
    clear();
    token.current++;
    wrongOnBoard.current = false;
    const e = new PuzzleEngine(p);
    engine.current = e;
    setFen(p.fen);
    setLastMove(null);
    setBadge(null);
    setHintSq(null);
    setArrows([]);
    setProgress(e.progress);
    setPhase('replay');
    later(reduced() ? 300 : 900, () => {
      const m = e.playOpponent();
      moveSound(m);
      sync(m);
      later(700, () => runSolution(e, () => setPhase('failed')));
    });
  };

  const hint = () => {
    const e = engine.current;
    if (!e?.expected || phase !== 'player') return;
    setHintSq(e.expected.slice(0, 2));
  };

  const e = engine.current;
  const marks = useMemo(() => {
    const m: Record<string, Mark> = {};
    const chk = checkSquare(fen);
    if (chk) m[chk] = 'check';
    if (hintSq) m[hintSq] = 'hint';
    if (badge?.kind === 'bad') m[badge.sq] = 'bad';
    else if (badge) m[badge.sq] = 'good';
    return m;
  }, [fen, hintSq, badge]);
  // With auto-queen on, still offer the piece choice when the expected move is an under-promotion.
  const expected = phase === 'player' ? e?.expected : undefined;
  const underPromo = !!expected && /[nrb]$/.test(expected);

  return {
    puzzle, fen, lastMove, phase, badge, arrows, shake, marks, progress,
    playerColor: e?.playerColor ?? 'w',
    underPromo,
    start, userMove, retry, showSolution, replay, hint, setPhase, later,
    stop: () => { clear(); token.current++; setPhase('idle'); },
  };
}
