import { DAILY_GOAL, dayStreak, stats, todayCount, streakLevel } from '../lib/store';
import { IconBolt, IconChevron, IconFlame } from '../components/Icons';
import { Brand } from '../components/Shell';

export function Home() {
  const s = stats.value;
  const today = todayCount.value;
  const pct = Math.min(1, today / DAILY_GOAL);
  const r = 34, C = 2 * Math.PI * r;
  const flame = dayStreak.value;
  const lvl = streakLevel.value;
  return (
    <div class="page">
      <div class="page-head mobile-brand"><Brand /></div>
      <section class="hero">
        <div class="hero-piece" />
        <span class="chip" style={{ background: 'rgb(255 255 255 / .12)', color: '#fff' }}><IconBolt />Mode principal</span>
        <h2 style={{ marginTop: '12px' }}>Streak de puzzles</h2>
        <p>Des puzzles de plus en plus durs. Trois vies. Jusqu’où iras-tu ?</p>
        <div class="hero-stats">
          <div class="hero-stat"><b class="num">{s.streakBest}</b><small>Record</small></div>
          <div class="hero-stat"><b class="num">{lvl ?? '—'}</b><small>Niveau</small></div>
          <div class="hero-stat"><b class="num">{s.runs.length}</b><small>Parties</small></div>
        </div>
        <a class="btn btn-primary btn-lg" href="/streak" style={{ minWidth: '220px' }}>Lancer une streak</a>
      </section>

      <div class="home-grid">
        <div class="card goal">
          <div class="ring" aria-label={`${today} puzzles sur ${DAILY_GOAL} aujourd’hui`}>
            <svg viewBox="0 0 80 80">
              <circle class="bg" cx="40" cy="40" r={r} />
              <circle class={`fg${pct >= 1 ? ' done' : ''}`} cx="40" cy="40" r={r} stroke-dasharray={C} stroke-dashoffset={C * (1 - pct)} />
            </svg>
            <div class="ring-label num"><span>{Math.min(today, DAILY_GOAL)}<span class="muted" style={{ fontSize: '12px' }}>/{DAILY_GOAL}</span></span></div>
          </div>
          <div style={{ flex: 1 }}>
            <h3 style={{ fontSize: '16px' }}>Objectif du jour</h3>
            <p class="muted" style={{ margin: '2px 0 8px', fontSize: '13px' }}>
              {pct >= 1 ? 'Objectif atteint, bravo !' : `Encore ${DAILY_GOAL - today} puzzle${DAILY_GOAL - today > 1 ? 's' : ''} pour garder ta flamme.`}
            </p>
            <span class={`flame${flame > 0 ? ' lit' : ''}`}><IconFlame /><span class="num">{flame}</span><small class="muted" style={{ fontSize: '13px', fontWeight: 600 }}>jour{flame > 1 ? 's' : ''}</small></span>
          </div>
        </div>

        <a class="card link-card" href="/themes">
          <div class="ico"><span class="wN" /></div>
          <div>
            <h3>Entraînement par thème</h3>
            <p>Fourchettes, clouages, mats… à ton niveau ({Math.round(s.glicko.rating)}).</p>
          </div>
          <IconChevron />
        </a>

        <a class="card link-card" href="/review">
          <div class="ico"><span class="bQ" /></div>
          <div>
            <h3>Revoir mes erreurs</h3>
            <p>{s.missed.length ? `${s.missed.length} puzzle${s.missed.length > 1 ? 's' : ''} à retravailler` : 'Aucune erreur en attente'}</p>
          </div>
          <IconChevron />
        </a>

        <a class="card link-card" href="/profile">
          <div class="ico"><span class="wK" /></div>
          <div>
            <h3>Ma progression</h3>
            <p>{s.totalSolved} puzzles résolus · {Object.keys(s.badges).length} badge{Object.keys(s.badges).length > 1 ? 's' : ''}</p>
          </div>
          <IconChevron />
        </a>
      </div>
    </div>
  );
}
