import { flame, flameLit, stats } from '../lib/store';
import { BADGES, BADGE_GROUPS } from '../lib/badges';
import { Friends } from '../components/Friends';
import { TAG_LABELS, MOTIF_PRIORITY, mainTheme } from '../lib/categories';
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
  const motifs = new Set(MOTIF_PRIORITY);
  const themes = Object.entries(s.themeStats)
    .filter(([t]) => motifs.has(t) && TAG_LABELS[t])
    .map(([t, v]) => ({ t, n: v.n, pct: v.wt ? Math.round((v.ws / v.wt) * 100) : 0 }))
    .sort((a, b) => (b.n >= 20 ? 1 : 0) - (a.n >= 20 ? 1 : 0) || b.pct - a.pct || b.n - a.n);
  const reliable = themes.filter((x) => x.n >= 20);
  const strong = reliable.slice(0, 5);
  const weak = [...reliable].sort((a, b) => a.pct - b.pct).slice(0, 5);
  const inProgress = themes.filter((x) => x.n < 20).sort((a, b) => b.n - a.n).slice(0, 8);
  return (
    <div class="page">
      <div class="page-head"><h1>Ma progression</h1></div>
      <div class="kpis">
        <div class="kpi"><small>Rating tactique</small><b class="num">{rating}{provisional && <small class="prov" title="Provisoire">?</small>}</b><span>{provisional ? 'Provisoire, joue des thèmes' : `± ${Math.round(s.glicko.rd * 2)}`}</span></div>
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
        {reliable.length === 0 && inProgress.length === 0 && <p class="muted" style={{ margin: 0 }}>Pas encore de données. Chaque thème s’affiche de façon fiable après 20 essais.</p>}
        {strong.length > 0 && <>
          <div class="muted" style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase' }}>Points forts</div>
          {strong.map((x) => <Row key={'s' + x.t} {...x} />)}
        </>}
        {weak.length > 0 && reliable.length > 5 && <>
          <div class="muted" style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', marginTop: '14px' }}>À travailler</div>
          {weak.map((x) => <Row key={'w' + x.t} {...x} />)}
        </>}
        {inProgress.length > 0 && <>
          <div class="muted" style={{ fontSize: '12px', fontWeight: 700, textTransform: 'uppercase', marginTop: reliable.length ? '14px' : 0 }}>En cours d’évaluation</div>
          {inProgress.map((x) => (
            <div class="strength-row" key={'p' + x.t}>
              <span>{TAG_LABELS[x.t]}</span>
              <div class="bar"><i style={{ width: `${(x.n / 20) * 100}%`, background: 'var(--surface-3)' }} /></div>
              <span class="pct muted num">{x.n}/20</span>
            </div>
          ))}
        </>}
      </div>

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
            <span class="chip">{h.mode === 'streak' ? 'Streak' : h.mode === 'theme' ? 'Thème' : 'Révision'}</span>
            <span class="num muted" style={{ width: '44px', textAlign: 'right' }}>{h.rating}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const BOARD_LABEL: Record<string, string> = { neon: 'Néon', inferno: 'Brasier', gold: 'Or' };

function Row({ t, pct, n }: { t: string; pct: number; n: number }) {
  const color = pct >= 70 ? 'var(--green)' : pct >= 45 ? 'var(--gold)' : 'var(--red)';
  return (
    <div class="strength-row" title={`${n} essais`}>
      <span>{TAG_LABELS[t]}</span>
      <div class="bar"><i style={{ width: `${pct}%`, background: color }} /></div>
      <span class="pct num">{pct} %</span>
    </div>
  );
}
