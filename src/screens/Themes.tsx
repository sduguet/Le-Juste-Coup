import { CATEGORIES, FAMILIES } from '../lib/categories';
import { stats } from '../lib/store';
import { useEffect, useState } from 'preact/hooks';
import { loadManifest } from '../lib/puzzles';
import { Mascot } from '../components/Mascot';

const FAMILY_LABEL: Record<string, string> = { mates: 'Mat', tactics: 'Tactique', endgames: 'Finale' };

export function Themes() {
  const prog = stats.value.catProgress;
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  useEffect(() => { loadManifest().then((m) => setCounts(m.categories)).catch(() => {}); }, []);
  return (
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Tactiques</h1>
          <p class="muted" style={{ margin: '8px 0 0' }}>Puzzles choisis autour de ton niveau : <b class="num">{Math.round(stats.value.glicko.rating)}</b></p>
        </div>
      </div>
      {FAMILIES.map((f) => (
        <section class="family" key={f.id} data-family={f.id}>
          <h2>{f.name}</h2>
          <div class="theme-grid">
            {CATEGORIES.filter((c) => c.family === f.id && (!counts || (counts[c.id] ?? 0) > 0)).map((c, i) => {
              const p = prog[c.id];
              const goal = 25;
              const solved = p?.solved ?? 0;
              const rate = p && p.attempts ? Math.round((p.solved / p.attempts) * 100) : null;
              return (
                <a key={c.id} class="theme-card cren cren-sm deal" href={`/themes/${c.id}`} style={{ '--i': Math.min(i, 8) } as any}>
                  <div class="tc-ico"><Mascot theme={c.id} size={76} /></div>
                  {f.id !== 'mates' && <span class="overline">{FAMILY_LABEL[f.id]}</span>}
                  <h3 class="ribbon">{c.name}</h3>
                  <p>{c.desc}</p>
                  <div class="bar"><i style={{ width: `${Math.min(100, (solved / goal) * 100)}%` }} /></div>
                  <div class="tc-foot">
                    <span>{solved >= goal ? '✓ Maîtrisé' : `${solved} / ${goal} résolus`}</span>
                    <span>{rate !== null ? `${rate} % réussite` : 'Nouveau'}</span>
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
