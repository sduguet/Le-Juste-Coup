import { useState } from 'preact/hooks';
import { CoordHeat } from '../components/CoordHeat';
import { huntBest, SQUARES, sideMedian, slowestSquares, type Side } from '../lib/coords';
import { flame, flameLit, stats } from '../lib/store';
import { BADGES, BADGE_GROUPS } from '../lib/badges';
import { Friends } from '../components/Friends';
import { TAG_LABELS, MOTIF_PRIORITY, mainTheme, categoryOfMotif } from '../lib/categories';
import { decay, EVAL_ATTEMPTS, perfLabel, perfScore, reliable as isReliable } from '../lib/perf';
import { allEntries, journalRev, median, medianTime, trend30 } from '../lib/journal';
import { navigate } from '../lib/router';
import { Check, Cross } from '../components/Icons';
import { ChessComProfile } from '../components/Account';

function Spark({ data }: { data: number[] }) {
  if (data.length < 2) return <p class="muted" style={{ fontSize: '14px' }}>Joue quelques puzzles de thèmes pour voir ta courbe.</p>;
  const W = 600, H = 120, pad = 8;
  const min = Math.min(...data) - 10, max = Math.max(...data) + 10;
  const x = (i: number) => pad + (i / (data.length - 1)) * (W - pad * 2);
  const y = (v: number) => H - pad - ((v - min) / (max - min || 1)) * (H - pad * 2);
  const line = data.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const area = `${line}L${x(data.length - 1)},${H}L${x(0)},${H}Z`;
  return (
    <svg class="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Rating de ${data[0]} à ${data[data.length - 1]}`}>
      <path class="area" d={area} />
      <path class="line" d={line} vector-effect="non-scaling-stroke" />
    </svg>
  );
}

export function Profile() {
  const s = stats.value;
  const rating = Math.round(s.glicko.rating);
  const provisional = s.glicko.rd > 120;
  const rate = s.totalAttempts ? Math.round((s.totalSolved / s.totalAttempts) * 100) : 0;
  // conclave idea 9: observed − expected per motif (time-decayed, hinted attempts left out), with a 30-day trend
  void journalRev.value;
  const nowS = Date.now() / 1000;
  const perf = s.themePerf ?? {};
  const motifRows = MOTIF_PRIORITY.filter((t) => TAG_LABELS[t] && perf[t]).map((t) => ({
    t, score: perfScore(perf[t]) ?? 0, ok: isReliable(perf[t]), w: decay(perf[t], nowS).w, n: perf[t].n, trend: trend30(t), time: medianTime(t),
  }));
  const reliable = motifRows.filter((x) => x.ok);
  const strong = [...reliable].filter((x) => x.score >= 0).sort((a, b) => b.score - a.score).slice(0, 5);
  const weak = [...reliable].filter((x) => x.score < 0).sort((a, b) => a.score - b.score).slice(0, 5);
  const inProgress = motifRows.filter((x) => !x.ok).sort((a, b) => b.n - a.n || b.w - a.w).slice(0, 8);
  // conclave idea 2: "right but slow", motifs solved well but much slower than usual
  const overall = medianTime();
  const slow = overall ? reliable.filter((x) => x.score >= -0.05 && x.time && x.time > overall * 1.5).sort((a, b) => (b.time ?? 0) - (a.time ?? 0)).slice(0, 4) : [];
  // conclave idea 18: warm-up speed (automatismes), last 30 days vs the 30 before
  const ent = allEntries();
  const warm = (from: number, to: number) => median(ent.filter((e) => e.m === 'w' && e.o === 1 && e.a >= from && e.a < to).map((e) => e.t));
  const warmNow = warm(nowS - 30 * 86400, nowS + 1);
  const warmBefore = warm(nowS - 60 * 86400, nowS - 30 * 86400);
  return (
    <div class="page">
      <div class="page-head"><h1>Ma progression</h1></div>
      <div class="kpis">
        <div class="kpi"><small>Rating tactique</small><b class="num">{rating}{provisional && <small class="prov" title="Provisoire">?</small>}</b><span>{provisional ? 'Provisoire : joue ta séance' : `± ${Math.round(s.glicko.rd * 2)}`}</span></div>
        <div class="kpi kpi-defense"><small>Rating défense</small><b class="num">{s.defense.played ? Math.round(s.defense.glicko.rating) : '—'}</b><span>{s.defense.saves} partie{s.defense.saves > 1 ? 's' : ''} sauvée{s.defense.saves > 1 ? 's' : ''}</span></div>
        <div class="kpi"><small>Record streak</small><b class="num">{s.streakBest}</b><span>{s.runs.length} partie{s.runs.length > 1 ? 's' : ''}</span></div>
        <div class="kpi"><small>Résolus</small><b class="num">{s.totalSolved}</b><span>{rate} % de réussite</span></div>
        <div class="kpi" id="flame"><small>Flamme</small><b class="num">{flame.value} 🔥</b>{flameLit.value || !flame.value ? <span>record {Math.max(s.flameBest, flame.value)} j</span> : <span class="flame-wait">à garder avant 2 h</span>}</div>
      </div>

      <h2 class="section-title">Chess.com</h2>
      <ChessComProfile />

      <h2 class="section-title">Amis</h2>
      <Friends />

      <h2 class="section-title">Courbe du rating</h2>
      <div class="card"><Spark data={s.ratingHistory.slice(-60).map((x) => x.r)} /></div>

      <h2 class="section-title">Forces et faiblesses</h2>
      <div class="card">
        <p class="muted perf-explain">Comparé à ce que ton classement prévoit sur chaque motif : <b>+10 %</b> veut dire 10 points de réussite au-dessus de l’attendu. Les résultats récents comptent plus.</p>
        {motifRows.length === 0 && <p class="muted" style={{ margin: 0 }}>Pas encore de données. Un motif devient fiable après une dizaine d’essais récents.</p>}
        {strong.length > 0 && <>
          <div class="perf-head">Points forts</div>
          {strong.map((x) => <PerfRow key={'s' + x.t} {...x} />)}
        </>}
        {weak.length > 0 && <>
          <div class="perf-head" style={{ marginTop: '14px' }}>À travailler <small class="muted">· touche une ligne pour t’entraîner</small></div>
          {weak.map((x) => <PerfRow key={'w' + x.t} {...x} />)}
        </>}
        {inProgress.length > 0 && <>
          <div class="perf-head" style={{ marginTop: reliable.length ? '14px' : 0 }}>En cours d’évaluation</div>
          {inProgress.map((x) => (
            <div class="strength-row" key={'p' + x.t}>
              <span>{TAG_LABELS[x.t]}</span>
              <div class="bar eval-bar" role="progressbar" aria-valuemin={0} aria-valuemax={EVAL_ATTEMPTS} aria-valuenow={Math.min(x.n, EVAL_ATTEMPTS)} aria-label={`${Math.min(x.n, EVAL_ATTEMPTS)} problèmes sur ${EVAL_ATTEMPTS}`}>
                <i style={{ width: `${(Math.min(x.n, EVAL_ATTEMPTS) / EVAL_ATTEMPTS) * 100}%` }} />
              </div>
              <span class="pct muted num">{Math.min(x.n, EVAL_ATTEMPTS)}/{EVAL_ATTEMPTS}</span>
            </div>
          ))}
        </>}
      </div>

      <h2 class="section-title">Vitesse</h2>
      <div class="card speed-card">
        <div class="kpis kpis-sm">
          <div class="kpi"><small>Temps médian</small><b class="num">{fmtS(overall)}</b><span>puzzles réussis du 1er coup</span></div>
          <div class="kpi"><small>Automatismes</small><b class="num">{fmtS(warmNow)}</b><span>{warmNow && warmBefore ? `${warmNow <= warmBefore ? '−' : '+'}${fmtS(Math.abs(warmNow - warmBefore))} en 30 jours` : 'échauffement des séances'}</span></div>
        </div>
        {slow.length > 0 && <>
          <div class="perf-head" style={{ marginTop: '12px' }}>Juste, mais lent</div>
          <p class="muted" style={{ margin: '2px 0 8px', fontSize: '14px' }}>Tu trouves, mais tu prends bien plus de temps que d’habitude. En partie, c’est là que la pendule fait mal.</p>
          <div class="missed-themes" style={{ justifyContent: 'flex-start' }}>
            {slow.map((x) => <a key={x.t} class="chip chip-gold" href={`/themes/${categoryOfMotif(x.t) ?? ''}`}>{TAG_LABELS[x.t]} · {fmtS(x.time)}</a>)}
          </div>
        </>}
        {!overall && <p class="muted" style={{ margin: '10px 0 0', fontSize: '14px' }}>Tes temps s’affichent après quelques puzzles.</p>}
      </div>

      <CoordsProgress />

      <h2 class="section-title">Trophées <span class="muted num" style={{ fontSize: '.7em' }}>{Object.keys(BADGES).filter((id) => s.badges[id]).length}/{Object.keys(BADGES).length}</span></h2>
      {BADGE_GROUPS.map((g) => {
        const list = Object.entries(BADGES).filter(([, b]) => b.group === g.id);
        const got = list.filter(([id]) => s.badges[id]).length;
        return (
        <div key={g.id} class="badge-group">
          <div class="badge-group-title">{g.name}<span class={`num${got === list.length ? ' full' : ''}`}>{got}/{list.length}</span></div>
          <div class="badges">
            {list.map(([id, b]) => {
              const owned = !!s.badges[id];
              const p = !owned && b.progress ? b.progress(s) : null;
              return (
                <div key={id} class={`badge-card${owned ? '' : ' locked'}`} title={b.desc}>
                  <div class="b-ico">{b.icon}</div>
                  <div class="b-body">
                    <b>{b.name}</b><small>{b.desc}</small>
                    {b.reward && <small class={`b-reward${owned ? ' on' : ''}`} title={owned ? 'Échiquier débloqué (Réglages)' : 'Récompense de ce badge'}>🎁 Échiquier {BOARD_LABEL[b.reward]}</small>}
                    {p && p[0] > 0 && (
                      <div class="b-prog">
                        <div class="bar b-progress" aria-label={`${p[0]} sur ${p[1]}`}><i style={{ width: `${Math.max(4, (p[0] / p[1]) * 100)}%` }} /></div>
                        <small class="num b-count">{p[0]}/{p[1]}</small>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        );
      })}

      <h2 class="section-title">Historique</h2>
      <div class="card hist">
        {s.history.length === 0 && <p class="muted" style={{ margin: 0 }}>Aucun puzzle joué pour l’instant.</p>}
        {s.history.slice(0, 25).map((h) => (
          <div class="hist-row" key={h.id + h.at}>
            <span class={h.ok ? 'ok' : 'ko'}>{h.ok ? <Check /> : <Cross />}</span>
            <span style={{ flex: 1 }}>{TAG_LABELS[mainTheme(h.themes)] ?? 'Puzzle'}</span>
            <span class="chip">{MODE_LABEL[h.mode] ?? 'Puzzle'}</span>
            <span class="num muted" style={{ width: '44px', textAlign: 'right' }}>{h.rating}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const MODE_LABEL: Record<string, string> = { streak: 'Streak', theme: 'Thème', review: 'Démons', learn: 'Apprendre', session: 'Séance', opening: 'Ouverture', warmup: 'Échauffement', games: 'Mes parties' };
const BOARD_LABEL: Record<string, string> = { neon: 'Néon', inferno: 'Brasier', gold: 'Or' };

const fmtS = (ms: number | null | undefined) => (ms == null ? '—' : ms < 60_000 ? `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0).replace('.', ',')} s` : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)}`);

function PerfRow({ t, score, trend, time }: { t: string; score: number; trend: number | null; time: number | null }) {
  const color = score >= 0.05 ? 'var(--green)' : score > -0.05 ? 'var(--gold)' : 'var(--red)';
  const cat = categoryOfMotif(t);
  const w = Math.min(50, Math.abs(score) * 100);
  return (
    <button class="strength-row perf-row" onClick={() => cat && navigate(`/themes/${cat}`)} disabled={!cat} title={cat ? 'S’entraîner sur ce motif' : undefined}>
      <span>{TAG_LABELS[t]}</span>
      <div class="bar diverge" aria-hidden="true"><i style={{ width: `${w}%`, background: color, [score >= 0 ? 'left' : 'right']: '50%' }} /></div>
      <span class="pct num">{perfLabel(score)}</span>
      <span class={`trend num${trend === null ? ' none' : trend >= 0.03 ? ' up' : trend <= -0.03 ? ' down' : ''}`} title={trend === null ? 'Pas assez de données sur 90 jours' : 'Évolution sur 30 jours'}>
        {trend === null ? '' : trend >= 0.03 ? '▲' : trend <= -0.03 ? '▼' : '='}
      </span>
      <span class="time muted num">{time ? fmtS(time) : ''}</span>
    </button>
  );
}

/** « Coordonnées »: records by side, mistakes per square, the slowest squares to replay. */
function CoordsProgress() {
  const c = stats.value.coords;
  const [side, setSide] = useState<Side>(() => (Object.keys(c.sq).filter((k) => k[0] === 'b').length > Object.keys(c.sq).filter((k) => k[0] === 'w').length ? 'b' : 'w'));
  if (!c.runs.length) return null;
  const rec = (sd: Side) => huntBest(c.best, (k) => k.startsWith(`find|${sd}|`));
  const counts = Object.fromEntries(SQUARES.map((q) => { const st = c.sq[side + q]; return [q, st ? st.n - st.ok : 0]; }));
  const slow = slowestSquares(c.sq, side);
  const med = sideMedian(c.sq, side);
  return (
    <>
      <h2 class="section-title">Coordonnées</h2>
      <div class="card co-progress">
        <div class="kpis kpis-sm">
          <div class="kpi"><small>Record Blancs</small><b class="num">{rec('w') || '—'}</b><span>cases en 60 s</span></div>
          <div class="kpi"><small>Record Noirs</small><b class="num">{rec('b') || '—'}</b><span>cases en 60 s</span></div>
          <div class="kpi"><small>Temps médian</small><b class="num">{med ? `${(med / 1000).toFixed(1).replace('.', ',')} s` : '—'}</b><span>par case, côté {side === 'w' ? 'Blancs' : 'Noirs'}</span></div>
        </div>
        <div class="seg seg-sm co-side" role="group" aria-label="Côté">
          <button aria-pressed={side === 'w'} onClick={() => setSide('w')}>Blancs</button>
          <button aria-pressed={side === 'b'} onClick={() => setSide('b')}>Noirs</button>
        </div>
        <CoordHeat counts={counts} orientation={side} label={`Erreurs par case, côté ${side === 'w' ? 'Blancs' : 'Noirs'}`} />
        {slow.length > 0 && <>
          <div class="perf-head">Les 5 cases les plus lentes</div>
          <div class="missed-themes" style={{ justifyContent: 'flex-start' }}>
            {slow.map((x) => <a key={x.q} class="chip chip-gold" href={`/coords/play?mode=find&side=${side}&focus=${slow.map((y) => y.q).join(',')}`}>{x.q} · {(x.ms / 1000).toFixed(1).replace('.', ',')} s</a>)}
          </div>
          <a class="btn btn-blue" style={{ marginTop: '10px' }} href={`/coords/play?mode=find&side=${side}&focus=${slow.map((y) => y.q).join(',')}`}>Rejouer sur ces cases</a>
        </>}
      </div>
    </>
  );
}
