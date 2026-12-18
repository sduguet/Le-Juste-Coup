import { useEffect, useRef, useState } from 'preact/hooks';
import { Board } from '../components/Board';
import { MascotPop } from '../components/MascotPop';
import { Mascot } from '../components/Mascot';
import { lichessAnalysis, Status, useKey } from '../components/GameBits';
import { IconBack, IconBulb, IconEye, IconExternal, IconNext, IconReplay, IconTarget } from '../components/Icons';
import { flash, toast } from '../components/Fx';
import { usePuzzle } from '../hooks/usePuzzle';
import {
  awardBadges, completeSession, dayKey, dueReviews, flame, giveBadge, recordAttempt, settings, stats, updateStats,
} from '../lib/store';
import { announceBadges } from '../components/Rewards';
import { daysBetween, type Grade } from '../lib/srs';
import { glickoUpdate, inflateRd } from '../lib/glicko';
import { markSeen, seenReady } from '../lib/seen';
import { getCategory, mainTheme, MOTIF_PRIORITY, TAG_LABELS } from '../lib/categories';
import { navigate } from '../lib/router';
import { isSlow, journalReady, logAttempt } from '../lib/journal';
import { expectedScore } from '../lib/perf';
import { openingName } from '../lib/opening-names';
import { ctxOf, markDone, scan, startScan } from '../lib/games';
import { GameCtxCard, ScanCard, scanLine } from '../components/GameScan';
import {
  BLOCKS, loadSession, nextDemon, nextGamePuzzle, nextInSession, nextOpening, nextTheme, saveSession, sessionPlan, sessionResult,
  type Item, type SessionState, type TrainerSource,
} from '../lib/training';
import { RECALL_MAX, type SessionStep } from '../lib/session';

export type { TrainerSource };

/** First hint: the theme of the puzzle (when it has no known motif, the thinking routine). */
const ROUTINE = 'Pas de motif précis : passe en revue les échecs, les prises et les menaces, pour les deux camps.';
const BLIND_KEY = 'ljc:blind';


export function Trainer({ source }: { source: TrainerSource }) {
  const cat = source.kind === 'theme' ? getCategory(source.cat) : undefined;
  const [item, setItem] = useState<Item | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const [interstitial, setInterstitial] = useState<SessionStep | null>(null);
  const [finished, setFinished] = useState<null | { first: boolean }>(null);
  const [hintLevel, setHintLevel] = useState(0);
  const [delta, setDelta] = useState<{ v: number; k: number } | null>(null);
  const [run, setRun] = useState({ solved: 0, total: 0 });
  const [outcome, setOutcome] = useState<null | 0 | 0.5 | 1>(null);
  const [learn, setLearn] = useState(source.kind === 'theme' && !!source.learn);
  const [blindPref, setBlindPref] = useState(() => {
    try { return localStorage.getItem(BLIND_KEY) === '1' || (source.kind === 'theme' && source.cat === 'calc' && localStorage.getItem(BLIND_KEY) === null); } catch { return false; }
  });
  const [blockIntro, setBlockIntro] = useState<string | null>(null);
  const counted = useRef(false);
  const wrongUci = useRef<string | undefined>(undefined);
  const wrongOnce = useRef(false);
  const redone = useRef(false);
  const hintRef = useRef(0);
  const exclude = useRef(new Set<string>());
  const loadId = useRef(0);
  const sess = useRef<SessionState | null>(source.kind === 'session' ? loadSession() : null);
  const lastBlock = useRef<string | undefined>(undefined);
  const introTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => clearTimeout(introTimer.current), []);
  /** Blind calculation was on for this puzzle (read at the end, after the board left blind mode). */
  const blindItem = useRef(false);
  // "?ahead": replay waiting errors now (e.g. right after a streak), without moving their schedule
  const ahead = useRef(source.kind === 'review' && new URLSearchParams(location.search).has('ahead'));
  const itemRef = useRef<Item | null>(null);
  itemRef.current = item;

  /** One result per puzzle: 1 first try, 0.5 solved after the routine hint only, 0 otherwise. */
  const count = (o: 0 | 0.5 | 1) => {
    const it = itemRef.current;
    if (counted.current || !it) return;
    counted.current = true;
    setOutcome(o);
    const p = it.puzzle;
    const before = stats.value.glicko;
    const motif = mainTheme(p.themes);
    const tm = pz.timing();
    const grade: Grade = o === 0 ? 'fail' : o === 0.5 || isSlow(tm.total, motif) ? 'slow' : 'ok';
    setRun((s) => ({ solved: s.solved + (o > 0 ? 1 : 0), total: s.total + 1 }));
    const unlocked = recordAttempt({
      puzzle: p, ok: o > 0, score: o, mode: it.mode, category: it.category,
      reviewOf: it.reviewOf, grade: it.reviewOf ? grade : undefined,
      // own games: rating-less puzzles from engine lines, kept out of the motif stats
      countPerf: hintRef.current < 2 && it.role !== 'relearn' && it.mode !== 'games',
      touchCards: it.role !== 'relearn',
    });
    if (o === 1 && giveBadge('first')) unlocked.push('first');
    // honest rating (conclave idea 8): only puzzles never played before, outside Apprendre; RD grows with absence
    if (it.rated) {
      const days = before && stats.value.ratedAt ? (Date.now() - stats.value.ratedAt) / 864e5 : 0;
      const g = inflateRd(before, days);
      const ng = glickoUpdate(g, p.rating, 80, o);
      const d = Math.round(ng.rating) - Math.round(before.rating);
      updateStats((s) => ({ glicko: ng, ratedAt: Date.now(), ratingHistory: [...s.ratingHistory, { at: Date.now(), r: Math.round(ng.rating) }].slice(-200) }));
      setDelta({ v: d, k: Date.now() });
    }
    if (it.mode !== 'review') {
      const r = o === 1 ? stats.value.cleanRun + 1 : 0;
      updateStats(() => ({ cleanRun: r }));
      if (r >= 20 && giveBadge('clean20')) unlocked.push('clean20');
    }
    // a puzzle replayed later in the session (solution already seen) would skew times and trends
    if (it.role !== 'relearn') logAttempt({
      i: p.id, a: Math.round(Date.now() / 1000), m: blindItem.current ? 'c' : it.jmode, r: p.rating, p: Math.round(before.rating), k: motif,
      o, e: Math.round(expectedScore(before.rating, p.rating) * 100) / 100, f: tm.first, t: tm.total,
      w: wrongUci.current, h: hintRef.current, ...(it.rated ? { q: 1 as const } : {}),
    });
    if (sess.current) sessionResult(sess.current, it, o > 0);
    if (it.mode === 'games') markDone(p.id, o);
    for (const id of awardBadges()) if (!unlocked.includes(id)) unlocked.push(id);
    announceBadges(unlocked);
  };

  const pz = usePuzzle({
    onSolved: () => {
      count(wrongOnce.current || hintRef.current >= 2 ? 0 : hintRef.current === 1 ? 0.5 : 1);
      flash('green');
    },
    onWrong: (uci) => {
      if (!wrongOnce.current) wrongUci.current = uci;
      wrongOnce.current = true;
      count(0);
      flash('red');
      pz.retry(750);
    },
    // after a failure, replay the whole line before moving on (conclave idea 5)
    onSolutionDone: () => { pz.later(900, () => pz.startRedo()); },
    onRedone: () => { redone.current = true; },
  });

  const show = (it: Item) => {
    setItem(it);
    exclude.current.add(it.puzzle.id);
    markSeen(it.puzzle.id);
    if (it.block && it.block !== lastBlock.current) {
      lastBlock.current = it.block;
      setBlockIntro(it.block);
      clearTimeout(introTimer.current);
      introTimer.current = window.setTimeout(() => setBlockIntro(null), 2600);
    }
    const blindOk = blindPref && (source.kind === 'theme') && it.puzzle.moves.length >= 6;
    blindItem.current = blindOk;
    pz.start(it.puzzle, { blind: blindOk });
  };

  const pick = async (): Promise<Item | SessionStep | null> => {
    const ex = exclude.current;
    if (source.kind === 'theme') return nextTheme(source.cat, learn, ex);
    if (source.kind === 'review') return nextDemon(ex, ahead.current);
    if (source.kind === 'opening') return nextOpening(source.family, ex, source.color);
    if (source.kind === 'games') return nextGamePuzzle(ex);
    const n = await nextInSession(sess.current!, ex);
    if (!n) return null;
    return 'interstitial' in n ? n.interstitial : n;
  };

  const load = () => {
    const id = ++loadId.current;
    pz.stop();
    setLoading(true);
    setError(null);
    setHintLevel(0);
    hintRef.current = 0;
    wrongOnce.current = false;
    redone.current = false;
    wrongUci.current = undefined;
    setOutcome(null);
    setDelta(null);
    setInterstitial(null);
    counted.current = false;
    // past 2 a.m. a new day starts: today's session is a new one
    if (sess.current && sess.current.day !== dayKey()) { sess.current = loadSession(); lastBlock.current = undefined; setFinished(null); }
    Promise.all([seenReady(), journalReady()])
      .then(pick)
      .then((it) => {
        if (id !== loadId.current) return;
        setLoading(false);
        if (it === 'recall' || it === 'learn') { setInterstitial(it); return; }
        if (!it) {
          if (sess.current) {
            const st = sess.current;
            // nothing played today and nothing could be prepared: an error, not a finished session
            if (!st.total) {
              setError('Impossible de préparer ta séance pour l’instant. Vérifie ta connexion puis réessaie.');
              return;
            }
            st.finished = true;
            saveSession(st);
            setFinished({ first: completeSession() });
            return;
          }
          setEmpty(true);
          return;
        }
        setEmpty(false);
        show(it);
      })
      .catch(() => {
        if (id !== loadId.current) return;
        setLoading(false);
        setError(navigator.onLine === false ? 'Hors ligne : ces puzzles ne sont pas encore téléchargés.' : 'Vérifie ta connexion puis réessaie.');
      });
  };
  useEffect(() => { load(); }, []);
  // own games: the next find shows up by itself while the analysis goes on
  const found = source.kind === 'games' ? scan.value.found : 0;
  useEffect(() => { if (empty && found > 0) load(); }, [found]);

  /** Hints (conclave idea 10): 1 the theme (half a miss), 2 the start square, 3 the solution. */
  const onHint = () => {
    if (!pz.puzzle || pz.phase !== 'player') return;
    const lv = hintRef.current + 1;
    hintRef.current = lv;
    setHintLevel(lv);
    if (lv === 2) { count(0); pz.hint(); }
    if (lv >= 3) { count(0); pz.showSolution(50); }
  };

  const toggleLearn = () => {
    const v = !learn;
    setLearn(v);
    toast({ text: v ? 'Apprendre dès le prochain puzzle : plus faciles, ton classement ne bouge pas' : 'Niveau normal dès le prochain puzzle' });
  };

  const toggleBlind = () => {
    const v = !blindPref;
    setBlindPref(v);
    try { localStorage.setItem(BLIND_KEY, v ? '1' : '0'); } catch { /* */ }
    toast({ text: v ? 'Calcul à l’aveugle : dès le prochain puzzle de 3 coups ou plus' : 'Calcul à l’aveugle désactivé' });
  };

  const canNext = pz.phase === 'solved' || pz.phase === 'redone' || (pz.phase === 'replay' && redone.current);
  const done = canNext || pz.phase === 'failed' || pz.phase === 'redo' || pz.phase === 'replay';
  useKey((e) => {
    if ((e.key === 'n' || e.key === 'N' || e.key === 'Enter') && canNext) { e.preventDefault(); load(); }
    if ((e.key === 'h' || e.key === 'H') && pz.phase === 'player') onHint();
    if ((e.key === 'r' || e.key === 'R') && (pz.phase === 'redone')) pz.replay();
  });

  const back = () => navigate(source.kind === 'theme' ? '/themes' : source.kind === 'opening' ? (source.color ? '/openings' : '/themes#ouvertures') : source.kind === 'games' ? '/games' : '/');

  if (source.kind === 'theme' && !cat) {
    return <div class="page"><div class="empty"><div class="big">🤔</div><p>Thème introuvable.</p><a class="btn" href="/themes">Retour aux thèmes</a></div></div>;
  }

  const title = source.kind === 'session' ? 'Ma séance' : source.kind === 'opening' ? openingName(source.family) : source.kind === 'games' ? 'Mes parties' : cat?.name ?? 'Mes vieux démons';
  const rating = Math.round(stats.value.glicko.rating);
  const left = source.kind === 'review'
    ? (ahead.current ? stats.value.missed : dueReviews.value).filter((m) => !exclude.current.has(m.id)).length
    : 0;

  /* ---------- session: steps played on their own screen (my lines, a new line) ---------- */
  if (interstitial && sess.current) {
    const st = sess.current;
    const skip = () => { st.steps = { ...st.steps, [interstitial]: true }; saveSession(st); load(); };
    const recall = interstitial === 'recall';
    return (
      <div class="page">
        <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={back}><IconBack /></button><h1>Ma séance</h1></div>
        <SessionBar st={st} />
        <div class="card empty session-step">
          <div class="big">{recall ? '📖' : '🌱'}</div>
          <h2>{recall ? 'Tes lignes' : 'Une nouvelle ligne ?'}</h2>
          <p>{recall
            ? `Tu arrives au milieu d’une de tes lignes, dans le désordre : joue la suite de mémoire. Une position par ligne apprise, ${RECALL_MAX} au maximum.`
            : 'Tu peux apprendre une ligne de plus de ton répertoire maintenant (trois minutes environ), ou passer directement aux problèmes d’ouverture.'}</p>
          <div class="row-center">
            <button class="btn" onClick={skip}>{recall ? 'Plus tard' : 'Passer'}</button>
            <button class="btn btn-primary" onClick={() => navigate(recall ? '/openings/quiz?from=session' : '/openings/train?mode=new&from=session')} autoFocus>
              {recall ? 'Réciter mes lignes' : 'Apprendre une ligne'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ---------- session: finished ---------- */
  if (finished && sess.current) {
    const st = sess.current;
    const s = stats.value;
    return (
      <div class="page">
        <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={() => navigate('/')}><IconBack /></button><h1>Ma séance</h1></div>
        <div class="card empty session-done">
          <div class="session-done-mascot"><Mascot theme="famousMates" size={120} /></div>
          <h2>Séance terminée !</h2>
          <p>
            {st.total ? `${st.solved} / ${st.total} réussis. ` : ''}
            {finished.first ? 'Objectif du jour atteint. ' : 'Tu avais déjà validé ta séance aujourd’hui. '}
            {flame.value > 0 ? `Ta flamme : ${flame.value} jour${flame.value > 1 ? 's' : ''}.` : ''}
          </p>
          {s.restStock > 0 && <p class="muted">{s.restStock} jour{s.restStock > 1 ? 's' : ''} de repos en réserve : ta flamme survit à un jour sans séance.</p>}
          <div class="row-center">
            <a class="btn" href="/">Accueil</a>
            <a class="btn btn-primary" href="/streak">Une streak en dessert</a>
          </div>
        </div>
      </div>
    );
  }

  if (empty && source.kind === 'games') {
    const sc = scan.value;
    return (
      <div class="page">
        <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={back}><IconBack /></button><h1>{title}</h1></div>
        {sc.running ? (
          <>
            <ScanCard />
            <p class="muted games-wait">{run.total ? `${run.solved} / ${run.total} trouvés. ` : ''}Le prochain problème s’affiche dès que l’analyse le trouve.</p>
          </>
        ) : (
          <div class="card empty">
            <div class="big">🎯</div>
            <h2 style={{ margin: '10px 0 6px' }}>{run.total ? 'Tous tes problèmes sont faits' : 'Aucun problème en attente'}</h2>
            <p>
              {run.total ? `${run.solved} / ${run.total} trouvés du premier coup. ` : ''}
              {sc.exhausted ? 'Toutes tes parties disponibles sur Chess.com sont déjà analysées.' : 'Analyse tes 10 parties suivantes pour en tirer de nouveaux.'}
              {' '}Ceux que tu as ratés reviennent dans tes vieux démons.
            </p>
            {sc.error && <p class="form-error" role="alert">{sc.error}</p>}
            <div class="row-center">
              {!sc.exhausted && <button class="btn btn-primary" onClick={() => void startScan()}>Analyser les 10 parties suivantes</button>}
              <a class="btn" href="/review">Mes vieux démons</a>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (empty) {
    const today = dayKey();
    const waiting = source.kind === 'review' ? stats.value.missed.filter((m) => !exclude.current.has(m.id)) : [];
    const nextDue = waiting.map((m) => stats.value.cards[m.id]?.due ?? today).sort()[0];
    const inDays = nextDue ? Math.max(1, daysBetween(today, nextDue)) : 0;
    return (
      <div class="page">
        <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={back}><IconBack /></button><h1>{title}</h1></div>
        <div class="card empty">
          {source.kind === 'review' ? <div class="demon-empty"><Mascot theme="demons" size={120} /></div> : <div class="big">🎉</div>}
          <h2 style={{ margin: '10px 0 6px' }}>{run.total ? 'Démons repoussés !' : waiting.length ? 'Aucun démon ne rôde aujourd’hui' : 'Aucun vieux démon'}</h2>
          <p>
            {run.total ? `${run.solved} / ${run.total} terrassés pendant cette session. ` : ''}
            {waiting.length
              ? `${waiting.length} démon${waiting.length > 1 ? 's' : ''} en sommeil : ${waiting.length > 1 ? 'le prochain revient' : 'il revient'} ${inDays === 1 ? 'demain' : `dans ${inDays} jours`}. Les affronter au bon moment les chasse pour de bon.`
              : run.total ? '' : 'Les puzzles ratés à ta portée deviendront tes vieux démons.'}
          </p>
          <div class="row-center">
            {waiting.length > 0 && !ahead.current && <button class="btn" onClick={() => { ahead.current = true; load(); }}>Les réveiller quand même</button>}
            <a class="btn btn-primary" href="/session">Ma séance</a>
          </div>
        </div>
      </div>
    );
  }

  const color = pz.playerColor;
  const p = pz.puzzle;
  const motifs = p ? p.themes.filter((t) => MOTIF_PRIORITY.includes(t)).map((t) => TAG_LABELS[t]).filter(Boolean).slice(0, 3).join(' · ') : '';
  const revealed = done || pz.phase === 'solved';
  // hidden or unknown motif: no cell at all rather than a "?"
  const themeCell: string | null = !p ? '—' : revealed || hintLevel >= 1 ? motifs || cat?.name || null : item?.hide ? null : cat?.name ?? null;

  const reviewSub = () => {
    const id = item?.reviewOf;
    if (!id) return item?.role === 'demon' ? 'Entraînement en avance : sa date ne bouge pas' : 'Bien joué';
    const c = stats.value.cards[id];
    if (!c) return 'Démon vaincu pour de bon : retiré de ta liste';
    if (outcome !== 1) return outcome === 0.5 ? 'Avec l’indice : il revient au même palier' : 'Ce démon reviendra demain';
    const n = daysBetween(dayKey(), c.due);
    const twin = item?.role === 'twin' ? 'Jumeau battu : le motif est acquis. ' : '';
    return n > 0 ? `${twin}Repoussé : il reviendra dans ${n} jour${n > 1 ? 's' : ''}` : 'Bien joué';
  };
  const solvedSub = item?.mode === 'review'
    ? reviewSub()
    : outcome === 1 ? (item?.rated ? 'Du premier coup, sans indice' : item?.mode === 'learn' ? 'Mode Apprendre : classement inchangé' : 'Déjà vu : classement inchangé')
      : outcome === 0.5 ? 'Avec le thème : compté à moitié' : hintLevel > 1 ? 'Indice utilisé : compté comme raté' : 'Après une erreur : compté comme raté';
  const failedSub = item?.mode === 'review' ? 'Ce démon reviendra demain' : 'À toi de la rejouer juste après';

  const fenSolve = revealed ? pz.solveFen() : null;
  const plan = sess.current ? sessionPlan(sess.current) : null;
  const sub = source.kind === 'theme'
    ? `${run.total ? `Session : ${run.solved} / ${run.total}` : 'À ton niveau'}${learn ? ' · Apprendre' : ''}`
    : source.kind === 'review' ? `${left} restant${left > 1 ? 's' : ''}`
    : source.kind === 'session' ? BLOCKS.find((b) => b.id === item?.block)?.name ?? ' '
    : source.kind === 'games' ? scanLine(scan.value) ?? (run.total ? `Session : ${run.solved} / ${run.total}` : 'Tes coups ratés en partie')
    : run.total ? `Session : ${run.solved} / ${run.total}` : 'Puzzles tirés de cette ouverture';
  const showRating = source.kind !== 'review' && source.kind !== 'games';
  const gctx = source.kind === 'games' && p ? ctxOf(p.id) : undefined;
  const intro = blockIntro ? BLOCKS.find((b) => b.id === blockIntro) : null;

  return (
    <div class="game">
      <div class="board-wrap">
        <Board
          fen={pz.fen}
          boardKey={pz.puzzle?.id ?? 'empty'}
          orientation={color}
          movable={pz.phase === 'player' || pz.phase === 'redo'}
          lastMove={pz.lastMove}
          marks={pz.marks}
          badge={pz.badge}
          arrows={pz.arrows}
          shake={pz.shake}
          autoQueen={settings.value.autoQueen && cat?.id !== 'underPromotion' && !pz.underPromo}
          coords={settings.value.coords}
          showLegal={settings.value.showLegal && !pz.blind}
          freeMoves={pz.blind}
          onMove={pz.userMove}
        />
        {loading && !pz.puzzle && <div class="board-loading"><div class="spinner" /></div>}
        {pz.phase === 'solved' && pz.puzzle && <MascotPop key={pz.puzzle.id} puzzle={pz.puzzle} category={cat?.id} />}
        {intro && <div class="block-intro" key={intro.id} role="status"><b>{intro.name}</b><span>{intro.desc}</span></div>}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Retour" onClick={back}><IconBack /></button>
          <div style={{ minWidth: 0 }}>
            <div class="title">{title}</div>
            <div class="muted" style={{ fontSize: '12px', fontWeight: 600 }}>{sub}</div>
          </div>
          <div class="spacer" />
          {showRating && (
            <div class={`chip num rating-chip${item && !item.rated ? ' frozen' : ''}`} title={item && !item.rated ? 'Ce puzzle ne compte pas pour ton classement' : 'Ton classement tactique'}>
              {rating}
              {delta && <span key={delta.k} class={`delta ${delta.v >= 0 ? 'up' : 'down'}`}>{delta.v >= 0 ? `+${delta.v}` : delta.v}</span>}
            </div>
          )}
        </div>
        {plan && (
          <div class="session-progress" aria-label={`Séance : ${plan.done} sur ${plan.total}`}>
            <div class="bar"><i style={{ width: `${Math.round((plan.done / Math.max(1, plan.total)) * 100)}%` }} /></div>
            <span class="num">{plan.done}/{plan.total}</span>
          </div>
        )}
        {source.kind === 'theme' && (
          <div class="train-opts">
            <div class="seg seg-sm" role="group" aria-label="Niveau">
              <button class={!learn ? 'on' : ''} aria-pressed={!learn} onClick={() => learn && toggleLearn()}>Normal</button>
              <button class={learn ? 'on' : ''} aria-pressed={learn} onClick={() => !learn && toggleLearn()} title="Puzzles 300 points plus faciles, classement figé">Apprendre</button>
            </div>
            <button class={`opt-toggle${blindPref ? ' on' : ''}`} aria-pressed={blindPref} onClick={toggleBlind} title="Les coups adverses sont annoncés, pas joués (puzzles de 3 coups ou plus)">
              <IconTarget />À l’aveugle
            </button>
          </div>
        )}
        <div class="game-panel">
          {/* own games: the game card above already gives the move number, so no stat strip */}
          {source.kind !== 'games' && (
            <div class="statbar">
              <div class="diff"><small>Puzzle</small><b class="num">{p?.rating ?? '—'}</b></div>
              {themeCell && <>
                <div class="sep" />
                <div class="diff" style={{ minWidth: 0 }}>
                  <small>Motif</small>
                  <b style={{ fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{themeCell}</b>
                </div>
              </>}
              <div style={{ flex: 1 }} />
              {item?.role === 'twin' && !revealed && <span class="chip chip-gold" title="Un puzzle inédit du même motif que ton démon">Jumeau</span>}
              {item?.role === 'relearn' && <span class="chip" title="Raté plus tôt dans la séance">Revanche</span>}
              {p && stats.value.defense.tags[p.id] && <span class="chip chip-amber" title="Raté en mode Défense">{stats.value.defense.tags[p.id] === 'threat' ? 'Défense · menace non vue' : 'Défense · mauvaise parade'}</span>}
            </div>
          )}
          <Status
            phase={pz.phase}
            color={color}
            goodMove={pz.badge?.kind === 'good'}
            loading={loading}
            error={error}
            extra={{
              solved: 'Résolu !', solvedSub,
              wrong: 'Pas tout à fait…', wrongSub: 'Réessaie depuis la position',
              failed: 'Solution affichée', failedSub,
            }}
          />
          {pz.blind && pz.phase !== 'solved' && (
            <div class="side-card blind-card" aria-live="polite">
              <h4>Calcul à l’aveugle</h4>
              <p class="muted">L’échiquier ne montre que tes coups. Réponses de l’adversaire :</p>
              <div class="announced">
                {pz.announced.length ? pz.announced.map((san, i) => <span key={i} class="san">{san}</span>) : <span class="muted">aucune pour l’instant</span>}
              </div>
            </div>
          )}
          {gctx && <GameCtxCard ctx={gctx} revealed={revealed} />}
          {hintLevel >= 1 && !revealed && (
            <div class="hint-card" key={hintLevel} role="status">
              <IconBulb />
              <div>
                <b>{hintLevel === 1 ? (motifs ? 'Le thème' : 'Ta routine') : hintLevel === 2 ? 'Case de départ' : 'Solution'}</b>
                <p>{hintLevel === 1 ? motifs || ROUTINE : hintLevel === 2 ? 'La pièce à jouer est surlignée.' : 'Regarde bien la ligne.'}</p>
              </div>
            </div>
          )}
          {revealed && fenSolve && p && (
            <div class="puzzle-links">
              <a href={lichessAnalysis(fenSolve, color)} target="_blank" rel="noopener noreferrer"><IconExternal />Analyser sur Lichess</a>
              {p.game && <a href={/^https:\/\//.test(p.game) ? p.game : `https://lichess.org/${p.game}`} target="_blank" rel="noopener noreferrer"><IconExternal />{p.game.includes('chess.com') ? 'Ta partie sur Chess.com' : 'Partie d’origine'}</a>}
            </div>
          )}
          <div class="side-card only-desktop">
            <h4>Session</h4>
            <div class="side-stats">
              <div><b class="num">{run.solved}</b><small>Réussis</small></div>
              <div><b class="num">{run.total ? Math.round((run.solved / run.total) * 100) : 0} %</b><small>Précision</small></div>
              <div><b class="num">{stats.value.cleanRun}</b><small>Série 1er essai</small></div>
            </div>
          </div>
          <div class="game-actions">
            {error ? (
              <button class="btn btn-primary btn-lg" onClick={load}><IconReplay />Réessayer</button>
            ) : canNext ? (
              <>
                {pz.phase !== 'solved' && <button class="btn btn-lg btn-replay" onClick={pz.replay} disabled={pz.phase === 'replay'} aria-label="Revoir la solution depuis le début" title="Revoir la solution (R)"><IconReplay /><span class="replay-label">Revoir</span></button>}
                <button class="btn btn-primary btn-lg pulse" onClick={load} autoFocus><IconNext />{source.kind === 'session' ? 'Continuer' : 'Puzzle suivant'}</button>
              </>
            ) : pz.phase === 'failed' || pz.phase === 'redo' || pz.phase === 'solution' ? (
              <p class="redo-note">Rejoue la ligne gagnante coup par coup pour la graver.</p>
            ) : (
              <button class="btn btn-blue" onClick={onHint} disabled={pz.phase !== 'player'}>
                {hintLevel === 0 ? <><IconBulb />Indice</> : hintLevel === 1 ? <><IconBulb />Case de départ</> : <><IconEye />Voir la solution</>}
              </button>
            )}
          </div>
          <div class="kbd-hint only-desktop"><kbd>H</kbd> indice · <kbd>R</kbd> revoir · <kbd>N</kbd> suivant</div>
        </div>
      </div>
    </div>
  );
}

function SessionBar({ st }: { st: SessionState }) {
  const plan = sessionPlan(st);
  return (
    <div class="session-progress page-bar" aria-label={`Séance : ${plan.done} sur ${plan.total}`}>
      <div class="bar"><i style={{ width: `${Math.round((plan.done / Math.max(1, plan.total)) * 100)}%` }} /></div>
      <span class="num">{plan.done}/{plan.total}</span>
    </div>
  );
}
