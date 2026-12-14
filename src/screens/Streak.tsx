import { useEffect, useRef, useState } from 'preact/hooks';
import { Board } from '../components/Board';
import { MascotPop } from '../components/MascotPop';
import { Hearts, lichessAnalysis, Status, useCountUp, useKey } from '../components/GameBits';
import { IconClose, IconExternal, IconNext, IconReplay, IconTarget } from '../components/Icons';
import { confetti, flash, toast } from '../components/Fx';
import { usePuzzle } from '../hooks/usePuzzle';
import { pickStreakPuzzle, prefetchBand } from '../lib/puzzles';
import { announceBadges } from '../components/Rewards';
import { giveBadge, recordAttempt, settings, stats, streakLevel, updateStats } from '../lib/store';
import { markSeen, seenReady } from '../lib/seen';
import { mainTheme, TAG_LABELS } from '../lib/categories';
import { play, vibrate } from '../lib/sound';
import { navigate } from '../lib/router';
import { PuzzleEngine, type Puzzle } from '../lib/puzzle-engine';
import { logAttempt } from '../lib/journal';
import { expectedScore, perfLabel, perfScore, reliable } from '../lib/perf';
import { categoryOfMotif } from '../lib/training';
import { getCategory } from '../lib/categories';

/** Streak attempts go to the timing journal (conclave idea 2); the streak never moves the rating (idea 8). */
function journal(p: Puzzle, ok: boolean, t: { first: number; total: number }, wrong?: string) {
  const r = stats.value.glicko.rating;
  logAttempt({ i: p.id, a: Math.round(Date.now() / 1000), m: 's', r: p.rating, p: Math.round(r), k: mainTheme(p.themes), o: ok ? 1 : 0, e: Math.round(expectedScore(r, p.rating) * 100) / 100, f: t.first, t: t.total, h: 0, ...(wrong ? { w: wrong } : {}) });
}

const MAX_LIVES = 3;
const CAP = 2800;

function startDifficulty() {
  const lvl = streakLevel.value;
  return lvl ? Math.max(400, Math.min(CAP, lvl - 300)) : 800;
}


export function StreakScreen() {
  const [runId, setRunId] = useState(1);
  return <StreakRun key={runId} onRestart={() => setRunId((r) => r + 1)} />;
}

function StreakRun({ onRestart }: { onRestart: () => void }) {
  const best0 = useRef(stats.value.streakBest).current;
  const [lives, setLives] = useState(MAX_LIVES);
  const [score, setScore] = useState(0);
  const [target, setTarget] = useState(startDifficulty);
  const [maxDiff, setMaxDiff] = useState(0);
  const [missed, setMissed] = useState<Puzzle[]>([]);
  const [over, setOver] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [bump, setBump] = useState(0);
  const [beaten, setBeaten] = useState(false);
  const exclude = useRef(new Set<string>());
  const lastMain = useRef<string | null>(null);
  const livesRef = useRef(MAX_LIVES);
  const loadId = useRef(0);
  const timers = useRef<number[]>([]);
  const alive = useRef(true);
  const after = (ms: number, fn: () => void) => { timers.current.push(window.setTimeout(() => { if (alive.current) fn(); }, ms)); };
  // live values for the unmount / pagehide save
  const live = useRef({ score: 0, maxDiff: 0, saved: false });
  live.current.score = score;
  live.current.maxDiff = maxDiff;
  const [confirmQuit, setConfirmQuit] = useState(false);

  const pz = usePuzzle({
    onSolved: () => {
      const p = pz.puzzle!;
      const ns = score + 1;
      setScore(ns);
      setBump((b) => b + 1);
      setMaxDiff((m) => Math.max(m, p.rating));
      live.current.score = ns;
      live.current.maxDiff = Math.max(live.current.maxDiff, p.rating);
      flash('green');
      journal(p, true, pz.timing());
      const unlocked = recordAttempt({ puzzle: p, ok: true, mode: 'streak' });
      if (giveBadge('first')) unlocked.push('first');
      for (const n of [5, 10, 20, 30, 50]) if (ns === n && giveBadge(`streak${n}`)) unlocked.push(`streak${n}`);
      announceBadges(unlocked);
      if (ns > best0 && !beaten && best0 > 0) {
        setBeaten(true);
        after(250, () => { play('record'); confetti(60); flash('gold'); });
        toast({ text: 'Nouveau record personnel !', icon: '🏆', kind: 'gold', ms: 3000 });
      } else if (ns % 5 === 0) {
        toast({ text: `Série de ${ns} !`, icon: '🔥' });
      }
      const next = Math.min(CAP, target + (ns <= 5 ? 60 : 25));
      setTarget(next);
      prefetchBand(next + 60);
      after(1700, () => load(next));
    },
    onWrong: (uci) => {
      const p = pz.puzzle!;
      journal(p, false, pz.timing(), uci);
      livesRef.current -= 1;
      setLives(livesRef.current);
      setMissed((m) => [...m, p]);
      flash('red');
      after(180, () => play('lifeLost'));
      if (settings.value.haptics) vibrate([60, 50, 120]);
      announceBadges(recordAttempt({ puzzle: p, ok: false, mode: 'streak' }));
      pz.showSolution(900);
    },
    onSolutionDone: () => {
      if (livesRef.current <= 0) after(700, endRun);
    },
  });

  const load = (t: number) => {
    const id = ++loadId.current;
    setLoading(true);
    setError(null);
    seenReady()
      .then(() => pickStreakPuzzle(t, lastMain.current, exclude.current))
      .then((p) => {
        if (id !== loadId.current || !alive.current) return;
        exclude.current.add(p.id);
        lastMain.current = mainTheme(p.themes);
        markSeen(p.id);
        setLoading(false);
        pz.start(p);
        prefetchBand(t + 60);
      })
      .catch(() => {
        if (id !== loadId.current || !alive.current) return;
        setLoading(false);
        setError(navigator.onLine === false ? 'Hors ligne : reconnecte-toi pour charger de nouveaux puzzles.' : 'Vérifie ta connexion puis réessaie.');
      });
  };

  /** Saves the run once (end of game, quit, app closed). Runs with 0 solved are not recorded. */
  const saveRun = () => {
    const l = live.current;
    if (l.saved || l.score <= 0) { l.saved = true; return; }
    l.saved = true;
    updateStats((s) => ({
      runs: [...s.runs, { score: l.score, maxDiff: l.maxDiff || 800, at: Date.now() }].slice(-50),
      streakBest: Math.max(s.streakBest, l.score),
    }));
  };

  useEffect(() => {
    load(target);
    const onHide = () => saveRun();
    window.addEventListener('pagehide', onHide);
    return () => {
      alive.current = false;
      timers.current.forEach(clearTimeout);
      window.removeEventListener('pagehide', onHide);
      saveRun();
    };
  }, []);

  const quit = () => {
    if (score > 0 && !over) setConfirmQuit(true);
    else navigate('/');
  };

  const endRun = () => {
    const finalScore = score;
    saveRun();
    setOver(true);
    if (finalScore > best0 && finalScore > 0) { play('record'); setTimeout(() => confetti(120), 300); }
    else play('gameOver');
  };

  const next = () => { if ((pz.phase === 'failed' || pz.phase === 'replay') && livesRef.current > 0) load(target); };

  useKey((e) => {
    if (over) return;
    if ((e.key === 'n' || e.key === 'N' || e.key === 'Enter' || e.key === ' ') && (pz.phase === 'failed' || pz.phase === 'replay')) { e.preventDefault(); next(); }
    if ((e.key === 'r' || e.key === 'R') && pz.phase === 'failed') pz.replay();
  });

  const failedNext = (pz.phase === 'failed' || pz.phase === 'replay') && lives > 0;
  const color = pz.playerColor;
  // a missed puzzle can be studied on Lichess before going on
  const fenSolve = pz.phase === 'failed' || pz.phase === 'replay' ? pz.solveFen() : null;

  return (
    <div class="game">
      <div class="board-wrap">
        <Board
          fen={pz.fen}
          boardKey={pz.puzzle?.id ?? 'empty'}
          orientation={color}
          movable={pz.phase === 'player'}
          lastMove={pz.lastMove}
          marks={pz.marks}
          badge={pz.badge}
          arrows={pz.arrows}
          shake={pz.shake}
          autoQueen={settings.value.autoQueen && !pz.underPromo}
          coords={settings.value.coords}
          showLegal={settings.value.showLegal}
          onMove={pz.userMove}
        />
        {loading && !pz.puzzle && <div class="board-loading"><div class="spinner" /></div>}
        {pz.phase === 'solved' && pz.puzzle && <MascotPop key={pz.puzzle.id} puzzle={pz.puzzle} />}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Quitter la streak" onClick={quit}><IconClose /></button>
          <Hearts lives={lives} max={MAX_LIVES} />
          <div class="spacer" />
          <div class={`score num${bump ? ' bump' : ''}`} key={bump}>
            {bump > 0 && <span class="plus-one">+1</span>}
            <b>{score}</b><small>résolus</small>
          </div>
        </div>
        <div class="game-panel">
          <div class="statbar">
            <div class="diff"><small>Difficulté</small><b class="num">{pz.puzzle?.rating ?? '—'}</b></div>
            <div class="sep" />
            <div class="diff record-hide"><small>Record</small><b class={`num${beaten ? ' gold-text' : ''}`}>{Math.max(best0, score)}</b></div>
            <div class="spacer" style={{ flex: 1 }} />
          </div>
          <Status
            phase={pz.phase}
            color={color}
            goodMove={pz.badge?.kind === 'good'}
            loading={loading}
            error={error}
            extra={{
              solved: 'Résolu ! +1', solvedSub: 'Puzzle suivant…',
              wrong: lives > 0 ? 'Raté ! −1 vie' : 'Raté ! Plus de vie',
              wrongSub: 'Voici la bonne suite',
              failed: lives > 0 ? `Encore ${lives} vie${lives > 1 ? 's' : ''}` : 'Partie terminée',
              failedSub: lives > 0 ? 'Prêt pour le suivant ?' : 'Voyons ton bilan…',
            }}
          />
          {fenSolve && (
            <div class="puzzle-links">
              <a href={lichessAnalysis(fenSolve, color)} target="_blank" rel="noopener noreferrer"><IconExternal />Analyser sur Lichess</a>
            </div>
          )}
          <div class="side-card only-desktop">
            <h4>Cette partie</h4>
            <div class="side-stats">
              <div><b class="num">{score}</b><small>Résolus</small></div>
              <div><b class="num">{maxDiff || '—'}</b><small>Difficulté max</small></div>
              <div><b class="num">{lives}/{MAX_LIVES}</b><small>Vies</small></div>
            </div>
          </div>
          <div class="game-actions">
            {error ? (
              <button class="btn btn-primary btn-lg" onClick={() => load(target)}><IconReplay />Réessayer</button>
            ) : failedNext ? (
              <>
                <button class="btn btn-lg btn-replay" onClick={pz.replay} disabled={pz.phase === 'replay'} aria-label="Revoir la solution depuis le début" title="Revoir la solution (R)"><IconReplay /><span class="replay-label">Revoir</span></button>
                <button class="btn btn-primary btn-lg pulse" onClick={next} autoFocus><IconNext />Puzzle suivant</button>
              </>
            ) : null}
          </div>
          <div class="kbd-hint only-desktop">Une erreur coûte une vie · <kbd>R</kbd> revoir · <kbd>N</kbd> puzzle suivant</div>
        </div>
      </div>
      {confirmQuit && (
        <div class="overlay" role="dialog" aria-modal="true" onClick={(e) => { if (e.target === e.currentTarget) setConfirmQuit(false); }}>
          <div class="modal confirm">
            <h2>Abandonner la série ?</h2>
            <p class="muted">Ton score de <b>{score}</b> sera enregistré{score > best0 ? ' comme nouveau record' : ''}.</p>
            <div class="modal-actions">
              <button class="btn btn-primary btn-lg btn-block" onClick={() => setConfirmQuit(false)} autoFocus>Continuer à jouer</button>
              <button class="btn btn-ghost btn-block" onClick={() => navigate('/')}>Abandonner</button>
            </div>
          </div>
        </div>
      )}
      {over && (
        <EndModal
          score={score}
          best0={best0}
          maxDiff={maxDiff}
          missed={missed}
          onReplay={onRestart}
        />
      )}
    </div>
  );
}

/** Lichess analysis of a puzzle, on the position the player had to solve. */
function analysisOf(p: Puzzle): string {
  const e = new PuzzleEngine(p);
  e.playOpponent();
  return lichessAnalysis(e.fen, e.fen.split(' ')[1] === 'b' ? 'b' : 'w');
}

function EndModal({ score, best0, maxDiff, missed, onReplay }: { score: number; best0: number; maxDiff: number; missed: Puzzle[]; onReplay: () => void }) {
  const shown = useCountUp(score, Math.min(1400, 300 + score * 60));
  const record = score > best0 && score > 0;
  const themes = [...new Set(missed.map((p) => mainTheme(p.themes)))];
  // conclave idea 12: where the run broke, how the player does on that motif, and a way to train it
  const last = missed.at(-1);
  const breakMotif = last ? mainTheme(last.themes) : null;
  const breakCat = breakMotif ? categoryOfMotif(breakMotif) : undefined;
  const perf = breakMotif ? stats.value.themePerf?.[breakMotif] : undefined;
  const ps = perfScore(perf);
  const ts = breakMotif ? stats.value.themeStats[breakMotif] : undefined;
  const breakRate = reliable(perf) && ps !== null
    ? `${perfLabel(ps)} par rapport à ton niveau sur ce motif`
    : ts && ts.n >= 3 ? `${Math.round((ts.ws / ts.wt) * 100)} % de réussite sur ${ts.n} puzzles` : null;
  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Fin de la streak">
      <div class="modal">
        {record ? <span class="record-ribbon">🏆 Nouveau record</span> : <span class="chip"><IconTarget />Fin de la streak</span>}
        <div class={`big-score num${record ? ' gold' : ''}`}>{shown}</div>
        <h2>{score === 0 ? 'On remet ça ?' : score >= 20 ? 'Impressionnant !' : score >= 10 ? 'Très belle série !' : 'Bien joué !'}</h2>
        <div class="end-stats">
          <div><b class="num">{score}</b><small>Résolus</small></div>
          <div><b class="num">{maxDiff || '—'}</b><small>Difficulté max</small></div>
          <div><b class="num">{Math.max(best0, score)}</b><small>Record</small></div>
        </div>
        {breakMotif && (
          <div class="break-card">
            <small>Ta série s’est arrêtée sur</small>
            <b>{TAG_LABELS[breakMotif] ?? breakMotif}</b>
            {breakRate && <span class="muted">{breakRate}</span>}
            {breakCat && <button class="btn btn-blue" onClick={() => navigate(`/themes/${breakCat}`)}>S’entraîner : {getCategory(breakCat)?.name}</button>}
            {last && <div class="puzzle-links"><a href={analysisOf(last)} target="_blank" rel="noopener noreferrer"><IconExternal />Analyser ce puzzle sur Lichess</a></div>}
          </div>
        )}
        {themes.length > 1 && (
          <>
            <div class="muted" style={{ fontSize: '13px', fontWeight: 600 }}>Thèmes ratés</div>
            <div class="missed-themes">{themes.map((t) => <span key={t} class="chip chip-red">{TAG_LABELS[t] ?? t}</span>)}</div>
          </>
        )}
        <div class="modal-actions">
          <button class="btn btn-primary btn-lg btn-block" onClick={onReplay} autoFocus><IconReplay />Rejouer</button>
          {missed.length > 0 && <button class="btn btn-block" onClick={() => navigate('/review?ahead')}>Affronter mes vieux démons ({missed.length})</button>}
          <button class="btn btn-ghost btn-block" onClick={() => navigate('/')}>Accueil</button>
        </div>
      </div>
    </div>
  );
}
