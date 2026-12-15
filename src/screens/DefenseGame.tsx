import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Chess, type Square } from 'chess.js';
import { normalizeUci } from '../lib/puzzle-engine';
import { Board, type Arrow } from '../components/Board';
import { Hearts, lichessAnalysis, useCountUp, useKey } from '../components/GameBits';
import { IconBack, IconChevron, IconExternal, IconEye, IconNext, IconReplay } from '../components/Icons';
import { Check, Cross, Star } from '../components/Icons';
import { Mascot } from '../components/Mascot';
import { SquarePicker, type PickMark } from '../components/SquarePicker';
import { confetti } from '../components/Fx';
import { announceBadges } from '../components/Rewards';
import { usePuzzle } from '../hooks/usePuzzle';
import { settings, stats, updateStats } from '../lib/store';
import { navigate } from '../lib/router';
import { seenAt, seenReady } from '../lib/seen';
import { play } from '../lib/sound';
import { codeText, isMate } from '../lib/defense-line';
import {
  linePositions, lineText, pickDefense, recordDefense, refuteLive, sanLine, solveFen, threatFen, threatRequired,
  type DefLine, type DefPuzzle,
} from '../lib/defense';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const SURVIVAL_LIVES = 3;

/* ---------- shared bits ---------- */

/** Status card of the defence screens (same look as the puzzle status). */
export type StatusKind = '' | 'good' | 'bad' | 'gold' | 'info' | 'ask';
export function DfStatus({ kind = '', title, sub, mascot }: { kind?: StatusKind; title: string; sub?: string; mascot?: boolean }) {
  const icon = mascot ? <Mascot theme="defense" size={44} /> : kind === 'good' ? <Check /> : kind === 'bad' ? <Cross /> : kind === 'gold' ? <Star /> : kind ? <IconEye /> : null;
  return (
    <div class={`status ${kind === 'ask' ? 'info df-ask' : kind}${mascot ? ' df-brief' : ''}`} aria-live="polite">
      {icon ? <div class="status-ico" key={title}>{icon}</div> : <div class="turn-dot" style={{ opacity: .3 }} />}
      <div class="status-anim" key={title + sub}>
        <h3>{title}</h3>
        {sub && <p>{sub}</p>}
      </div>
    </div>
  );
}

/** ◀ 2/3 ▶ : steps through a refutation, the player moves it on (never on its own). */
export function Steps({ i, n, onStep, label }: { i: number; n: number; onStep: (i: number) => void; label: string }) {
  return (
    <div class="df-steps" role="group" aria-label={`${label}, coup par coup`}>
      <span class="df-steps-lbl">{label}</span>
      <button class="icon-btn" aria-label="Coup précédent" disabled={i <= 0} onClick={() => onStep(i - 1)}><IconChevron /></button>
      <span class="num" aria-live="polite">{i}/{n}</span>
      <button class="icon-btn" aria-label="Coup suivant" disabled={i >= n} onClick={() => onStep(i + 1)}><IconChevron /></button>
    </div>
  );
}

/** A refutation on the board: positions along the line, the arrow of the next move. */
export interface Refutation { fen: string; line: DefLine; step: number }
export function refutationView(r: Refutation) {
  const pos = linePositions(r.fen, r.line.line);
  const n = pos.length - 1;
  const step = Math.min(r.step, n);
  const nextMove = r.line.line[step];
  const arrows: Arrow[] = nextMove && step < n ? [{ from: nextMove.slice(0, 2), to: nextMove.slice(2, 4), color: 'gold' }] : [];
  return { fen: pos[step].fen, lastMove: pos[step].move, arrows, n, step, san: sanLine(r.fen, r.line.line) };
}

/** Two taps on a move of the opponent (a threat, a punishing reply): the piece, then its target. */
export function useThreatPick(onDone: (ok: boolean, tapped: [string, string]) => void) {
  const [from, setFrom] = useState<string | null>(null);
  const reset = () => setFrom(null);
  /** `fen`: the position with the attacking side to move; `want`: the expected move (UCI). */
  const pick = (fen: string, want: string, sq: string) => {
    const mine = pieceAt(fen, sq)?.color === fen.split(' ')[1];
    if (mine) { setFrom(sq === from ? null : sq); play('click'); return; }
    if (!from) return;
    setFrom(null);
    onDone(from === want.slice(0, 2) && sq === want.slice(2, 4), [from, sq]);
  };
  return { from, pick, reset };
}

/** The piece on `sq` (the FEN may have the side not to move in check: not validated). */
function pieceAt(fen: string, sq: string) {
  try { return new Chess(fen, { skipValidation: true }).get(sq as Square); } catch { return undefined; }
}

/* ---------- Défends-toi / Survie ---------- */

type Stage = 'load' | 'intro' | 'threat' | 'threat-fb' | 'play' | 'refute' | 'solution' | 'done' | 'over';

export function DefenseScreen({ survival = false }: { survival?: boolean }) {
  const [id, setId] = useState(0);
  return <DefenseTrainer key={id} survival={survival} onAgain={() => setId((x) => x + 1)} />;
}

function DefenseTrainer({ survival, onAgain }: { survival: boolean; onAgain: () => void }) {
  const [p, setP] = useState<DefPuzzle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>('load');
  const [threatOk, setThreatOk] = useState<boolean | null>(null);
  const [threatTap, setThreatTap] = useState<[string, string] | null>(null);
  const [ref, setRef] = useState<Refutation | null>(null);
  const [refBusy, setRefBusy] = useState(false);
  const [wrongSan, setWrongSan] = useState<string | null>(null);
  const [ghost, setGhost] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [delta, setDelta] = useState<{ v: number; k: number } | null>(null);
  const [run, setRun] = useState({ seen: 0, saves: 0, played: 0, mates: 0 });
  const [lives, setLives] = useState(SURVIVAL_LIVES);
  const [best0] = useState(() => stats.value.defense.survivalBest);
  const counted = useRef(false);
  const rated = useRef(false);
  const exclude = useRef(new Set<string>());
  const fenBefore = useRef('');
  const firstMove = useRef(true);
  const loadId = useRef(0);
  const target = useRef(0);

  const pz = usePuzzle({
    onSolved: () => finish(true),
    onWrong: (uci) => { finish(false); void showRefutation(uci); },
    onSolutionDone: () => setStage('done'),
  });
  if (pz.phase === 'player') fenBefore.current = pz.fen;

  const load = async () => {
    const id = ++loadId.current;
    setError(null); setStage('load'); setRef(null); setGhost(null); setOk(null); setThreatOk(null); setThreatTap(null); setWrongSan(null); setDelta(null);
    counted.current = false; firstMove.current = true;
    try {
      await seenReady();
      const r = survival ? target.current || Math.max(600, Math.round(stats.value.defense.glicko.rating) - 300) : Math.round(stats.value.defense.glicko.rating);
      if (survival && !target.current) target.current = r;
      const x = await pickDefense(r, exclude.current);
      if (id !== loadId.current) return;
      exclude.current.add(x.id);
      rated.current = !seenAt(x.id);
      setP(x);
      const ask = !!x.threat && threatRequired();
      setStage('intro');
      pz.start(x);
      // the threat step comes once the opponent's move is on the board
      pz.later(reduced() ? 300 : 750, () => setStage(x.threat && (ask || !skipThreatSession) ? 'threat' : 'play'));
    } catch (e) {
      if (id === loadId.current) setError(loadError(e));
    }
  };
  useEffect(() => { void load(); return () => { loadId.current++; }; }, []);

  function finish(win: boolean) {
    if (counted.current || !p) return;
    counted.current = true;
    setOk(win);
    // null when the threat step didn't run (no clear threat, or skipped)
    const seen = threatOk;
    const res = recordDefense({ p, ok: win, threatSeen: seen, rated: rated.current });
    if (res.delta !== null && !survival) setDelta({ v: res.delta, k: Date.now() });
    setRun((r) => ({
      ...r, saves: r.saves + (win ? 1 : 0), played: r.played + 1,
      mates: r.mates + (win && p.threat && isMate(p.threat.code) ? 1 : 0),
    }));
    announceBadges(res.badges);
    if (win) { setStage('done'); if (survival) target.current += 40; }
    else if (survival) {
      setLives((l) => l - 1);
    }
  }

  // the ghost: once the defence is played, the threat that was coming
  useEffect(() => {
    if (!p || !firstMove.current) return;
    if (pz.badge && (pz.badge.kind === 'good' || pz.badge.kind === 'win')) {
      firstMove.current = false;
      if (p.threat) {
        const fen = solveFen(p);
        setGhost(`Sans toi : ${lineText(threatFen(fen), p.threat)}`);
        pz.later(reduced() ? 1600 : 2400, () => setGhost(null));
      }
    }
    if (pz.badge?.kind === 'bad') firstMove.current = false;
  }, [pz.badge]);

  async function showRefutation(uci: string) {
    if (!p) return;
    const fen = fenBefore.current;
    setWrongSan(sanLine(fen, [uci])[0] ?? null);
    setStage('refute');
    const known = fen === solveFen(p) ? p.refs[normalizeUci(new Chess(fen), uci)] : undefined;
    if (known) { setRef({ fen: afterMove(fen, uci), line: known, step: 0 }); return; }
    setRefBusy(true);
    const l = await refuteLive(fen, uci);
    setRefBusy(false);
    if (l) setRef({ fen: afterMove(fen, uci), line: l, step: 0 });
  }

  const onThreat = (good: boolean, tapped: [string, string]) => {
    setThreatOk(good);
    setThreatTap(tapped);
    setStage('threat-fb');
    if (good) setRun((r) => ({ ...r, seen: r.seen + 1 }));
    play(good ? 'correct' : 'wrong');
    pz.later(good ? 900 : 1800, () => setStage('play'));
  };
  const tp = useThreatPick(onThreat);
  const skipThreat = () => { skipThreatSession = true; setThreatOk(null); setStage('play'); tp.reset(); };

  const showDefense = () => { setRef(null); setStage('solution'); pz.showSolution(0); };
  const next = () => {
    if (survival && lives <= 0) { endSurvival(); return; }
    void load();
  };
  const [overStats, setOverStats] = useState<null | { best: boolean }>(null);
  function endSurvival() {
    const best = run.saves > best0;
    if (best) updateStats((s) => ({ defense: { ...s.defense, survivalBest: Math.max(s.defense.survivalBest, run.saves) } }));
    setOverStats({ best });
    setStage('over');
    if (best && run.saves > 0) { play('record'); if (!reduced()) setTimeout(() => confetti(80), 250); } else play('gameOver');
  }

  useKey((e) => {
    if (stage === 'refute' && ref) {
      if (e.key === 'ArrowLeft') setRef(stepTo(ref, ref.step - 1));
      if (e.key === 'ArrowRight') setRef(stepTo(ref, ref.step + 1));
    }
    if ((e.key === 'n' || e.key === 'N') && stage === 'done') next();
  });

  const solveColor = (p ? (solveFen(p).split(' ')[1] as 'w' | 'b') : 'w');
  const rv = ref ? refutationView(ref) : null;
  const threatSan = useMemo(() => (p?.threat ? lineText(threatFen(solveFen(p)), p.threat) : ''), [p]);
  const canNext = stage === 'done' && (ok !== false || pz.phase === 'failed');
  const lostSurvival = survival && lives <= 0;

  let status: { kind?: StatusKind; title: string; sub?: string; mascot?: boolean };
  if (error) status = { kind: 'bad', title: 'Oups', sub: error };
  else if (stage === 'load' || stage === 'intro') status = { title: 'Houston, on a un problème', sub: 'L’adversaire prépare un coup dangereux…', mascot: true };
  else if (stage === 'threat') status = { kind: 'ask', title: 'Quelle est la menace ?', sub: tp.from ? 'Et maintenant, sa cible.' : 'Touche la pièce qui attaque, puis sa cible.' };
  else if (stage === 'threat-fb') status = threatOk ? { kind: 'good', title: 'Vu ! +1', sub: 'Maintenant, pare-la.' } : { kind: 'bad', title: 'Menace ratée', sub: `C’était ${threatSan}. Maintenant, pare-la.` };
  else if (stage === 'play') status = pz.phase === 'opponent' && pz.badge?.kind === 'good'
    ? { kind: 'good', title: 'Paré !', sub: ghost ?? 'Ça tient. Continue…' }
    : pz.phase === 'opponent' ? { title: 'L’adversaire joue…', sub: 'Garde ton calme.' }
    : { title: 'À toi : sauve la partie', sub: 'Trouve le SEUL coup qui tient.', mascot: true };
  else if (stage === 'refute') status = { kind: 'bad', title: 'Pourquoi pas ce coup ?', sub: refBusy ? 'Le moteur cherche la réfutation…' : rv && rv.step >= rv.n ? `Après ${wrongSan} : ${numbered(ref!.fen, rv.san)}, ${codeText(ref!.line.code)}.` : rv ? 'Avance coup par coup avec ▶.' : `${wrongSan ?? 'Ce coup'} ne tient pas : la position s’effondre.` };
  else if (stage === 'solution') status = { kind: 'info', title: 'La bonne défense', sub: 'Regarde bien…' };
  else if (stage === 'done' && ok) status = { kind: 'gold', title: 'Tu as sauvé la partie', sub: ghost ?? (p?.threat ? `Sans toi : ${threatSan}` : 'La seule défense, trouvée.') };
  else status = { kind: 'bad', title: lostSurvival ? 'Plus de boucliers' : 'Défense affichée', sub: lostSurvival ? 'Fin de la survie.' : 'On passe à la suivante ?' };

  const pickMarks: Record<string, PickMark> = {};
  if (tp.from) pickMarks[tp.from] = 'sel';
  if (stage === 'threat-fb' && threatTap && !threatOk) pickMarks[threatTap[1]] = 'bad';
  const threatArrow: Arrow[] = p?.threat && (stage === 'threat-fb' || (stage === 'play' && threatOk !== null && pz.phase === 'player'))
    ? [{ from: p.threat.line[0].slice(0, 2), to: p.threat.line[0].slice(2, 4), color: 'gold' }] : [];
  const ghostArrow: Arrow[] = ghost && p?.threat ? [{ from: p.threat.line[0].slice(0, 2), to: p.threat.line[0].slice(2, 4), color: 'ghost' }] : [];

  const rating = Math.round(stats.value.defense.glicko.rating);
  const fenShow = rv ? rv.fen : pz.fen;

  return (
    <div class={`game df-alert${ghost ? ' df-saved' : ''}`}>
      <div class="board-wrap">
        <Board
          fen={fenShow}
          boardKey={p?.id ?? 'empty'}
          orientation={solveColor}
          movable={stage === 'play' && pz.phase === 'player'}
          lastMove={rv ? rv.lastMove : pz.lastMove}
          marks={rv ? {} : pz.marks}
          badge={rv ? null : pz.badge}
          arrows={rv ? rv.arrows : [...pz.arrows, ...threatArrow, ...ghostArrow]}
          shake={pz.shake}
          autoQueen={settings.value.autoQueen && !pz.underPromo}
          coords={settings.value.coords}
          showLegal={settings.value.showLegal}
          onMove={pz.userMove}
        />
        {stage === 'threat' && p?.threat && (
          <SquarePicker orientation={solveColor} marks={pickMarks} onPick={(sq) => tp.pick(threatFen(pz.fen), p.threat!.line[0], sq)} label="Quelle est la menace ? Touche la pièce adverse qui attaque, puis sa cible." />
        )}
        {stage === 'threat-fb' && <SquarePicker orientation={solveColor} marks={pickMarks} onPick={() => {}} label="Réponse" />}
        {ghost && <div class="df-ghost" aria-hidden="true"><b>Paré !</b><span>{ghost}</span></div>}
        {(stage === 'load') && !error && <div class="board-loading"><div class="spinner" /></div>}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Retour" onClick={() => navigate('/defense')}><IconBack /></button>
          <span class="chip df-banner">🛡️ {survival ? 'SURVIE' : 'MODE DÉFENSE'}</span>
          <div class="spacer" />
          {survival ? <Hearts lives={lives} max={SURVIVAL_LIVES} shield /> : (
            <div class={`chip num rating-chip${!rated.current ? ' frozen' : ''}`} title={rated.current ? 'Ton classement Défense' : 'Position déjà vue : ne compte pas pour le classement'}>
              {rating}
              {delta && <span key={delta.k} class={`delta ${delta.v >= 0 ? 'up' : 'down'}`}>{delta.v >= 0 ? `+${delta.v}` : delta.v}</span>}
            </div>
          )}
        </div>
        <div class="game-panel">
          <div class="statbar">
            <div class="diff"><small>Position</small><b class="num">{p?.rating ?? '—'}</b></div>
            <div class="sep" />
            <div class="diff"><small>Vu</small><b class="num">{run.seen}</b></div>
            <div class="sep" />
            <div class="diff"><small>Paré</small><b class="num">{run.saves}</b></div>
            <div style={{ flex: 1 }} />
            {survival && <span class="chip chip-gold">Record {Math.max(best0, run.saves)}</span>}
          </div>
          <DfStatus {...status} />
          {/* everything under the board lives in one block of fixed height: the board never jumps */}
          <div class="df-below">
          {stage === 'refute' && rv && <Steps label={`Réfutation de ${wrongSan ?? 'ton coup'}`} i={rv.step} n={rv.n} onStep={(i) => setRef(stepTo(ref!, i))} />}
          {(stage === 'done' || stage === 'refute') && p && (
            <div class="puzzle-links">
              <a href={lichessAnalysis(solveFen(p), solveColor)} target="_blank" rel="noopener noreferrer"><IconExternal />Analyser sur Lichess</a>
            </div>
          )}
          <div class="game-actions">
            {error ? <button class="btn btn-primary btn-lg" onClick={() => void load()}><IconReplay />Réessayer</button>
              : stage === 'threat' && !threatRequired() ? <button class="btn btn-ghost" onClick={skipThreat}>Passer (pas de bonus)</button>
              : stage === 'refute' ? <button class="btn btn-blue btn-lg" onClick={showDefense} disabled={refBusy}>Voir la bonne défense</button>
              : canNext ? <button class="btn btn-blue btn-lg pulse" onClick={next} autoFocus><IconNext />{lostSurvival ? 'Voir le bilan' : 'Position suivante'}</button>
              : null}
          </div>
          </div>
          {!survival && <div class="kbd-hint only-desktop"><kbd>←</kbd><kbd>→</kbd> réfutation · <kbd>N</kbd> suivante</div>}
        </div>
      </div>
      {stage === 'over' && overStats && <SurvivalEnd onAgain={onAgain} saves={run.saves} seen={run.seen} played={run.played} mates={run.mates} best={overStats.best} />}
    </div>
  );
}

export function afterMove(fen: string, uci: string) {
  const pos = linePositions(fen, [uci]);
  return pos[pos.length - 1].fen;
}

/** « Passer » on the optional threat step is remembered for the session (no nagging). */
let skipThreatSession = false;

/** A refutation moved to step `i`, kept within the line. */
export const stepTo = (r: Refutation, i: number): Refutation => ({ ...r, step: Math.max(0, Math.min(i, r.line.line.length)) });

/** « 22.Dh6+ Tg7 23.Dxg7+ » from the position `fen` (which side moves first gives « 21…Rf8 »). */
export function numbered(fen: string, sans: string[]): string {
  const [, turn, , , , full] = fen.split(' ');
  let n = +full || 1, white = turn === 'w';
  return sans.map((san, i) => {
    const s = white ? `${n}.${san}` : i === 0 ? `${n}…${san}` : san;
    if (!white) n++;
    white = !white;
    return s;
  }).join(' ');
}

export const loadError = (e: unknown) => (e instanceof Error && e.message === 'empty'
  ? 'Plus aucune position disponible pour ce mode.'
  : 'Impossible de charger les positions de défense. Vérifie ta connexion.');

function SurvivalEnd({ onAgain, saves, seen, played, mates, best }: { onAgain: () => void; saves: number; seen: number; played: number; mates: number; best: boolean }) {
  const v = useCountUp(saves);
  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-labelledby="df-end-title">
      <div class="modal">
        <span class="chip">Plus de boucliers</span>
        <h2 id="df-end-title">{best && saves > 0 ? 'Rempart !' : 'Fin de la survie'}</h2>
        <div class="big-score num">{v}{best && saves > 0 && <span class="record-ribbon">Nouveau record</span>}</div>
        <p class="muted">partie{saves > 1 ? 's' : ''} sauvée{saves > 1 ? 's' : ''} sur {played}</p>
        <div class="end-stats">
          <div><b class="num">{seen}</b><small>Vu</small></div>
          <div><b class="num">{saves}</b><small>Paré</small></div>
          <div><b class="num">{mates}</b><small>Mats évités</small></div>
        </div>
        <div class="modal-actions">
          <button class="btn btn-primary btn-lg" onClick={onAgain}><IconReplay />Rejouer</button>
          <a class="btn btn-ghost" href="/defense">Retour</a>
        </div>
      </div>
    </div>
  );
}
