import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Board, type Arrow } from '../components/Board';
import { useCountUp, useKey } from '../components/GameBits';
import { IconBack, IconNext, IconReplay } from '../components/Icons';
import { SquarePicker, type PickMark } from '../components/SquarePicker';
import { announceBadges } from '../components/Rewards';
import { awardBadges, creditFlame, recordAttempt, settings, stats, updateStats } from '../lib/store';
import { navigate } from '../lib/router';
import { markSeen, seenReady } from '../lib/seen';
import { play, vibrate } from '../lib/sound';
import { codeText } from '../lib/defense-line';
import {
  lineText, pickDefense, recordThreats, sanLine, solveFen, threatFen, threatKind, type DefPuzzle,
} from '../lib/defense';
import { Toggle } from './CoordsHub';
import { afterMove, DfStatus, loadError, refutationView, stepTo, Steps, useThreatPick, type Refutation } from './DefenseGame';

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const lastMoveOf = (p: DefPuzzle): [string, string] => [p.moves[0].slice(0, 2), p.moves[0].slice(2, 4)];

/* ---------- « Quelle est la menace ? »: a series of 20 positions ---------- */

const THREAT_RUN = 20;

export function ThreatScreen() {
  const [id, setId] = useState(0);
  return <ThreatRun key={id} onAgain={() => setId((x) => x + 1)} />;
}

function ThreatRun({ onAgain }: { onAgain: () => void }) {
  const [p, setP] = useState<DefPuzzle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [fb, setFb] = useState<null | { ok: boolean; tap: [string, string] }>(null);
  const [over, setOver] = useState(false);
  const missed = useRef<string[]>([]);
  const exclude = useRef(new Set<string>());
  const rating = useRef(Math.round(stats.value.defense.glicko.rating));
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const load = async () => {
    setError(null);
    try {
      await seenReady();
      const x = await pickDefense(rating.current, exclude.current, (q) => !!q.threat);
      exclude.current.add(x.id);
      markSeen(x.id);
      setP(x); setFb(null);
    } catch (e) { setError(loadError(e)); }
  };
  useEffect(() => { void load(); }, []);

  const fen = p ? solveFen(p) : '';
  const tp = useThreatPick((ok, tap) => {
    if (!p) return;
    setFb({ ok, tap });
    if (ok) { setScore((s) => s + 1); play('correct'); } else {
      missed.current.push(threatKind(fen, p.threat!));
      play('wrong');
      if (settings.value.haptics) vibrate([40, 40, 60]);
    }
    // a little harder after a right answer, a little easier after a miss
    rating.current += ok ? 25 : -25;
    timer.current = window.setTimeout(() => {
      if (i + 1 >= THREAT_RUN) { finish(score + (ok ? 1 : 0)); return; }
      setI((n) => n + 1);
      void load();
    }, ok ? (reduced() ? 500 : 900) : 2200);
  });

  function finish(final: number) {
    setOver(true);
    recordThreats(THREAT_RUN, final);
    if (final > 0) creditFlame();
    announceBadges(awardBadges());
    play(final >= 15 ? 'record' : 'gameOver');
  }

  const marks: Record<string, PickMark> = {};
  if (tp.from) marks[tp.from] = 'sel';
  if (fb && !fb.ok) marks[fb.tap[1]] = 'bad';
  if (fb?.ok) marks[fb.tap[1]] = 'ok';
  const arrows: Arrow[] = fb && p?.threat ? [{ from: p.threat.line[0].slice(0, 2), to: p.threat.line[0].slice(2, 4), color: 'gold' }] : [];
  const color = (fen.split(' ')[1] ?? 'w') as 'w' | 'b';
  const worst = useMemo(() => mostFrequent(missed.current), [over]);

  return (
    <div class="game df-alert">
      <div class="board-wrap">
        <Board fen={fen || '8/8/8/8/8/8/8/8 w - - 0 1'} boardKey={p?.id ?? 'empty'} orientation={color} movable={false}
          lastMove={p ? lastMoveOf(p) : null} arrows={arrows} coords={settings.value.coords} onMove={() => {}} />
        {p && !over && (
          <SquarePicker orientation={color} marks={marks} onPick={(sq) => !fb && tp.pick(threatFen(fen), p.threat!.line[0], sq)}
            label="Quelle est la menace ? Touche la pièce adverse qui attaque, puis sa cible." />
        )}
        {!p && !error && <div class="board-loading"><div class="spinner" /></div>}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Retour" onClick={() => navigate('/defense')}><IconBack /></button>
          <span class="chip df-banner">🛡️ MENACE</span>
          <div class="spacer" />
          <span class="chip num">{Math.min(i + 1, THREAT_RUN)} / {THREAT_RUN}</span>
        </div>
        <div class="game-panel">
          {error ? <DfStatus kind="bad" title="Oups" sub={error} />
            : fb ? (fb.ok
              ? <DfStatus kind="good" title="Bien vu !" sub={p?.threat ? `La menace : ${lineText(threatFen(fen), p.threat)}.` : ''} />
              : <DfStatus kind="bad" title="Pas celle-là" sub={p?.threat ? `La menace était ${lineText(threatFen(fen), p.threat)}.` : ''} />)
            : <DfStatus kind="ask" title="Quelle est la menace ?" sub={tp.from ? 'Et maintenant, sa cible.' : 'Touche la pièce qui attaque, puis sa cible.'} />}
          <div class="statbar">
            <div class="diff"><small>Vues</small><b class="num">{score}</b></div>
            <div class="sep" />
            <div class="diff"><small>Ratées</small><b class="num">{missed.current.length}</b></div>
          </div>
          {error && <div class="game-actions"><button class="btn btn-primary btn-lg" onClick={() => void load()}><IconReplay />Réessayer</button></div>}
        </div>
      </div>
      {over && <EndModal chip="Série terminée" title={score >= 15 ? 'Œil de lynx !' : 'Fin de la série'} big={`${score}/${THREAT_RUN}`}
        note={worst ? <>Menaces les plus ratées : <b>{worst}</b>.</> : 'Aucune menace ratée deux fois.'} onAgain={onAgain} />}
    </div>
  );
}

function mostFrequent(xs: string[]): string | null {
  const n = new Map<string, number>();
  for (const x of xs) n.set(x, (n.get(x) ?? 0) + 1);
  const [k, c] = [...n].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return c >= 2 ? k : null;
}

function EndModal({ chip, title, big, note, onAgain }: { chip: string; title: string; big: string; note: any; onAgain: () => void }) {
  const [a, b] = big.split('/');
  const v = useCountUp(+a);
  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-labelledby="df-end-title">
      <div class="modal">
        <span class="chip">{chip}</span>
        <h2 id="df-end-title">{title}</h2>
        <div class="big-score num">{v}<small>/{b}</small></div>
        <p>{note}</p>
        <div class="modal-actions">
          <button class="btn btn-primary btn-lg" onClick={onAgain}><IconReplay />Rejouer</button>
          <a class="btn btn-ghost" href="/defense">Retour</a>
        </div>
      </div>
    </div>
  );
}

/* ---------- « Les trois candidats » ---------- */

const CAND_RUN = 10;
const ADV_KEY = 'ljc:cands-advanced';

interface Cand { uci: string; san: string; holds: boolean }

export function CandidatesScreen() {
  const [id, setId] = useState(0);
  return <CandidatesRun key={id} onAgain={() => setId((x) => x + 1)} />;
}

function CandidatesRun({ onAgain }: { onAgain: () => void }) {
  const [advanced, setAdvanced] = useState(() => { try { return localStorage.getItem(ADV_KEY) === '1'; } catch { return false; } });
  const [p, setP] = useState<DefPuzzle | null>(null);
  const [cands, setCands] = useState<Cand[]>([]);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [ref, setRef] = useState<Refutation | null>(null);
  /** Advanced: the decoys whose punishing reply the player looks for, in turn. */
  const [quiz, setQuiz] = useState<{ queue: string[]; fb: null | { ok: boolean; tap: [string, string] } } | null>(null);
  const [i, setI] = useState(0);
  const [score, setScore] = useState(0);
  const [over, setOver] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const exclude = useRef(new Set<string>());

  const load = async () => {
    setError(null);
    try {
      await seenReady();
      const x = await pickDefense(Math.round(stats.value.defense.glicko.rating), exclude.current, (q) => Object.keys(q.refs).length >= 2);
      exclude.current.add(x.id);
      const fen = solveFen(x);
      const decoys = shuffle(Object.keys(x.refs)).slice(0, 2);
      const list = shuffle([x.moves[1], ...decoys]).map((u) => ({ uci: u, san: sanLine(fen, [u])[0] ?? u, holds: u === x.moves[1] }));
      setP(x); setCands(list); setChosen(null); setOpen(null); setRef(null); setQuiz(null);
    } catch (e) { setError(loadError(e)); }
  };
  useEffect(() => { void load(); }, []);

  const fen = p ? solveFen(p) : '';
  const color = (fen.split(' ')[1] ?? 'w') as 'w' | 'b';
  const letter = (k: number) => 'ABC'[k];

  const choose = (c: Cand) => {
    if (!p || chosen) return;
    setChosen(c.uci);
    markSeen(p.id);
    const ok = c.holds;
    if (ok) { setScore((s) => s + 1); play('correct'); } else { play('wrong'); if (settings.value.haptics) vibrate([40, 40, 60]); }
    const unlocked = recordAttempt({ puzzle: p, ok, mode: 'candidates', countPerf: false });
    if (!ok) updateStats((s) => ({ defense: { ...s.defense, tags: { ...s.defense.tags, [p.id]: 'parry' } } }));
    announceBadges(unlocked);
    const decoys = cands.filter((x) => !x.holds).map((x) => x.uci);
    if (advanced) {
      // the move they chose first, if it was a decoy
      const queue = ok ? decoys : [c.uci, ...decoys.filter((d) => d !== c.uci)];
      setQuiz({ queue, fb: null });
      showRef(queue[0], 0);
    } else if (!ok) toggle(c.uci);
  };

  const showRef = (decoy: string, step: number) => {
    if (!p) return;
    setRef({ fen: afterMove(fen, decoy), line: p.refs[decoy], step });
  };
  const toggle = (decoy: string) => {
    if (open === decoy) { setOpen(null); setRef(null); return; }
    setOpen(decoy);
    showRef(decoy, 0);
  };

  const quizDecoy = quiz?.queue[0];
  const tp = useThreatPick((ok, tap) => {
    if (!quiz || !quizDecoy || !p) return;
    play(ok ? 'correct' : 'wrong');
    setQuiz({ ...quiz, fb: { ok, tap } });
    setRef({ fen: afterMove(fen, quizDecoy), line: p.refs[quizDecoy], step: 0 });
  });
  const nextQuiz = () => {
    if (!quiz) return;
    const queue = quiz.queue.slice(1);
    if (!queue.length) { setQuiz(null); setRef(null); return; }
    setQuiz({ queue, fb: null });
    showRef(queue[0], 0);
  };

  const next = () => {
    if (i + 1 >= CAND_RUN) {
      setOver(true);
      announceBadges(awardBadges());
      play(score >= 8 ? 'record' : 'gameOver');
      return;
    }
    setI((n) => n + 1);
    void load();
  };

  useKey((e) => {
    if (!chosen && /^[abcABC123]$/.test(e.key)) {
      const k = 'abc123'.indexOf(e.key.toLowerCase()) % 3;
      if (cands[k]) choose(cands[k]);
    }
    if (ref && !(quiz && !quiz.fb)) {
      if (e.key === 'ArrowLeft') setRef(stepTo(ref, ref.step - 1));
      if (e.key === 'ArrowRight') setRef(stepTo(ref, ref.step + 1));
    }
  });

  const rv = ref ? refutationView(ref) : null;
  const asking = !!quiz && !quiz.fb && !!quizDecoy;
  const quizSan = quizDecoy ? cands.find((c) => c.uci === quizDecoy)?.san : '';
  const marks: Record<string, PickMark> = {};
  if (asking && tp.from) marks[tp.from] = 'sel';
  const ok = chosen ? cands.find((c) => c.uci === chosen)?.holds : undefined;
  // a chosen right move is shown on the board
  const solvedView = chosen && !rv ? afterMove(fen, p!.moves[1]) : null;

  let status;
  if (error) status = <DfStatus kind="bad" title="Oups" sub={error} />;
  else if (!p) status = <DfStatus title="Chargement…" />;
  else if (asking) status = <DfStatus kind="ask" title="Comment l’adversaire punit-il ?" sub={tp.from ? 'Et maintenant, sa case.' : `Après ${quizSan}, touche la pièce qui punit, puis sa case.`} />;
  else if (quiz?.fb) {
    const san = rv?.san[0] ?? '';
    status = quiz.fb.ok
      ? <DfStatus kind="good" title="Exact !" sub={`${san} : ${codeText(p.refs[quizDecoy!].code)}.`} />
      : <DfStatus kind="bad" title="Pas celle-là" sub={`C’était ${san} : ${codeText(p.refs[quizDecoy!].code)}.`} />;
  }
  else if (!chosen) status = <DfStatus title="Trois coups. Un seul tient." sub="Choisis la défense." mascot />;
  else status = ok ? <DfStatus kind="gold" title="Ça tient !" sub="Les deux autres perdent : ouvre-les pour voir pourquoi." />
    : <DfStatus kind="bad" title="Ce coup ne tient pas" sub={rv && rv.step >= rv.n ? `Réfutation : ${rv.san.join(' ')}.` : 'Avance la réfutation avec ▶.'} />;

  return (
    <div class="game df-alert">
      <div class="board-wrap">
        <Board fen={rv ? rv.fen : solvedView ?? (fen || '8/8/8/8/8/8/8/8 w - - 0 1')} boardKey={p?.id ?? 'empty'} orientation={color} movable={false}
          lastMove={rv ? rv.lastMove : solvedView ? [p!.moves[1].slice(0, 2), p!.moves[1].slice(2, 4)] : p ? lastMoveOf(p) : null}
          arrows={rv && !asking ? rv.arrows : []} badge={solvedView ? { sq: p!.moves[1].slice(2, 4), kind: 'good' } : null}
          coords={settings.value.coords} onMove={() => {}} />
        {asking && p && (
          <SquarePicker orientation={color} marks={marks} onPick={(sq) => tp.pick(afterMove(fen, quizDecoy!), p.refs[quizDecoy!].line[0], sq)}
            label={`Comment l’adversaire punit-il ${quizSan} ? Touche la pièce, puis sa case.`} />
        )}
        {!p && !error && <div class="board-loading"><div class="spinner" /></div>}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Retour" onClick={() => navigate('/defense')}><IconBack /></button>
          <span class="chip df-banner">🛡️ CANDIDATS</span>
          <div class="spacer" />
          <span class="chip num">{Math.min(i + 1, CAND_RUN)} / {CAND_RUN}</span>
        </div>
        <div class="game-panel">
          {status}
          <div class="df-cands" role="group" aria-label="Les trois candidats">
            {cands.map((c, k) => {
              const state = !chosen ? '' : c.holds ? ' is-ok' : ' is-bad';
              const expandable = !!chosen && !c.holds && !quiz;
              return (
                <div key={c.uci} class="df-cand">
                  <button class={`btn btn-block${state}`} disabled={!!chosen && !expandable} aria-expanded={expandable ? open === c.uci : undefined}
                    onClick={() => (chosen ? expandable && toggle(c.uci) : choose(c))}>
                    <span class="chip">{letter(k)}</span>
                    <span class="df-san">{c.san}</span>
                    {chosen && <span class="df-verdict">{c.uci === chosen && <small>ton choix · </small>}{c.holds ? '✓ Tient' : `✗ → ${sanLine(afterMove(fen, c.uci), p!.refs[c.uci].line.slice(0, 1))[0] ?? ''}`}</span>}
                  </button>
                </div>
              );
            })}
          </div>
          {rv && !asking && <Steps label={`Réfutation de ${cands.find((c) => c.uci === (quizDecoy ?? open))?.san ?? ''}`} i={rv.step} n={rv.n} onStep={(s) => setRef(stepTo(ref!, s))} />}
          <div class="game-actions">
            {error ? <button class="btn btn-primary btn-lg" onClick={() => void load()}><IconReplay />Réessayer</button>
              : quiz?.fb ? <button class="btn btn-blue btn-lg" onClick={nextQuiz} autoFocus><IconNext />{quiz.queue.length > 1 ? 'Leurre suivant' : 'Continuer'}</button>
              : chosen && !quiz ? <button class="btn btn-blue btn-lg pulse" onClick={next}><IconNext />{i + 1 >= CAND_RUN ? 'Voir le bilan' : 'Position suivante'}</button>
              : null}
          </div>
          {!quiz && (
            <div class="df-adv">
              <Toggle label="Niveau avancé" sub="Trouve toi-même la punition de chaque leurre" value={advanced}
                onChange={(v) => { setAdvanced(v); try { localStorage.setItem(ADV_KEY, v ? '1' : '0'); } catch { /* */ } }} />
            </div>
          )}
          <div class="kbd-hint only-desktop"><kbd>A</kbd><kbd>B</kbd><kbd>C</kbd> choisir · <kbd>←</kbd><kbd>→</kbd> réfutation</div>
        </div>
      </div>
      {over && <EndModal chip="Série terminée" title={score >= 8 ? 'Flair de défenseur !' : 'Fin de la série'} big={`${score}/${CAND_RUN}`}
        note={score === CAND_RUN ? 'Sans faute.' : 'Chaque leurre raté t’attend dans « Revoir mes erreurs ».'} onAgain={onAgain} />}
    </div>
  );
}

function shuffle<T>(xs: T[]): T[] {
  const a = xs.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
