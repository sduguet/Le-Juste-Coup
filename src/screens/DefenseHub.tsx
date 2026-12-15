import { stats } from '../lib/store';
import { Mascot } from '../components/Mascot';
import { IconBack, IconChevron } from '../components/Icons';
import { navigate } from '../lib/router';

const CARDS: { href: string; theme: string; title: string; desc: (s: typeof stats.value) => string }[] = [
  {
    href: '/defense/play', theme: 'defense', title: 'Défends-toi',
    desc: (s) => `Trouve le SEUL coup qui sauve la partie. ${s.defense.saves ? `${s.defense.saves} parties sauvées.` : 'Classement à part.'}`,
  },
  {
    href: '/defense/survival', theme: 'defensiveMove', title: 'Survie',
    desc: (s) => `Trois boucliers. Combien de parties sauves ?${s.defense.survivalBest ? ` Record ${s.defense.survivalBest}.` : ''}`,
  },
  { href: '/defense/threat', theme: 'exposedKing', title: 'Quelle est la menace ?', desc: () => 'Repère le danger en deux touchers. 20 positions.' },
  { href: '/defense/candidates', theme: 'quietMove', title: 'Les trois candidats', desc: () => 'Trois coups. Un seul tient. Pourquoi les autres perdent ?' },
];

/** Hub « Défense » (conclave « La seule défense qui tienne »): four ways to train the defence. */
export function DefenseHub() {
  const s = stats.value;
  const d = s.defense;
  return (
    <div class="page df-hub">
      <div class="page-head">
        <button class="icon-btn" aria-label="Retour" onClick={() => navigate('/')}><IconBack /></button>
        <div>
          <h1>Défense</h1>
          <p class="muted" style={{ margin: '6px 0 0' }}>Ici, pas de combinaison gagnante : la seule ligne qui tient.</p>
        </div>
      </div>
      <div class="kpis df-kpis">
        <div class="kpi"><small>Rating défense</small><b class="num">{d.played ? Math.round(d.glicko.rating) : '—'}</b></div>
        <div class="kpi"><small>Mats évités</small><b class="num">{d.matesAvoided}</b></div>
        <div class="kpi"><small>Sang-froid</small><b class="num">{d.cleanBest}</b></div>
      </div>
      <section class="family" data-family="defense">
        <div class="home-grid df-grid">
          {CARDS.map((c, i) => (
            <a key={c.href} class="cren cren-sm link-card deal" style={{ '--i': i + 1 } as any} href={c.href}>
              <div class="ico"><Mascot theme={c.theme} size={54} disc={false} /></div>
              <div><h3>{c.title}</h3><p>{c.desc(s)}</p></div>
              <IconChevron />
            </a>
          ))}
        </div>
      </section>
      {d.asked > 0 && <p class="muted df-foot">Menaces repérées : <b class="num">{d.seen}</b> sur <b class="num">{d.asked}</b>.</p>}
    </div>
  );
}
