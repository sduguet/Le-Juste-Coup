import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { TapBoard, type TapMark } from '../components/TapBoard';
import { CoordHeat } from '../components/CoordHeat';
import { Mascot } from '../components/Mascot';
import { Hearts, useCountUp, useKey } from '../components/GameBits';
import { IconClose, IconReplay, IconShare } from '../components/Icons';
import { confetti, toast } from '../components/Fx';
import { announceBadges } from '../components/Rewards';
import { awardBadges, creditFlame, dayKey, settings, stats, updateStats } from '../lib/store';
import { play, vibrate } from '../lib/sound';
import { navigate } from '../lib/router';
import {
  clock, configLabel, confusion, DAILY, dailyKey, daySeed, drawSquare, FILES, isLight, lineHas, lineLabel, lineSquares,
  isWarmup, loadPrefs, median, MODE_LABEL, nameChoices, NO_TIMER_TARGET, PENALTY_MS, recordKey, rng, runLength, secs, SQUARES, updateSquare,
  weakSquares, type LineTarget, type Miss, type RunConfig, type Side, type SquareStat,
} from '../lib/coords';

interface Target { side: Side; sq: string; line?: LineTarget }
type Phase = 'count' | 'play' | 'over';
interface Feedback { given: string; ok: boolean }

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Reads the run to play from the URL: /coords/play?mode=find|name|line|color, &daily, &weak, &focus=e4,g6, &side=w|b */
function fromUrl(): { cfg: RunConfig; daily: boolean; pool?: string[] } {
  const q = new URLSearchParams(location.search);
  const prefs = loadPrefs();
  if (q.has('daily')) return { cfg: DAILY, daily: true };
  const mode = (['find', 'name', 'line', 'color'] as const).find((m) => m === q.get('mode')) ?? prefs.mode;
  // squares come from the stats of one side (progress page): play them from that side
  const side = (['w', 'b'] as const).find((x) => x === q.get('side')) ?? prefs.side;
  // the warm-ups have their own fixed rules (30 s, no sudden death)
  const cfg: RunConfig = { ...prefs, mode, side, ...(isWarmup(mode) ? { sudden: false, noTimer: false } : {}) };
  const focus = q.get('focus')?.split(',').filter((x) => SQUARES.includes(x));
  if (focus?.length) return { cfg, daily: false, pool: focus };
  if (q.has('weak')) {
    const side: Side = cfg.side === 'b' ? 'b' : 'w';
    return { cfg, daily: false, pool: weakSquares(stats.value.coords.sq, side) };
  }
  return { cfg, daily: false };
}

export function CoordsGame() {
  const [run, setRun] = useState(() => ({ id: 1, ...fromUrl() }));
  return <CoordsRun key={run.id} {...run} onAgain={(pool?: string[]) => setRun((r) => ({ ...r, id: r.id + 1, pool: pool ?? r.pool }))} />;
}

function CoordsRun({ cfg, daily, pool, onAgain }: { cfg: RunConfig; daily: boolean; pool?: string[]; onAgain: (pool?: string[]) => void }) {
  const lefty = loadPrefs().lefty;
  const day = useRef(dayKey()).current;
  const rand = useMemo(() => (daily ? rng(daySeed(day)) : Math.random), []);
  const total = runLength(cfg.mode);
  const key = daily ? dailyKey(day) : recordKey(cfg);
  const best0 = useRef(stats.value.coords.best[key]).current;
  // a run on a few chosen squares is practice: it never counts for the records (nor the badges)
  const ranked = !pool && (!daily || best0 === undefined);
  const sqStats = useRef<Record<string, SquareStat>>({ ...stats.value.coords.sq });
  const recent = useRef<string[]>([]);
  const turn = useRef(0);

  const nextTarget = (): Target => {
    const side: Side = cfg.side === 'alt' ? (turn.current++ % 2 ? 'b' : 'w') : cfg.side;
    if (cfg.mode === 'line') {
      let line: LineTarget;
      do line = rand() < 0.5 ? { kind: 'file', v: FILES[Math.floor(rand() * 8)] } : { kind: 'rank', v: String(1 + Math.floor(rand() * 8)) };
      while (recent.current.at(-1) === line.kind + line.v);
      recent.current.push(line.kind + line.v);
      return { side, sq: lineSquares(line)[0], line };
    }
    const sq = drawSquare({ rand, side, stats: sqStats.current, recent: recent.current, pool, now: Date.now(), weighted: !daily && cfg.mode !== 'color' });
    recent.current.push(sq);
    return { side, sq };
  };

  const [phase, setPhase] = useState<Phase>('count');
  const [count, setCount] = useState(3);
  const [target, setTarget] = useState<Target>(() => nextTarget());
  const [upcoming, setUpcoming] = useState<Target>(() => nextTarget());
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [series, setSeries] = useState(0);
  const [errors, setErrors] = useState(0);
  const [marks, setMarks] = useState<Record<string, TapMark>>({});
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [penalty, setPenalty] = useState(0);
  const [pad, setPad] = useState('');
  const [now, setNow] = useState(0);
  const [say, setSay] = useState('');
  const [choices, setChoices] = useState<string[]>([]);
  /** Counts the targets shown: re-keys the name flashed in the middle of the board (desktop). */
  const [shownN, setShownN] = useState(0);
  /** What `finish` saved: the score or the time, and whether it beat the record. */
  const [result, setResult] = useState<{ value: number; record: boolean; first: boolean } | null>(null);
  const misses = useRef<Miss[]>([]);
  const missBySq = useRef<Record<string, number>>({});
  const rts = useRef<number[]>([]);
  const shownAt = useRef(0);
  const startAt = useRef(0);
  const endAt = useRef(0);
  const lockUntil = useRef(0);
  const timers = useRef<number[]>([]);
  const live = useRef({ score: 0, series: 0, over: false });
  const after = (ms: number, f: () => void) => { timers.current.push(window.setTimeout(() => { if (!live.current.over) f(); }, ms)); };
  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  // 3, 2, 1… then the clock starts
  useEffect(() => {
    if (phase !== 'count') return;
    if (count === 0) {
      setPhase('play');
      startAt.current = performance.now();
      endAt.current = startAt.current + total;
      show(target);
      return;
    }
    const t = setTimeout(() => setCount((c) => c - 1), 600);
    return () => clearTimeout(t);
  }, [phase, count]);

  // the clock (paused while the app is in the background)
  useEffect(() => {
    if (phase !== 'play') return;
    let hiddenAt = 0;
    const id = setInterval(() => {
      if (hiddenAt) return;
      const t = performance.now();
      setNow(t);
      if (!cfg.noTimer && t >= endAt.current) finish();
    }, 100);
    const vis = () => {
      if (document.hidden) { hiddenAt = performance.now(); return; }
      if (!hiddenAt) return;
      // the time spent away counts neither on the clock nor in a « sans chrono » time
      const away = performance.now() - hiddenAt;
      hiddenAt = 0;
      endAt.current += away; startAt.current += away; shownAt.current += away;
    };
    document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', vis); };
  }, [phase]);

  function show(t: Target) {
    setTarget(t);
    setPad('');
    setFeedback(null);
    if (cfg.mode === 'name') {
      setChoices(cfg.answer === 'choices' ? nameChoices(t.sq, rand) : []);
      setMarks({ [t.sq]: 'lit' });
    }
    shownAt.current = performance.now();
    setShownN((n) => n + 1);
    setSay(cfg.mode === 'find' ? `Case ${t.sq}` : cfg.mode === 'line' ? lineLabel(t.line!) : cfg.mode === 'color' ? `${t.sq} : blanche ou noire ?` : 'Quelle est cette case ?');
  }

  function advance() {
    const next = upcoming;
    setUpcoming(nextTarget());
    show(next);
  }

  function answer(given: string) {
    if (phase !== 'play' || live.current.over || performance.now() < lockUntil.current) return;
    const t = target;
    const rt = performance.now() - shownAt.current;
    const ok = cfg.mode === 'find' ? given === t.sq
      : cfg.mode === 'name' ? given === t.sq
      : cfg.mode === 'line' ? lineHas(t.line!, given)
      : (given === 'light') === isLight(t.sq);
    if (cfg.mode === 'find' || cfg.mode === 'name') sqStats.current[t.side + t.sq] = updateSquare(sqStats.current[t.side + t.sq], ok, rt, Date.now());
    const haptics = settings.value.haptics;
    if (ok) {
      const s = score + 1, c = combo + 1;
      setScore(s); setCombo(c);
      live.current.score = s;
      live.current.series = Math.max(live.current.series, c);
      setSeries(live.current.series);
      rts.current.push(rt);
      play('correct');
      if (haptics) vibrate(12);
      const m: Record<string, TapMark> = cfg.mode === 'line' ? Object.fromEntries(lineSquares(t.line!).map((q) => [q, 'ok' as TapMark])) : { [t.sq]: 'ok' };
      if (cfg.mode === 'find' || cfg.mode === 'line') { setMarks(m); after(300, () => setMarks((cur) => (cur === m ? {} : cur))); }
      if (cfg.mode === 'name' || cfg.mode === 'color') { setFeedback({ given, ok: true }); lockUntil.current = performance.now() + 250; after(250, advance); }
      else advance();
      if (cfg.noTimer && s >= NO_TIMER_TARGET) finish(s);
      return;
    }
    setCombo(0);
    setErrors((e) => e + 1);
    misses.current.push({ want: t.sq, got: given });
    missBySq.current[t.sq] = (missBySq.current[t.sq] ?? 0) + 1;
    play('wrong');
    if (haptics) vibrate([40, 40, 60]);
    setSay(cfg.mode === 'find' ? `Non, ${given}. La case ${t.sq} clignote.` : cfg.mode === 'name' ? `Non : c’était ${t.sq}.` : cfg.mode === 'line' ? `Non, ${given}.` : `Non : ${t.sq} est ${isLight(t.sq) ? 'blanche' : 'noire'}.`);
    if (cfg.mode === 'find') setMarks({ [given]: 'bad', [t.sq]: 'blink' });
    else if (cfg.mode === 'line') setMarks({ ...Object.fromEntries(lineSquares(t.line!).map((q) => [q, 'blink' as TapMark])), [given]: 'bad' });
    else setFeedback({ given, ok: false });
    if (cfg.sudden) { lockUntil.current = Infinity; after(900, () => finish()); return; }
    if (!cfg.noTimer) { endAt.current -= PENALTY_MS; setPenalty((p) => p + 1); }
    const pause = reduced() ? 900 : 700;
    lockUntil.current = performance.now() + pause;
    after(pause, () => { setMarks({}); advance(); });
  }

  function finish(finalScore = live.current.score) {
    if (live.current.over) return;
    live.current.over = true;
    setPhase('over');
    const elapsed = performance.now() - startAt.current;
    const s = finalScore;
    const value = cfg.noTimer ? (s >= NO_TIMER_TARGET ? Math.round(elapsed) : 0) : s;
    updateStats((st) => {
      const c = st.coords;
      // only today's daily challenge is ever read: older ones would pile up in the save
      const fresh = (r: Record<string, number>) => Object.fromEntries(Object.entries(r).filter(([k]) => !k.startsWith('daily|') || k === dailyKey(day)));
      const best = fresh(c.best);
      const better = cfg.noTimer ? value > 0 && (best[key] === undefined || value < best[key]) : value > (best[key] ?? -1);
      if (ranked && better && (value > 0 || !cfg.noTimer)) best[key] = value;
      const seriesBest = fresh(c.series);
      if (ranked) seriesBest[key] = Math.max(seriesBest[key] ?? 0, live.current.series);
      return { coords: { best, series: seriesBest, sq: sqStats.current, runs: [...c.runs, { k: key, score: s, at: Date.now() }].slice(-30) } };
    });
    if (s > 0) creditFlame();
    const newBest = ranked && (cfg.noTimer ? value > 0 && (best0 === undefined || value < best0) : best0 !== undefined && value > best0);
    setResult({ value, record: newBest, first: ranked && best0 === undefined && value > 0 });
    if (newBest) { play('record'); if (!reduced()) window.setTimeout(() => confetti(80), 250); } else play('gameOver');
    announceBadges(awardBadges());
  }

  // a run left halfway still teaches something: keep the squares' stats
  useEffect(() => () => {
    if (!live.current.over && Object.keys(sqStats.current).length) updateStats((st) => ({ coords: { ...st.coords, sq: sqStats.current } }));
  }, []);

  /* ---------- keyboard: letters then digits for « Nomme la case », C / S for the colours ---------- */
  useKey((e) => {
    if (phase !== 'play') return;
    const k = e.key.toLowerCase();
    if (cfg.mode === 'name') {
      // a file letter typed first: the digit is a rank, not a choice
      if (/^[a-h]$/.test(k)) setPad(k);
      else if (/^[1-8]$/.test(k) && pad) answer(pad + k);
      else if (cfg.answer === 'choices' && /^[1-4]$/.test(k) && choices[+k - 1]) answer(choices[+k - 1]);
    } else if (cfg.mode === 'color') {
      if (k === 'c' || e.key === 'ArrowLeft') answer('light');
      if (k === 's' || e.key === 'ArrowRight') answer('dark');
    }
  });

  const left = phase === 'play' ? (cfg.noTimer ? 0 : Math.max(0, endAt.current - now)) : phase === 'count' ? total : 0;
  const frac = cfg.noTimer ? Math.min(1, score / NO_TIMER_TARGET) : left / total;
  const orientation = target.side;
  const quit = () => navigate('/coords');
  const prompt = cfg.mode === 'line' ? lineLabel(target.line!) : cfg.mode === 'name' ? 'Quelle case ?' : target.sq;
  const nextPrompt = cfg.mode === 'find' ? upcoming.sq : cfg.mode === 'line' ? lineLabel(upcoming.line!) : null;
  const sideNote = cfg.side === 'alt' ? (orientation === 'w' ? 'Vu des Blancs' : 'Vu des Noirs') : null;

  return (
    <div class={`game co-game${lefty ? ' lefty' : ''}`}>
      <div class="board-wrap">
        {cfg.mode === 'color' ? (
          <div class="co-blind" aria-hidden="true"><span class="co-blind-star" /></div>
        ) : (
          <TapBoard
            orientation={orientation}
            aid={cfg.mode === 'line' ? 'edges' : cfg.mode === 'name' ? 'none' : cfg.aid}
            marks={marks}
            active={phase === 'play' && (cfg.mode === 'find' || cfg.mode === 'line')}
            onTap={answer}
            label={cfg.mode === 'name' ? 'Échiquier : une case est allumée' : 'Échiquier vierge : touche la case demandée'}
          />
        )}
        {/* desktop: the square's name flashes for a second in the middle of the board (between d4, d5, e4 and e5),
            where the eyes already are. It lets every click through, even on the square it covers. */}
        {cfg.mode === 'find' && phase === 'play' && (
          <div class="co-flash num" key={shownN} aria-hidden="true">{target.sq}</div>
        )}
        {phase === 'count' && <div class="co-count" key={count} aria-hidden="true">{count || 'Go'}</div>}
        {combo >= 10 && combo % 10 === 0 && phase === 'play' && (
          <div class="co-mascot" key={combo} aria-hidden="true"><Mascot theme="coords" size={84} /></div>
        )}
      </div>
      <div class="game-side">
        <div class="game-top">
          <button class="icon-btn" aria-label="Quitter" onClick={quit}><IconClose /></button>
          {cfg.sudden ? <Hearts lives={errors ? 0 : 1} max={1} /> : (
            <div class="score num co-score" key={`s${score}`}>
              <b>{score}</b><small>{cfg.mode === 'color' || cfg.mode === 'line' ? 'bonnes' : 'cases'}</small>
            </div>
          )}
          <div class="spacer" />
          {combo >= 2 && <span class="chip chip-gold co-combo num" key={`c${combo}`}>×{combo}</span>}
          {!cfg.noTimer && <span class="co-clock num" aria-hidden="true">{Math.ceil(left / 1000)}</span>}
        </div>
        {cfg.noTimer ? (
          <div class="co-timebar nt" aria-hidden="true"><i style={{ transform: `scaleX(${frac})` }} /></div>
        ) : (
          <div class={`co-timebar${left < 10000 && phase === 'play' ? ' low' : ''}`} aria-hidden="true">
            <i style={{ transform: `scaleX(${frac})` }} />
            {penalty > 0 && <span class="plus-one co-penalty" key={penalty}>−3 s</span>}
          </div>
        )}
        <div class="game-panel">
          <div class={`co-target${cfg.mode === 'line' ? ' co-target-line' : ''}${cfg.mode === 'name' ? ' co-target-q' : ''}`}>
            <div class="co-big num" key={target.sq + (target.line?.v ?? '') + phase}>{phase === 'count' ? MODE_LABEL[cfg.mode] : prompt}</div>
            <div class="co-next">
              {sideNote && phase === 'play' ? <b>{sideNote}</b> : null}
              {sideNote && nextPrompt && phase === 'play' ? ' · ' : null}
              {nextPrompt && phase === 'play' ? <>ensuite : {nextPrompt}</> : phase === 'count' ? configLabel(cfg) : ' '}
            </div>
            <p class="sr-only" aria-live="assertive">{phase === 'play' ? say : ''}</p>
          </div>
          {cfg.mode === 'name' && phase === 'play' && (cfg.answer === 'choices' ? (
            <div class="co-choices">
              {choices.map((c, i) => {
                const st = feedback && (c === target.sq ? 'ok' : c === feedback.given ? 'bad' : '');
                return (
                  <button key={c} class={`btn co-choice${st ? ' is-' + st : ''}`} onClick={() => answer(c)} aria-label={`${c}${st === 'ok' ? ', bonne réponse' : st === 'bad' ? ', faux' : ''}`}>
                    <kbd class="only-desktop">{i + 1}</kbd>{c}{st === 'ok' ? ' ✓' : st === 'bad' ? ' ✗' : ''}
                  </button>
                );
              })}
            </div>
          ) : (
            <div class="co-pad" role="group" aria-label="Pavé : une colonne puis une rangée">
              <div class="co-pad-shown num" aria-hidden="true">{pad || '_'} {feedback ? (feedback.ok ? '✓' : `✗ ${target.sq}`) : '_'}</div>
              <div class="co-pad-row">{[...FILES].map((f) => <button key={f} class="btn" aria-pressed={pad === f} onClick={() => setPad(f)}>{f}</button>)}</div>
              <div class="co-pad-row">{[1, 2, 3, 4, 5, 6, 7, 8].map((r) => <button key={r} class="btn" disabled={!pad} onClick={() => answer(pad + r)}>{r}</button>)}</div>
            </div>
          ))}
          {cfg.mode === 'color' && phase === 'play' && (
            <div class="co-colors">
              {(['light', 'dark'] as const).map((c) => {
                const st = feedback && ((c === 'light') === isLight(target.sq) ? 'ok' : c === feedback.given ? 'bad' : '');
                return (
                  <button key={c} class={`btn btn-lg co-color co-color-${c}${st ? ' is-' + st : ''}`} onClick={() => answer(c)}>
                    <span aria-hidden="true">{c === 'light' ? '○' : '●'}</span>{c === 'light' ? 'Blanche' : 'Noire'}{st === 'ok' ? ' ✓' : st === 'bad' ? ' ✗' : ''}
                  </button>
                );
              })}
            </div>
          )}
          <div class="statbar only-desktop">
            <div class="diff"><small>Erreurs</small><b class="num">{errors}</b></div>
            <div class="sep" />
            <div class="diff"><small>Meilleure série</small><b class="num">{series}</b></div>
            <div class="sep" />
            <div class="diff"><small>{daily ? 'Défi du jour' : 'Record'}</small><b class="num">{best0 === undefined ? '—' : cfg.noTimer ? clock(best0) : best0}</b></div>
          </div>
          <div class="kbd-hint only-desktop">
            {cfg.mode === 'find' || cfg.mode === 'line' ? <>Flèches + <kbd>Entrée</kbd> au clavier</> : cfg.mode === 'name' ? <>Tape la colonne puis la rangée{cfg.answer === 'choices' ? <>, ou <kbd>1</kbd>–<kbd>4</kbd></> : null}</> : <><kbd>C</kbd> blanche · <kbd>S</kbd> noire</>}
            {!cfg.noTimer && !cfg.sudden ? ' · une erreur coûte 3 s' : cfg.sudden ? ' · une erreur et c’est fini' : ''}
          </div>
        </div>
      </div>
      {phase === 'over' && result && (
        <EndModal
          cfg={cfg} daily={daily} ranked={ranked} score={score} series={series} errors={errors} pool={!!pool}
          result={result} rts={rts.current} misses={misses.current} missBySq={missBySq.current}
          side={cfg.side === 'b' ? 'b' : 'w'} day={day}
          onAgain={onAgain}
        />
      )}
    </div>
  );
}

function EndModal(p: {
  cfg: RunConfig; daily: boolean; ranked: boolean; score: number; series: number; errors: number; pool: boolean;
  result: { value: number; record: boolean; first: boolean };
  rts: number[]; misses: Miss[]; missBySq: Record<string, number>; side: Side; day: string; onAgain: (pool?: string[]) => void;
}) {
  const { cfg, score } = p;
  const shown = useCountUp(score, Math.min(1200, 300 + score * 40));
  const nt = cfg.noTimer;
  const finished = !nt || score >= NO_TIMER_TARGET;
  const { record, first, value } = p.result;
  const med = median(p.rts);
  const note = cfg.mode === 'find' || cfg.mode === 'name' ? confusion(p.misses) : null;
  const weakNow = Object.keys(p.missBySq);
  const weak = weakSquares(stats.value.coords.sq, p.side);
  const canWeak = cfg.mode === 'find' || cfg.mode === 'name';
  const weakPool = [...new Set([...weakNow, ...weak])].slice(0, 12);
  const title = record ? 'Nouveau record !' : first ? 'Premier record !' : score === 0 ? 'On remet ça ?' : cfg.sudden && p.errors ? 'Mort subite' : nt ? 'Mission accomplie' : 'Temps écoulé';
  const share = async () => {
    const [, m, d] = p.day.split('-');
    const text = `Le Juste Coup · Défi du ${d}/${m} · ${score} cases en 60 s (${configLabel(DAILY)}). Fais mieux : ${location.origin}/coords/play?daily`;
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast({ text: 'Copié ! Colle-le à tes amis.', icon: '📋' }); }
    } catch { /* cancelled */ }
  };
  return (
    <div class="overlay" role="dialog" aria-modal="true" aria-label="Fin de la partie">
      <div class="modal co-end">
        {record || first ? <span class="record-ribbon">🏆 {record ? 'Nouveau record' : 'Premier record'}</span> : <span class="chip">{p.daily ? `Défi du jour${p.ranked ? '' : ' · non classé'}` : p.pool ? `${MODE_LABEL[cfg.mode]} · entraînement ciblé` : MODE_LABEL[cfg.mode]}</span>}
        <div class={`big-score num${record ? ' gold' : ''}`}>{nt && finished ? clock(value) : shown}</div>
        <h2>{title}</h2>
        <p class="muted co-end-ctx">{nt && finished ? `${NO_TIMER_TARGET} cases` : `${score} ${cfg.mode === 'find' || cfg.mode === 'name' ? 'cases' : 'bonnes réponses'}`} · {configLabel(cfg)}{p.pool ? ' · hors record' : ''}</p>
        <div class="end-stats">
          <div><b class="num">{med ? secs(med) : '—'}</b><small>Temps médian par réponse</small></div>
          <div><b class="num">{p.series}</b><small>Meilleure série</small></div>
          <div><b class="num">{p.errors}</b><small>Erreur{p.errors > 1 ? 's' : ''}</small></div>
        </div>
        {canWeak && p.errors > 0 && <CoordHeat counts={p.missBySq} orientation={p.side} label="Cases ratées" />}
        {canWeak && <p class="co-note">{note ?? (p.errors ? 'Aucune confusion récurrente.' : 'Aucune erreur, bravo !')}</p>}
        <div class="modal-actions">
          <button class="btn btn-primary btn-lg btn-block" onClick={() => p.onAgain()} autoFocus><IconReplay />Rejouer</button>
          {canWeak && !p.daily && (
            <button class="btn btn-block" disabled={weakPool.length < 3} title={weakPool.length < 3 ? 'Pas assez d’erreurs pour cibler tes cases faibles' : undefined} onClick={() => p.onAgain(weakPool)}>
              Rejouer sur mes cases faibles
            </button>
          )}
          {p.daily
            ? <button class="btn btn-blue btn-block" onClick={share}><IconShare />Défier mes amis</button>
            : <button class="btn btn-blue btn-block" onClick={() => navigate('/coords/play?daily')}>Défi du jour</button>}
          <button class="btn btn-ghost btn-block" onClick={() => navigate('/coords')}>Retour</button>
        </div>
      </div>
    </div>
  );
}
