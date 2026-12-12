import { DAILY_GOAL, dueReviews, flame as flameSig, flameLit, stats, todayCount, streakLevel } from '../lib/store';
import { RemindOptIn } from '../components/Reminders';
import { FlameChip } from '../components/Rewards';
import { IconBolt, IconChevron, IconFlame } from '../components/Icons';
import { Brand } from '../components/Shell';
import { Mascot } from '../components/Mascot';

export function Home() {
  const s = stats.value;
  const today = todayCount.value;
  const pct = Math.min(1, today / DAILY_GOAL);
  const r = 34, C = 2 * Math.PI * r;
  const flame = flameSig.value;
  const lit = flameLit.value;
  const lvl = streakLevel.value;
  const due = dueReviews.value.length;
  return (
    <div class="page">
      <div class="page-head mobile-brand"><Brand /><FlameChip /></div>
      {due > 0 && (
        <a class="due-banner demon-banner deal" href="/review">
          <span class="due-count num">{due}</span>
          <span class="due-text">
            <b>{due > 1 ? `${due} vieux démons à affronter` : '1 vieux démon à affronter'}</b>
            <small>Les puzzles qui t’ont battu reviennent · environ {Math.max(1, Math.round(due * 0.6))} min</small>
          </span>
          <IconChevron />
        </a>
      )}
      <RemindOptIn />
      <section class="hero">
        <div class="hero-piece" aria-hidden="true"><Mascot theme="default" size={150} /></div>
        <span class="chip"><IconBolt />Mode principal</span>
        <div style={{ marginTop: '14px' }}><span class="wobble"><h2>Streak de<br />puzzles</h2></span></div>
        <span class="kicker">Jusqu’où iras-tu ?</span>
        <p>Des puzzles de plus en plus durs. Trois vies. Pas une de plus.</p>
        <div class="hero-stats">
          <div class="hero-stat"><b class="num">{s.streakBest}</b><small>Record</small></div>
          <div class="hero-stat"><b class="num">{lvl ?? '—'}</b><small>Niveau</small></div>
          <div class="hero-stat"><b class="num">{s.runs.length}</b><small>Parties</small></div>
        </div>
        <a class="btn btn-primary btn-lg" href="/streak" style={{ minWidth: '220px' }}>Lancer une streak</a>
      </section>

      <div class="home-grid">
        <div class="cren cren-sm goal deal" style={{ '--i': 1 } as any}>
          <div class="ring" aria-label={`${today} puzzles sur ${DAILY_GOAL} aujourd’hui`}>
            <svg viewBox="0 0 80 80">
              <circle class="bg" cx="40" cy="40" r={r} />
              <circle class={`fg${pct >= 1 ? ' done' : ''}`} cx="40" cy="40" r={r} stroke-dasharray={C} stroke-dashoffset={C * (1 - pct)} />
            </svg>
            <div class="ring-label num"><span>{Math.min(today, DAILY_GOAL)}<span class="muted" style={{ fontSize: '12px' }}>/{DAILY_GOAL}</span></span></div>
          </div>
          <div style={{ flex: 1 }}>
            <h3>Objectif du jour</h3>
            <p style={{ margin: '4px 0 8px', fontSize: '14.5px', fontWeight: 600 }}>
              {!lit
                ? flame > 0 ? 'Résous 1 puzzle avant 2 h pour garder ta flamme.' : 'Résous 1 puzzle pour allumer ta flamme.'
                : pct >= 1 ? 'Objectif atteint, bravo !' : `Flamme sauvée ! Encore ${DAILY_GOAL - today} puzzle${DAILY_GOAL - today > 1 ? 's' : ''} pour l’objectif.`}
            </p>
            <span class={`flame${flame > 0 ? ' lit' : ''}${flame > 0 && !lit ? ' waiting' : ''}`} title={lit ? 'Flamme du jour allumée' : 'Pas encore de puzzle résolu aujourd’hui'}>
              <IconFlame /><span class="num">{flame}</span><small class="muted" style={{ fontSize: '14px', fontWeight: 700, fontFamily: 'var(--font)', textTransform: 'uppercase', letterSpacing: '.06em' }}>jour{flame > 1 ? 's' : ''}</small>
              {flame > 0 && !lit && <small class="flame-tag">à garder aujourd’hui</small>}
            </span>
          </div>
        </div>

        <a class="cren cren-sm link-card deal" style={{ '--i': 2 } as any} href="/themes">
          <div class="ico"><Mascot theme="fork" size={54} disc={false} /></div>
          <div>
            <h3>Entraînement par thème</h3>
            <p>Fourchettes, clouages, mats… à ton niveau ({Math.round(s.glicko.rating)}).</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card demon-card deal" style={{ '--i': 3 } as any} href="/review">
          <div class="ico">{due > 0 && <span class="ico-badge num">{due}</span>}<Mascot theme="demons" size={54} disc={false} /></div>
          <div>
            <h3>Mes vieux démons</h3>
            <p>{due ? `${due} à affronter aujourd’hui` : s.missed.length ? `${s.missed.length} en sommeil · aucun ne rôde aujourd’hui` : 'Aucun démon pour l’instant'}</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card deal" style={{ '--i': 4 } as any} href="/profile">
          <div class="ico"><Mascot theme="promotion" size={54} disc={false} /></div>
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
