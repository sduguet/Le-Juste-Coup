/**
 * "Mes ouvertures" (conclave idea 21) and "Finales théoriques" (idea 22): pick lines, learn them, review them
 * node by node. An error only sends back the position where it happened; the line then goes on.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Chess, type Move } from 'chess.js';
import { Board, checkSquare, type Arrow, type Mark } from '../components/Board';
import { IconBack, IconBulb, IconChevron, IconNext, IconReplay } from '../components/Icons';
import { flash, toast } from '../components/Fx';
import { Mascot } from '../components/Mascot';
import { useKey } from '../components/GameBits';
import { play, vibrate } from '../lib/sound';
import { navigate } from '../lib/router';
import { dayKey, settings, stats, updateStats } from '../lib/store';
import { daysBetween } from '../lib/srs';
import { loadSession, saveSession } from '../lib/session';
import {
  cardsOf, dueCount, earliestDue, endgameDrill, endgamesQueue, gradeNode, loadEndgames, loadOpening, loadOpeningIndex,
  markLearned, myPlies, newToday, NEW_PER_DAY, nodeKey, openingDrill, openingsQueue, sanToUci,
  type Drill, type EndgamePos, type OpeningFile, type OpeningIndexItem, type QueueItem,
} from '../lib/lines';

const MAX_CHOSEN = 3;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const query = () => new URLSearchParams(location.search);

/* ======================= Openings home ======================= */

export function OpeningsScreen() {
  const [index, setIndex] = useState<OpeningIndexItem[] | null>(null);
  const [files, setFiles] = useState<Record<string, OpeningFile>>({});
  const [error, setError] = useState(false);
  const [picking, setPicking] = useState(false);
  const s = stats.value;
  const chosen = s.rep?.chosen ?? [];
  useEffect(() => { loadOpeningIndex().then(setIndex).catch(() => setError(true)); }, []);
  useEffect(() => {
    for (const id of chosen) if (!files[id]) loadOpening(id).then((f) => setFiles((x) => ({ ...x, [id]: f }))).catch(() => {});
  }, [chosen.join(',')]);

  if (error) return <Page title="Mes ouvertures"><div class="card empty"><p>Impossible de charger les ouvertures. Vérifie ta connexion.</p></div></Page>;
  if (!index) return <Page title="Mes ouvertures"><div class="card empty"><div class="spinner" /></div></Page>;
  if (!chosen.length || picking) return <Picker index={index} chosen={chosen} onDone={() => setPicking(false)} />;

  const today = dayKey();
  let due = 0, fresh = 0;
  for (const id of chosen) {
    const f = files[id];
    if (!f) continue;
    for (const l of f.lines) {
      const { drill, state } = openingDrill(f, l);
      if (state === 'new' || state === 'extend') fresh++;
      if (state !== 'new' && dueCount(state === 'extend' ? { ...drill, upTo: l.base, from: 0 } : drill, today) > 0) due++;
    }
  }
  const newLeft = Math.max(0, NEW_PER_DAY - newToday());
  const rating = Math.round(s.glicko.rating);
  return (
    <Page title="Mes ouvertures">
      {rating < 1400 && (
        <div class="card honest-note">
          <b>Sous 1400, la tactique décide presque toutes les parties.</b>
          <span>Garde les ouvertures légères : quelques minutes par jour suffisent. Ta séance et tes vieux démons te feront gagner bien plus de points.</span>
        </div>
      )}
      <div class="lines-cta">
        <button class={`btn btn-lg${due ? ' btn-primary' : ''}`} disabled={!due} onClick={() => navigate('/openings/train?mode=review')}>
          {due ? `Réviser ${due} ligne${due > 1 ? 's' : ''}` : 'Rien à réviser aujourd’hui'}
        </button>
        <button class={`btn btn-lg${!due && fresh && newLeft ? ' btn-primary' : ''}`} disabled={!fresh || !newLeft} onClick={() => navigate('/openings/train?mode=new')} title={!newLeft ? 'Trois nouvelles lignes par jour au maximum : la mémoire a besoin de sommeil' : undefined}>
          {!fresh ? 'Toutes les lignes sont apprises' : newLeft ? `Apprendre une ligne (${newLeft} aujourd’hui)` : 'Limite du jour atteinte'}
        </button>
      </div>
      {chosen.map((id) => {
        const f = files[id];
        const meta = index.find((x) => x.id === id);
        return (
          <section class="card opening-card" key={id}>
            <div class="opening-card-head">
              <span class={`side-dot ${meta?.color ?? 'w'}`} aria-label={meta?.color === 'b' ? 'avec les Noirs' : 'avec les Blancs'} />
              <h2>{meta?.name ?? id}</h2>
              <span class="muted">{meta?.color === 'b' ? 'Noirs' : 'Blancs'}</span>
            </div>
            {f && <ul class="ideas">{f.ideas.map((t, i) => <li key={i}>{t}</li>)}</ul>}
            {!f ? <div class="spinner" /> : (
              <div class="line-list">
                {f.lines.map((l) => {
                  const { drill, state } = openingDrill(f, l);
                  const known = state === 'extend' ? { ...drill, upTo: l.base, from: 0 } : drill;
                  const d = state === 'new' ? 0 : dueCount(known);
                  const next = state === 'new' ? null : earliestDue(known);
                  const inDays = next && next !== '9999' ? daysBetween(today, next) : null;
                  return (
                    <a key={l.id} class={`line-row ${state}${d ? ' due' : ''}`} href={`/openings/train?line=${encodeURIComponent(l.id)}&o=${id}`}>
                      <span class="line-name"><b>{l.name}</b><small class="muted num">{l.moves.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.${m}` : m)).join(' ')}</small></span>
                      <span class={`chip${d ? ' chip-red' : state === 'new' ? '' : ' chip-green'}`}>
                        {state === 'new' ? 'Nouvelle' : d ? 'À revoir' : state === 'extend' ? 'À allonger' : inDays !== null ? `Dans ${inDays} j` : 'Apprise'}
                      </span>
                      <IconChevron />
                    </a>
                  );
                })}
              </div>
            )}
            {meta && <a class="btn btn-ghost" href={`/openings/puzzles/${encodeURIComponent(meta.family)}`}>Les puzzles de cette ouverture</a>}
          </section>
        );
      })}
      <button class="btn btn-ghost" onClick={() => setPicking(true)}>Modifier mon répertoire</button>
    </Page>
  );
}

function Picker({ index, chosen, onDone }: { index: OpeningIndexItem[]; chosen: string[]; onDone: () => void }) {
  const [sel, setSel] = useState<string[]>(chosen);
  const toggle = (id: string) => setSel((x) => (x.includes(id) ? x.filter((y) => y !== id) : x.length >= MAX_CHOSEN ? x : [...x, id]));
  const save = () => { updateStats((s) => ({ rep: { ...s.rep, chosen: sel } })); onDone(); };
  const group = (c: 'w' | 'b') => index.filter((o) => o.color === c);
  return (
    <Page title="Mon répertoire">
      <p class="muted" style={{ marginTop: 0 }}>Choisis 1 à {MAX_CHOSEN} ouvertures : une avec les Blancs, une ou deux avec les Noirs (contre 1.e4 et contre 1.d4). Les lignes viennent des parties Lichess de joueurs de 1600 à 2200.</p>
      {(['w', 'b'] as const).map((c) => (
        <section key={c} class="family">
          <h2>{c === 'w' ? 'Avec les Blancs' : 'Avec les Noirs'}</h2>
          <div class="pick-grid">
            {group(c).map((o) => {
              const on = sel.includes(o.id);
              return (
                <button key={o.id} class={`pick-card${on ? ' on' : ''}`} aria-pressed={on} onClick={() => toggle(o.id)} disabled={!on && sel.length >= MAX_CHOSEN}>
                  <b>{o.name}</b>
                  <small>{o.desc}</small>
                  <span class="muted num">{o.lines} lignes</span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
      <div class="pick-foot">
        <span class="muted">{sel.length} / {MAX_CHOSEN}{sel.length >= MAX_CHOSEN ? ' · retire une ouverture pour en choisir une autre' : ''}</span>
        {chosen.length > 0 && <button class="btn btn-ghost" onClick={onDone}>Annuler</button>}
        <button class="btn btn-primary btn-lg" disabled={!sel.length} onClick={save}>Valider</button>
      </div>
    </Page>
  );
}

/* ======================= Endgames home ======================= */

const EG_GROUPS: Record<string, string> = { pawns: 'Finales de pions', rooks: 'Finales de tours', mates: 'Mats de base', queen: 'Dame contre pion' };

export function EndgamesScreen() {
  const [list, setList] = useState<EndgamePos[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => { loadEndgames().then(setList).catch(() => setError(true)); }, []);
  void stats.value;
  if (error) return <Page title="Finales théoriques"><div class="card empty"><p>Impossible de charger les finales. Vérifie ta connexion.</p></div></Page>;
  if (!list) return <Page title="Finales théoriques"><div class="card empty"><div class="spinner" /></div></Page>;
  const today = dayKey();
  const drills = list.map(endgameDrill);
  const due = drills.filter((x) => x.state === 'learned' && dueCount(x.drill, today) > 0).length;
  const learned = drills.filter((x) => x.state === 'learned').length;
  return (
    <Page title="Finales théoriques">
      <p class="muted" style={{ marginTop: 0 }}>Les positions que tout joueur doit savoir jouer les yeux fermés. Apprends-en une, elle revient au bon moment : demain, dans 3 jours, une semaine…</p>
      <div class="lines-cta">
        <button class="btn btn-primary btn-lg" disabled={!due} onClick={() => navigate('/endgames/train')}>{due ? `Réviser ${due} finale${due > 1 ? 's' : ''}` : 'Rien à réviser aujourd’hui'}</button>
        <span class="muted">{learned} / {list.length} apprises</span>
      </div>
      {Object.entries(EG_GROUPS).map(([g, name]) => {
        const items = drills.filter((x) => x.drill.group === g);
        if (!items.length) return null;
        return (
          <section class="family" key={g}>
            <h2>{name}</h2>
            <div class="line-list card">
              {items.map(({ drill, state }) => {
                const d = state === 'learned' ? dueCount(drill, today) : 0;
                const next = state === 'learned' ? earliestDue(drill) : null;
                const inDays = next && next !== '9999' ? daysBetween(today, next) : null;
                return (
                  <a key={drill.id} class={`line-row ${state}${d ? ' due' : ''}`} href={`/endgames/train?line=${drill.id}`}>
                    <span class="line-name"><b>{drill.title}</b><small class="muted">{drill.goal === 'win' ? 'Gagner' : 'Annuler'} · {drill.color === 'w' ? 'Blancs' : 'Noirs'} au trait</small></span>
                    <span class={`chip${d ? ' chip-red' : state === 'new' ? '' : ' chip-green'}`}>{state === 'new' ? 'Nouvelle' : d ? 'À revoir' : inDays !== null ? `Dans ${inDays} j` : 'Apprise'}</span>
                    <IconChevron />
                  </a>
                );
              })}
            </div>
          </section>
        );
      })}
    </Page>
  );
}

function Page({ title, children }: { title: string; children: any }) {
  return (
    <div class="page">
      <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={() => navigate('/')}><IconBack /></button><h1>{title}</h1></div>
      {children}
    </div>
  );
}

/* ======================= Line trainer ======================= */

type Phase = 'loading' | 'intro' | 'demo' | 'opp' | 'play' | 'wrong' | 'lineDone' | 'done' | 'empty' | 'error';

export function LineTrainer({ kind }: { kind: 'openings' | 'endgames' }) {
  const q = useMemo(query, []);
  const fromSession = q.get('from') === 'session';
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [phase, setPhaseS] = useState<Phase>('loading');
  const phaseRef = useRef<Phase>('loading');
  const setPhase = (p: Phase) => { phaseRef.current = p; setPhaseS(p); };
  const [fen, setFen] = useState('8/8/8/8/8/8/8/8 w - - 0 1');
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [arrows, setArrows] = useState<Arrow[]>([]);
  const [badge, setBadge] = useState<{ sq: string; kind: 'good' | 'bad' | 'win' } | null>(null);
  const [shake, setShake] = useState(0);
  const [ply, setPly] = useState(0);
  const [tally, setTally] = useState({ lines: 0, nodes: 0, errors: 0 });
  const chess = useRef(new Chess());
  const errors = useRef(new Set<number>());
  /** The item being played (read by timers created before the queue state was applied). */
  const cur = useRef<QueueItem | null>(null);
  const graded = useRef(new Set<number>());
  const timers = useRef<number[]>([]);
  const token = useRef(0);
  const later = (ms: number, f: () => void) => { const t = token.current; timers.current.push(window.setTimeout(() => { if (t === token.current) f(); }, ms)); };
  const clear = () => { timers.current.forEach(clearTimeout); timers.current = []; token.current++; };
  useEffect(() => () => clear(), []);

  const item = queue[idx];
  const d = item?.drill;

  useEffect(() => {
    const line = q.get('line');
    const p = kind === 'endgames'
      ? endgamesQueue(line ?? undefined)
      : line
        ? loadOpening(q.get('o') ?? '').then((o) => {
          const l = o.lines.find((x) => x.id === line);
          if (!l) return [];
          const { drill, state } = openingDrill(o, l);
          if (state === 'new' || state === 'extend') return [{ drill, mode: 'learn' as const }];
          return [{ drill, mode: 'review' as const }];
        })
        : openingsQueue(fromSession ? { maxReview: 4, maxNew: 1 } : q.get('mode') === 'new' ? { maxReview: 0, maxNew: 1 } : q.get('mode') === 'review' ? { maxNew: 0 } : {});
    p.then((list) => {
      setQueue(list);
      if (!list.length) { setPhase('empty'); return; }
      begin(list[0]);
    }).catch(() => setPhase('error'));
  }, []);

  const show = (m: Move | null) => {
    setFen(chess.current.fen());
    setLastMove(m ? [m.from, m.to] : null);
  };
  const sound = (m: Move | null) => {
    if (!m) return;
    if (m.san.includes('+') || m.san.includes('#')) play('check');
    else if (m.captured) play('capture');
    else play('move');
  };
  const isMine = (p: number, dr = d) => !!dr && (dr.fen.split(' ')[1] === 'b' ? (p % 2 === 0 ? 'b' : 'w') : (p % 2 === 0 ? 'w' : 'b')) === dr.color;

  const reset = (dr: Drill, at = 0) => {
    clear();
    chess.current = new Chess(dr.fen);
    let m: Move | null = null;
    for (let i = 0; i < at; i++) m = chess.current.move(dr.moves[i]);
    setPly(at);
    setArrows([]);
    setBadge(null);
    show(m);
  };

  const begin = (it: QueueItem) => {
    cur.current = it;
    errors.current = new Set();
    graded.current = new Set();
    reset(it.drill);
    setPhase(it.mode === 'learn' ? 'intro' : 'play');
    if (it.mode === 'review') later(500, () => advance(it.drill, 0));
  };

  /** Plays the opponent's moves until it is my turn (or the end of the line). */
  const advance = (dr: Drill, p: number) => {
    if (p >= dr.upTo) { finishLine(dr); return; }
    if (isMine(p, dr)) { setPly(p); setPhase('play'); return; }
    // the opponent's turn: the board is locked until my next move
    setPly(p);
    setPhase('opp');
    later(reduced() ? 150 : 480, () => {
      const m = chess.current.move(dr.moves[p]);
      sound(m);
      show(m);
      setBadge(null);
      advance(dr, p + 1);
    });
  };

  /** Learning: watch the line first, with its ideas. An extension replays the known part quickly. */
  const demo = () => {
    if (!d) return;
    reset(d);
    setPhase('demo');
    const step = (p: number) => {
      if (p >= d.upTo) { later(900, () => { reset(d); setPhase('play'); later(400, () => advance(d, 0)); }); return; }
      const fast = p < d.from;
      const mine = isMine(p);
      const uci = sanToUci(chess.current.fen(), d.moves[p]);
      if (mine && uci && !fast) setArrows([{ from: uci.slice(0, 2), to: uci.slice(2, 4), color: 'green' }]);
      later(fast ? 120 : mine ? 700 : 550, () => {
        const m = chess.current.move(d.moves[p]);
        sound(m);
        show(m);
        setPly(p + 1);
        setArrows([]);
        later(fast ? 60 : 420, () => step(p + 1));
      });
    };
    later(300, () => step(0));
  };

  /** Starts the "à toi" part right away (skips the rest of the demo). */
  const skipDemo = () => {
    if (!d || phaseRef.current !== 'demo') return;
    reset(d);
    setPhase('opp');
    later(250, () => advance(d, 0));
  };

  const finishLine = (dr: Drill) => {
    const it = cur.current;
    if (it?.mode === 'learn') markLearned(dr, errors.current);
    setPly(dr.upTo);
    setTally((t) => ({ lines: t.lines + 1, nodes: t.nodes + myPlies(dr, dr.upTo, dr.from).length, errors: t.errors + errors.current.size }));
    setPhase('lineDone');
    play(errors.current.size ? 'correct' : 'solved');
    if (!errors.current.size) flash('green');
  };

  const onMove = (uci: string) => {
    if (!d || phaseRef.current !== 'play' || !isMine(ply) || chess.current.turn() !== d.color) return;
    const before = chess.current.fen();
    const ref = sanToUci(before, d.moves[ply]);
    const mode = item.mode;
    const learningPart = mode === 'learn' && ply >= d.from;
    if (uci === ref || (ref && uci.slice(0, 4) === ref.slice(0, 4) && ref.length === 5 && uci.length === 4)) {
      const m = chess.current.move(d.moves[ply]);
      sound(m);
      show(m);
      setBadge({ sq: m.to, kind: 'good' });
      setArrows([]);
      setPhase('opp');
      if (!graded.current.has(ply)) {
        graded.current.add(ply);
        if (!learningPart) gradeNode(d, ply, 'ok');
      }
      advance(d, ply + 1);
      return;
    }
    const alt = d.alts?.[ply]?.includes(uci);
    if (alt) {
      // also right (endgames): accepted, then the reference move of the method is shown
      if (!graded.current.has(ply)) { graded.current.add(ply); if (!learningPart) gradeNode(d, ply, 'ok'); }
      toast({ text: `Ça marche aussi ! La méthode à retenir : ${d.moves[ply]}`, icon: '👍' });
      setPhase('opp');
      setArrows([{ from: ref!.slice(0, 2), to: ref!.slice(2, 4), color: 'green' }]);
      later(700, () => {
        const m = chess.current.move(d.moves[ply]);
        sound(m); show(m); setArrows([]);
        advance(d, ply + 1);
      });
      return;
    }
    // wrong: only this node is penalised, then the right move is shown and the line goes on
    let m: Move | null = null;
    try { m = chess.current.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: (uci[4] as any) || undefined }); } catch { return; }
    show(m);
    setBadge({ sq: m.to, kind: 'bad' });
    setShake((x) => x + 1);
    play('wrong');
    flash('red');
    if (settings.value.haptics) vibrate([40, 40, 80]);
    errors.current.add(ply);
    if (!graded.current.has(ply)) {
      graded.current.add(ply);
      if (!learningPart) gradeNode(d, ply, 'fail');
    }
    setPhase('wrong');
    later(700, () => {
      chess.current.undo();
      const prev = chess.current.history({ verbose: true }).at(-1) ?? null;
      show(prev);
      setBadge(null);
      if (ref) setArrows([{ from: ref.slice(0, 2), to: ref.slice(2, 4), color: 'green' }]);
      setPhase('play');
    });
  };

  const next = () => {
    if (idx + 1 < queue.length) { setIdx(idx + 1); begin(queue[idx + 1]); }
    else setPhase('done');
  };
  const backToSession = () => {
    const st = loadSession();
    st.openingsDone = true;
    saveSession(st);
    navigate('/session');
  };
  const home = kind === 'openings' ? '/openings' : '/endgames';
  // nothing to do inside a session: straight back to it
  useEffect(() => { if (phase === 'empty' && fromSession) backToSession(); }, [phase]);

  useKey((e) => {
    if ((e.key === 'Enter' || e.key === 'n' || e.key === 'N') && phaseRef.current === 'lineDone') { e.preventDefault(); next(); }
    if ((e.key === 'Enter') && phaseRef.current === 'intro') { e.preventDefault(); demo(); }
  });

  const marks = useMemo(() => {
    const mk: Record<string, Mark> = {};
    const c = checkSquare(fen);
    if (c) mk[c] = 'check';
    if (badge?.kind === 'bad') mk[badge.sq] = 'bad';
    else if (badge) mk[badge.sq] = 'good';
    return mk;
  }, [fen, badge]);

  if (phase === 'empty' || phase === 'error' || phase === 'done') {
    const msg = phase === 'error' ? 'Impossible de charger les lignes. Vérifie ta connexion.'
      : phase === 'empty' ? (kind === 'openings' ? 'Rien à revoir pour l’instant, et la limite de nouvelles lignes est atteinte (ou tout est appris).' : 'Aucune finale à revoir aujourd’hui.')
      : `${tally.lines} ligne${tally.lines > 1 ? 's' : ''} jouée${tally.lines > 1 ? 's' : ''}, ${tally.errors ? `${tally.errors} erreur${tally.errors > 1 ? 's' : ''} : ces positions reviennent demain` : 'sans erreur'}.`;
    if (phase === 'empty' && fromSession) return null;
    return (
      <div class="page">
        <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={() => navigate(home)}><IconBack /></button><h1>{kind === 'openings' ? 'Mes ouvertures' : 'Finales théoriques'}</h1></div>
        <div class="card empty">
          <div class="session-done-mascot"><Mascot theme={kind === 'openings' ? 'sacrifice' : 'rookEndgame'} size={110} /></div>
          <h2>{phase === 'done' ? 'C’est en mémoire !' : phase === 'empty' ? 'Tout est à jour' : 'Oups'}</h2>
          <p>{msg}</p>
          <div class="row-center">
            {fromSession ? <button class="btn btn-primary" onClick={backToSession}>Reprendre ma séance</button> : <a class="btn btn-primary" href={home}>Retour</a>}
          </div>
        </div>
      </div>
    );
  }

  const total = d ? myPlies(d, d.upTo, item.mode === 'learn' ? d.from : 0).length : 0;
  const doneNodes = d ? myPlies(d, Math.min(ply, d.upTo), item.mode === 'learn' ? d.from : 0).length : 0;
  const cards = cardsOf(kind);
  const nodeState = d && isMine(ply) ? cards[nodeKey(d, ply)] : undefined;
  const movable = phase === 'play' && !!d && isMine(ply) && ply < d.upTo;
  const moveNo = d ? (() => { const c = new Chess(d.fen); return c.moveNumber(); })() : 1;
  const sanList = d ? d.moves.slice(0, Math.min(ply, d.upTo)) : [];
  const startBlack = d?.fen.split(' ')[1] === 'b';

  return (
    <div class="game line-game">
      <div class="board-wrap">
        <Board
          fen={fen}
          boardKey={d ? `${d.id}:${idx}` : 'empty'}
          orientation={d?.color ?? 'w'}
          movable={movable}
          lastMove={lastMove}
          marks={marks}
          badge={badge}
          arrows={arrows}
          shake={shake}
          autoQueen={settings.value.autoQueen}
          coords={settings.value.coords}
          showLegal={settings.value.showLegal}
          onMove={onMove}
        />
        {phase === 'loading' && <div class="board-loading"><div class="spinner" /></div>}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Retour" onClick={() => (fromSession ? backToSession() : navigate(home))}><IconBack /></button>
          <div style={{ minWidth: 0 }}>
            <div class="title">{d?.title ?? '…'}</div>
            <div class="muted ellipsis" style={{ fontSize: '12px', fontWeight: 600 }}>{d?.sub}{queue.length > 1 ? ` · ${idx + 1}/${queue.length}` : ''}</div>
          </div>
          <div class="spacer" />
          {item && <span class={`chip${item.mode === 'learn' ? ' chip-gold' : ''}`}>{item.mode === 'learn' ? (d && d.from > 0 ? 'Suite' : 'Nouvelle') : 'Révision'}</span>}
        </div>
        <div class="game-panel">
          {d && (
            <div class="session-progress" aria-label={`${doneNodes} coups sur ${total}`}>
              <div class="bar"><i style={{ width: `${total ? Math.round((doneNodes / total) * 100) : 0}%` }} /></div>
              <span class="num">{doneNodes}/{total}</span>
            </div>
          )}
          {/* fixed-height zone above the board on phones: its text scrolls, the board never moves */}
          <div class="line-info">
            <div class={`status ${phase === 'wrong' ? 'bad' : phase === 'lineDone' ? 'gold' : phase === 'demo' ? 'info' : ''}`} aria-live="polite">
              <div class={`turn-dot ${d?.color ?? 'w'}`} />
              <div class="status-anim" key={phase + ply}>
                <h3>
                  {phase === 'intro' ? (d && d.from > 0 ? 'La ligne s’allonge' : kind === 'endgames' ? 'Nouvelle finale' : 'Nouvelle ligne')
                    : phase === 'demo' ? 'Regarde la ligne'
                    : phase === 'wrong' ? 'Pas cette fois'
                    : phase === 'lineDone' ? (errors.current.size ? 'Ligne terminée' : 'Parfait !')
                    : movable ? 'À toi' : 'L’adversaire joue…'}
                </h3>
                <p>
                  {phase === 'intro' ? 'Lis les idées, regarde la ligne, puis rejoue-la toi-même.'
                    : phase === 'demo' ? 'Les flèches vertes montrent tes coups.'
                    : phase === 'wrong' ? 'Seule cette position revient demain. Joue la flèche verte.'
                    : phase === 'lineDone' ? (item.mode === 'learn' ? 'Elle revient demain, puis de plus en plus rarement.' : errors.current.size ? `${errors.current.size} position${errors.current.size > 1 ? 's' : ''} à revoir demain.` : 'Chaque position repart pour un intervalle plus long.')
                    : movable ? (kind === 'endgames' ? (d?.goal === 'win' ? 'Joue le coup de la méthode' : 'Trouve le coup qui tient la nulle') : 'Joue le coup de ton répertoire')
                    : ''}
                  {movable && nodeState && nodeState.due > dayKey() && item.mode === 'review' ? ' (déjà su : une erreur le ferait revenir)' : ''}
                </p>
              </div>
            </div>
            {(phase === 'intro' || phase === 'demo' || phase === 'lineDone') && d && (
              <div class="side-card idea-card">
                <h4><IconBulb />Les idées</h4>
                <ul class="ideas">{d.ideas.map((t, i) => <li key={i}>{t}</li>)}</ul>
              </div>
            )}
            {d && kind === 'openings' && sanList.length > 0 && (
              <div class="movelist num" aria-label="Coups joués">
                {sanList.map((m, i) => {
                  const n = moveNo + Math.floor((i + (startBlack ? 1 : 0)) / 2);
                  const white = (i + (startBlack ? 1 : 0)) % 2 === 0;
                  return <span key={i} class={isMine(i) ? 'mine' : ''}>{white ? `${n}.` : i === 0 ? `${n}…` : ''}{m} </span>;
                })}
              </div>
            )}
          </div>
          <div class="game-actions">
            {phase === 'intro' && <button class="btn btn-primary btn-lg" onClick={demo} autoFocus><IconNext />Voir la ligne</button>}
            {phase === 'demo' && <button class="btn btn-lg" onClick={skipDemo}><IconNext />À moi de jouer</button>}
            {phase === 'lineDone' && (
              <>
                {kind === 'openings' && d?.family && !fromSession && <a class="btn btn-lg" href={`/openings/puzzles/${encodeURIComponent(d.family)}`}>Ses puzzles</a>}
                {kind === 'endgames' && <button class="btn btn-lg btn-replay" onClick={() => { if (d) { errors.current = new Set(); graded.current = new Set(); reset(d); setPhase('play'); later(300, () => advance(d, 0)); } }} title="Rejouer la position"><IconReplay /><span class="replay-label">Rejouer</span></button>}
                <button class="btn btn-primary btn-lg pulse" onClick={next} autoFocus><IconNext />{idx + 1 < queue.length ? (kind === 'endgames' ? 'Finale suivante' : 'Ligne suivante') : 'Terminer'}</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
