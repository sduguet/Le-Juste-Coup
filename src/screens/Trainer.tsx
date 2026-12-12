import { useEffect, useRef, useState } from 'preact/hooks';
import { Board } from '../components/Board';
import { MascotPop } from '../components/MascotPop';
import { Mascot } from '../components/Mascot';
import { Status, useKey } from '../components/GameBits';
import { IconBack, IconBulb, IconEye, IconNext, IconReplay } from '../components/Icons';
import { flash } from '../components/Fx';
import { usePuzzle } from '../hooks/usePuzzle';
import { pickThemePuzzle } from '../lib/puzzles';
import { awardBadges, dayKey, dueReviews, giveBadge, recordAttempt, settings, stats, updateStats } from '../lib/store';
import { announceBadges } from '../components/Rewards';
import { daysBetween } from '../lib/srs';
import { glickoUpdate } from '../lib/glicko';
import { markSeen, seenReady } from '../lib/seen';
import { getCategory, mainTheme, MOTIF_PRIORITY, TAG_LABELS } from '../lib/categories';
import { navigate } from '../lib/router';
import type { Puzzle } from '../lib/puzzle-engine';

export type TrainerSource = { kind: 'theme'; cat: string } | { kind: 'review' };

export function Trainer({ source }: { source: TrainerSource }) {
  const cat = source.kind === 'theme' ? getCategory(source.cat) : undefined;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [empty, setEmpty] = useState(false);
  const [hintLevel, setHintLevel] = useState(0);
  const [delta, setDelta] = useState<{ v: number; k: number } | null>(null);
  const [session, setSession] = useState({ solved: 0, total: 0 });
  const [firstTry, setFirstTry] = useState(true);
  const counted = useRef(false);
  const exclude = useRef(new Set<string>());
  const loadId = useRef(0);
  // "?ahead": replay waiting errors now (e.g. right after a streak), without moving their schedule
  const ahead = useRef(source.kind === 'review' && new URLSearchParams(location.search).has('ahead'));

  const count = (p: Puzzle, ok: boolean) => {
    if (counted.current) return;
    counted.current = true;
    setSession((s) => ({ solved: s.solved + (ok ? 1 : 0), total: s.total + 1 }));
    const unlocked = recordAttempt({ puzzle: p, ok, mode: source.kind === 'review' ? 'review' : 'theme', category: cat?.id });
    if (ok && giveBadge('first')) unlocked.push('first');
    if (source.kind === 'theme') {
      const g = stats.value.glicko;
      // puzzles far below the player's level don't move the rating
      if (p.rating >= g.rating - 400) {
        const ng = glickoUpdate(g, p.rating, 80, ok ? 1 : 0);
        const d = Math.round(ng.rating) - Math.round(g.rating);
        updateStats((s) => ({ glicko: ng, ratingHistory: [...s.ratingHistory, { at: Date.now(), r: Math.round(ng.rating) }].slice(-200) }));
        setDelta({ v: d, k: Date.now() });
      }
      const run = ok ? stats.value.cleanRun + 1 : 0;
      updateStats(() => ({ cleanRun: run }));
      if (run >= 20 && giveBadge('clean20')) unlocked.push('clean20');
    }
    for (const id of awardBadges()) if (!unlocked.includes(id)) unlocked.push(id);
    announceBadges(unlocked);
  };

  const pz = usePuzzle({
    onSolved: () => {
      const p = pz.puzzle!;
      count(p, true);
      flash('green');
    },
    onWrong: () => {
      const p = pz.puzzle!;
      setFirstTry(false);
      count(p, false);
      flash('red');
      pz.retry(750);
    },
  });

  const load = () => {
    const id = ++loadId.current;
    pz.stop();
    setLoading(true);
    setError(null);
    setHintLevel(0);
    setFirstTry(true);
    setDelta(null);
    counted.current = false;
    const pick = (): Promise<Puzzle | null> => {
      if (source.kind === 'theme') return pickThemePuzzle(source.cat, stats.value.glicko.rating, exclude.current);
      const list = ahead.current
        ? [...stats.value.missed].sort((a, b) => (stats.value.cards[a.id]?.due ?? '').localeCompare(stats.value.cards[b.id]?.due ?? ''))
        : dueReviews.value;
      const next = list.find((m) => !exclude.current.has(m.id));
      return Promise.resolve(next ?? null);
    };
    seenReady()
      .then(pick)
      .then((p) => {
        if (id !== loadId.current) return;
        setLoading(false);
        if (!p) { setEmpty(true); return; }
        setEmpty(false);
        exclude.current.add(p.id);
        markSeen(p.id);
        pz.start(p);
      })
      .catch(() => {
        if (id !== loadId.current) return;
        setLoading(false);
        setError(navigator.onLine === false ? 'Hors ligne : ce thème n’est pas encore téléchargé.' : 'Vérifie ta connexion puis réessaie.');
      });
  };
  useEffect(() => { load(); }, []);

  const onHint = () => {
    const p = pz.puzzle;
    if (!p) return;
    if (hintLevel === 0 && pz.phase === 'player') {
      setHintLevel(1);
      count(p, false);
      pz.hint();
    } else if (hintLevel >= 1 && (pz.phase === 'player')) {
      setHintLevel(2);
      count(p, false);
      pz.showSolution(50);
    }
  };

  const done = pz.phase === 'solved' || pz.phase === 'failed' || pz.phase === 'replay';
  useKey((e) => {
    if ((e.key === 'n' || e.key === 'N' || e.key === 'Enter') && done) { e.preventDefault(); load(); }
    if ((e.key === 'h' || e.key === 'H') && pz.phase === 'player') onHint();
    if ((e.key === 'r' || e.key === 'R') && pz.phase === 'failed') pz.replay();
  });

  if (source.kind === 'theme' && !cat) {
    return <div class="page"><div class="empty"><div class="big">🤔</div><p>Thème introuvable.</p><a class="btn" href="/themes">Retour aux thèmes</a></div></div>;
  }

  const title = cat?.name ?? 'Mes vieux démons';
  const rating = Math.round(stats.value.glicko.rating);
  const left = source.kind === 'review'
    ? (ahead.current ? stats.value.missed : dueReviews.value).filter((m) => !exclude.current.has(m.id)).length
    : 0;

  if (empty) {
    const today = dayKey();
    const waiting = source.kind === 'review' ? stats.value.missed.filter((m) => !exclude.current.has(m.id)) : [];
    const nextDue = waiting.map((m) => stats.value.cards[m.id]?.due ?? today).sort()[0];
    const inDays = nextDue ? Math.max(1, daysBetween(today, nextDue)) : 0;
    return (
      <div class="page">
        <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={() => navigate('/')}><IconBack /></button><h1>{title}</h1></div>
        <div class="card empty">
          {source.kind === 'review' ? <div class="demon-empty"><Mascot theme="demons" size={120} /></div> : <div class="big">🎉</div>}
          <h2 style={{ margin: '10px 0 6px' }}>{session.total ? 'Démons repoussés !' : waiting.length ? 'Aucun démon ne rôde aujourd’hui' : 'Aucun vieux démon'}</h2>
          <p>
            {session.total ? `${session.solved} / ${session.total} terrassés pendant cette session. ` : ''}
            {waiting.length
              ? `${waiting.length} démon${waiting.length > 1 ? 's' : ''} en sommeil : ${waiting.length > 1 ? 'le prochain revient' : 'il revient'} ${inDays === 1 ? 'demain' : `dans ${inDays} jours`}. Les affronter au bon moment les chasse pour de bon.`
              : session.total ? '' : 'Les puzzles ratés en Streak ou en Tactiques deviendront tes vieux démons.'}
          </p>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', justifyContent: 'center' }}>
            {waiting.length > 0 && !ahead.current && <button class="btn" onClick={() => { ahead.current = true; load(); }}>Les réveiller quand même</button>}
            <a class="btn btn-primary" href="/streak">Lancer une streak</a>
          </div>
        </div>
      </div>
    );
  }

  const color = pz.playerColor;
  const reviewSub = () => {
    const id = pz.puzzle?.id;
    if (!id) return '';
    const c = stats.value.cards[id];
    if (!c) return 'Démon vaincu pour de bon : retiré de ta liste';
    if (!firstTry || hintLevel > 0) return 'Ce démon reviendra demain';
    const n = daysBetween(dayKey(), c.due);
    return n > 0 ? `Repoussé : il reviendra dans ${n} jour${n > 1 ? 's' : ''}` : 'Bien joué';
  };
  const solvedSub = source.kind === 'review'
    ? reviewSub()
    : firstTry && hintLevel === 0 ? 'Du premier coup, sans indice' : hintLevel > 0 ? 'Indice utilisé : compté comme raté' : 'Après une erreur : compté comme raté';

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
          autoQueen={settings.value.autoQueen && cat?.id !== 'underPromotion' && !pz.underPromo}
          coords={settings.value.coords}
          showLegal={settings.value.showLegal}
          onMove={pz.userMove}
        />
        {loading && !pz.puzzle && <div class="board-loading"><div class="spinner" /></div>}
        {pz.phase === 'solved' && pz.puzzle && <MascotPop key={pz.puzzle.id} puzzle={pz.puzzle} category={cat?.id} />}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Retour" onClick={() => navigate(source.kind === 'theme' ? '/themes' : '/')}><IconBack /></button>
          <div>
            <div class="title">{title}</div>
            <div class="muted" style={{ fontSize: '12px', fontWeight: 600 }}>
              {source.kind === 'theme' ? `Session : ${session.solved} / ${session.total}` : `${left} restant${left > 1 ? 's' : ''}`}
            </div>
          </div>
          <div class="spacer" />
          {source.kind === 'theme' && (
            <div class="chip num rating-chip" title="Ton rating tactique">
              {rating}
              {delta && <span key={delta.k} class={`delta ${delta.v >= 0 ? 'up' : 'down'}`}>{delta.v >= 0 ? `+${delta.v}` : delta.v}</span>}
            </div>
          )}
        </div>
        <div class="game-panel">
          <div class="statbar">
            <div class="diff"><small>Puzzle</small><b class="num">{pz.puzzle?.rating ?? '—'}</b></div>
            <div class="sep" />
            <div class="diff" style={{ minWidth: 0 }}>
              <small>Thème</small>
              <b style={{ fontSize: '14px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {pz.puzzle ? (done ? pz.puzzle.themes.filter((t) => MOTIF_PRIORITY.includes(t)).map((t) => TAG_LABELS[t]).filter(Boolean).slice(0, 3).join(' · ') || cat?.name : cat?.name ?? TAG_LABELS[mainTheme(pz.puzzle.themes)] ?? '—') : '—'}
              </b>
            </div>
            <div style={{ flex: 1 }} />
          </div>
          <Status
            phase={pz.phase}
            color={color}
            goodMove={pz.badge?.kind === 'good'}
            loading={loading}
            error={error}
            extra={{
              solved: 'Résolu !', solvedSub,
              wrong: 'Pas tout à fait…', wrongSub: 'Réessaie depuis la position',
              failed: 'Solution affichée', failedSub: source.kind === 'review' ? 'Ce démon reviendra demain' : 'Il rejoint tes vieux démons',
            }}
          />
          <div class="side-card only-desktop">
            <h4>Session</h4>
            <div class="side-stats">
              <div><b class="num">{session.solved}</b><small>Réussis</small></div>
              <div><b class="num">{session.total ? Math.round((session.solved / session.total) * 100) : 0} %</b><small>Précision</small></div>
              <div><b class="num">{stats.value.cleanRun}</b><small>Série 1er essai</small></div>
            </div>
          </div>
          <div class="game-actions">
            {error ? (
              <button class="btn btn-primary btn-lg" onClick={load}><IconReplay />Réessayer</button>
            ) : done ? (
              <>
                {pz.phase !== 'solved' && <button class="btn btn-lg btn-replay" onClick={pz.replay} disabled={pz.phase === 'replay'} aria-label="Revoir la solution depuis le début" title="Revoir la solution (R)"><IconReplay /><span class="replay-label">Revoir</span></button>}
                <button class="btn btn-primary btn-lg pulse" onClick={load} autoFocus><IconNext />Puzzle suivant</button>
              </>
            ) : (
              <button class="btn btn-blue" onClick={onHint} disabled={pz.phase !== 'player'}>
                {hintLevel === 0 ? <><IconBulb />Indice</> : <><IconEye />Voir la solution</>}
              </button>
            )}
          </div>
          <div class="kbd-hint only-desktop"><kbd>H</kbd> indice · <kbd>R</kbd> revoir · <kbd>N</kbd> puzzle suivant</div>
        </div>
      </div>
    </div>
  );
}
