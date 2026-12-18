import { useEffect, useRef, useState } from 'preact/hooks';
import { Chess } from 'chess.js';
import { Board, type Arrow } from '../components/Board';
import { useCountUp } from '../components/GameBits';
import { IconClose, IconReplay } from '../components/Icons';
import { confetti } from '../components/Fx';
import { announceBadges } from '../components/Rewards';
import { awardBadges, creditFlame, settings, stats, updateStats } from '../lib/store';
import { play, vibrate } from '../lib/sound';
import { navigate } from '../lib/router';
import { loadPrefs, PENALTY_MS, RUN_MS, secs, median } from '../lib/coords';
import { levelsLabel, readKey } from '../lib/notation-levels';
import { fits, nextTask, playedSan, sanIn, type ReadTask } from '../lib/notation';

type Phase = 'count' | 'play' | 'over';
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function NotationGame() {
  const [id, setId] = useState(1);
  return <NotationRun key={id} onAgain={() => setId((x) => x + 1)} />;
}

/** « Lis le coup »: a move in algebraic notation, the player plays it. 60 s, a mistake costs 3 s. */
function NotationRun({ onAgain }: { onAgain: () => void }) {
  const prefs = useRef(loadPrefs()).current;
  const { levels, lang, readNoCoords } = prefs;
  // no coordinates on the board, by this setting or the global one: a record of its own
  const noCoords = readNoCoords || !settings.value.coords;
  const key = readKey(levels, lang, noCoords);
  const label = levelsLabel(levels);
  const best0 = useRef(stats.value.notation.best[key]).current;
  const [phase, setPhase] = useState<Phase>('count');
  const [count, setCount] = useState(3);
  const [n, setN] = useState(0);
  const [task, setTask] = useState<ReadTask | null>(() => nextTask(levels, Math.random));
  const [fen, setFen] = useState(task?.fen ?? '');
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [badge, setBadge] = useState<{ sq: string; kind: 'good' | 'bad' } | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [verdict, setVerdict] = useState<{ ok: boolean; played?: string } | null>(null);
  const [score, setScore] = useState(0);
  const scoreRef = useRef(0);
  const [errors, setErrors] = useState(0);
  const [penalty, setPenalty] = useState(0);
  const [now, setNow] = useState(0);
  const endAt = useRef(0);
  const shownAt = useRef(0);
  const rts = useRef<number[]>([]);
  const busy = useRef(false);
  const over = useRef(false);
  const timers = useRef<number[]>([]);
  const after = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(() => { if (!over.current) f(); }, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (phase !== 'count') return;
    if (count === 0) { setPhase('play'); endAt.current = performance.now() + RUN_MS; shownAt.current = performance.now(); return; }
    const t = setTimeout(() => setCount((c) => c - 1), 600);
    return () => clearTimeout(t);
  }, [phase, count]);

  useEffect(() => {
    if (phase !== 'play') return;
    let pausedLeft: number | null = null;
    const id = setInterval(() => { const t = performance.now(); setNow(t); if (t >= endAt.current && pausedLeft === null) finish(); }, 100);
    const vis = () => {
      if (document.hidden) pausedLeft = endAt.current - performance.now();
      else if (pausedLeft !== null) { endAt.current = performance.now() + pausedLeft; pausedLeft = null; }
    };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [phase]);

  const next = () => {
    const t = nextTask(levels, Math.random, task?.move.san);
    setTask(t);
    setFen(t?.fen ?? '');
    setN((x) => x + 1);
    setLastMove(null); setBadge(null); setArrows([]); setVerdict(null);
    shownAt.current = performance.now();
    busy.current = false;
  };

  const onMove = (uci: string) => {
    if (!task || phase !== 'play' || busy.current) return;
    busy.current = true;
    const san = playedSan(task.fen, uci);
    const c = new Chess(task.fen);
    const ok = san === task.move.san;
    if (ok) {
      const m = c.move(task.move.san);
      setFen(c.fen()); setLastMove([m.from, m.to]); setBadge({ sq: m.to, kind: 'good' }); setVerdict({ ok: true });
      scoreRef.current += 1;
      setScore(scoreRef.current);
      rts.current.push(performance.now() - shownAt.current);
      play('correct');
      if (settings.value.haptics) vibrate(12);
      after(reduced() ? 250 : 420, next);
      return;
    }
    if (san) { const m = c.move(san); setFen(c.fen()); setLastMove([m.from, m.to]); setBadge({ sq: m.to, kind: 'bad' }); }
    setArrows([{ from: task.move.from, to: task.move.to, color: 'gold' }]);
    setVerdict({ ok: false, played: san ? sanIn(san, lang) : undefined });
    setErrors((e) => e + 1);
    endAt.current -= PENALTY_MS;
    setPenalty((p) => p + 1);
    play('wrong');
    if (settings.value.haptics) vibrate([40, 40, 60]);
    after(1500, next);
  };

  function finish() {
    if (over.current) return;
    over.current = true;
    setPhase('over');
    const s = scoreRef.current;
    updateStats((st) => ({ notation: { best: { ...st.notation.best, [key]: Math.max(st.notation.best[key] ?? 0, s) }, runs: st.notation.runs + 1 } }));
    if (s > 0) creditFlame();
    if (best0 !== undefined && s > best0) { play('record'); if (!reduced()) setTimeout(() => confetti(80), 250); } else play('gameOver');
    announceBadges(awardBadges());
  }

  const left = phase === 'play' ? Math.max(0, endAt.current - now) : phase === 'count' ? RUN_MS : 0;
  const turn = (task?.fen.split(' ')[1] ?? 'w') as 'w' | 'b';
  const sanShown = task ? sanIn(task.move.san, lang) : '';

  return (
    <div class="game co-game">
      <div class="board-wrap">
        <Board
          fen={fen || '8/8/8/8/8/8/8/8 w - - 0 1'}
          boardKey={n}
          orientation={turn}
          movable={phase === 'play' && !verdict}
          lastMove={lastMove}
          badge={badge}
          arrows={arrows}
          autoQueen={false}
          coords={!noCoords}
          showLegal={false}
          onMove={onMove}
        />
        {phase === 'count' && <div class="co-count" key={count} aria-hidden="true">{count || 'Go'}</div>}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Quitter" onClick={() => navigate('/coords')}><IconClose /></button>
          <div class="score num co-score" key={`s${score}`}><b>{score}</b><small>coups</small></div>
          <div class="spacer" />
          <span class="chip co-read-chip" title={label}>{levels.length > 1 ? `${levels.length} niveaux` : label}</span>
          <span class="co-clock num" aria-hidden="true">{Math.ceil(left / 1000)}</span>
        </div>
        <div class={`co-timebar${left < 10000 && phase === 'play' ? ' low' : ''}`} aria-hidden="true">
          <i style={{ transform: `scaleX(${left / RUN_MS})` }} />
          {penalty > 0 && <span class="plus-one co-penalty" key={penalty}>−3 s</span>}
        </div>
        <div class="game-panel">
          <div class="co-target co-read">
            <div class="co-read-who">{phase === 'count' ? 'Lis le coup' : `Les ${turn === 'w' ? 'Blancs' : 'Noirs'} jouent`}</div>
            <div class="co-big co-san num" key={n}>{phase === 'count' ? '…' : sanShown}</div>
            <p class={`co-verdict${verdict ? (verdict.ok ? ' ok' : ' bad') : ''}`} aria-live="assertive">
              {verdict ? (verdict.ok ? '✓ Exact' : `✗ ${verdict.played ? `Tu as joué ${verdict.played}. ` : ''}Le coup était ${sanShown}.`) : phase === 'play' ? 'Joue ce coup sur l’échiquier' : ' '}
            </p>
          </div>
          {/* the reminder that matters for the move shown (several levels can be mixed) */}
          {task && levels.includes('special') && fits(task.move, 'special') && <p class="muted co-help">O-O = petit roque · O-O-O = grand roque · e8={lang === 'fr' ? 'D' : 'Q'} = promotion en {lang === 'fr' ? 'dame' : 'dame (Queen)'}</p>}
          {task && levels.includes('ambiguous') && fits(task.move, 'ambiguous') && <p class="muted co-help">Quand deux pièces peuvent aller sur la case, on précise la colonne (Cbd2) ou la rangée (T1e7) de départ.</p>}
          <div class="kbd-hint only-desktop">Une erreur coûte 3 s · notation {lang === 'fr' ? 'française' : 'anglaise'}</div>
        </div>
      </div>
      {phase === 'over' && <ReadEnd score={score} errors={errors} best0={best0} med={median(rts.current)} level={label} onAgain={onAgain} />}
    </div>
  );
}

function ReadEnd({ score, errors, best0, med, level, onAgain }: { score: number; errors: number; best0?: number; med: number; level: string; onAgain: () => void }) {
  const shown = useCountUp(score, Math.min(1200, 300 + score * 50));
  const record = best0 !== undefined && score > best0;
  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Fin de la partie">
      <div class="modal co-end">
        {record ? <span class="record-ribbon">🏆 Nouveau record</span> : <span class="chip">Lis le coup · {level}</span>}
        <div class={`big-score num${record ? ' gold' : ''}`}>{shown}</div>
        <h2>{record ? 'Nouveau record !' : score === 0 ? 'On remet ça ?' : 'Temps écoulé'}</h2>
        <div class="end-stats">
          <div><b class="num">{med ? secs(med) : '—'}</b><small>Temps médian par coup</small></div>
          <div><b class="num">{errors}</b><small>Erreur{errors > 1 ? 's' : ''}</small></div>
          <div><b class="num">{Math.max(best0 ?? 0, score)}</b><small>Record</small></div>
        </div>
        <div class="modal-actions">
          <button class="btn btn-primary btn-lg btn-block" onClick={onAgain} autoFocus><IconReplay />Rejouer</button>
          <button class="btn btn-ghost btn-block" onClick={() => navigate('/coords')}>Retour</button>
        </div>
      </div>
    </div>
  );
}
