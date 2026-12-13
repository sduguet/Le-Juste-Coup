import { CATEGORIES, FAMILIES } from '../lib/categories';
import { stats } from '../lib/store';
import { useEffect, useState } from 'preact/hooks';
import { loadManifest } from '../lib/puzzles';
import { Mascot } from '../components/Mascot';
import { mastery, MASTERY_WINDOW } from '../lib/perf';
import { openingName } from '../lib/opening-names';
import { IconChevron } from '../components/Icons';

const FAMILY_LABEL: Record<string, string> = { mates: 'Mat', tactics: 'Tactique', endgames: 'Finale' };

export function Themes() {
  const s = stats.value;
  const prog = s.catProgress;
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [openings, setOpenings] = useState<Record<string, number> | null>(null);
  const [allOpenings, setAllOpenings] = useState(false);
  useEffect(() => { loadManifest().then((m) => { setCounts(m.categories); setOpenings(m.openings ?? null); }).catch(() => {}); }, []);
  const fams = openings ? Object.entries(openings).sort((a, b) => b[1] - a[1]) : [];
  const shownFams = allOpenings ? fams : fams.slice(0, 12);
  return (
    <div class="page">
      <div class="page-head">
        <div>
          <h1>Tactiques</h1>
          <p class="muted" style={{ margin: '8px 0 0' }}>Puzzles choisis autour de ton niveau : <b class="num">{Math.round(s.glicko.rating)}</b>. Dans chaque thème, le mode Apprendre propose des puzzles plus faciles.</p>
        </div>
      </div>
      {FAMILIES.map((f) => (
        <section class="family" key={f.id} data-family={f.id}>
          <h2>{f.name}</h2>
          <div class="theme-grid">
            {CATEGORIES.filter((c) => c.family === f.id && (!counts || (counts[c.id] ?? 0) > 0)).map((c, i) => {
              const p = prog[c.id];
              // conclave idea 9: mastered = about 70 % on the last 20 attempts at level
              const m = mastery(s.themePerf ?? {}, c.id);
              const rate = m.rate !== null ? Math.round(m.rate * 100) : null;
              return (
                <a key={c.id} class={`theme-card cren cren-sm deal${m.mastered ? ' mastered' : ''}`} href={`/themes/${c.id}`} style={{ '--i': Math.min(i, 8) } as any}>
                  <div class="tc-ico"><Mascot theme={c.id} size={76} /></div>
                  {f.id !== 'mates' && <span class="overline">{FAMILY_LABEL[f.id]}</span>}
                  <h3 class="ribbon">{c.name}</h3>
                  <p>{c.desc}</p>
                  <div class="bar" title={`${m.n} puzzles à ton niveau sur les ${MASTERY_WINDOW} retenus`}><i style={{ width: `${m.mastered ? 100 : Math.min(100, (m.n / MASTERY_WINDOW) * 100)}%` }} /></div>
                  <div class="tc-foot">
                    <span>{m.mastered ? '✓ Maîtrisé' : m.n >= MASTERY_WINDOW ? 'Objectif : 70 %' : `${m.n} / ${MASTERY_WINDOW} à ton niveau`}</span>
                    <span>{rate !== null ? `${rate} % réussite` : p?.attempts ? `${p.attempts} joués` : 'Nouveau'}</span>
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      ))}
      {fams.length > 0 && (
        <section class="family" id="ouvertures" data-family="openings">
          <h2>Par ouverture</h2>
          <p class="muted" style={{ margin: '-4px 0 12px' }}>Les puzzles tirés de parties qui ont commencé par ton ouverture : les pièges et les plans typiques.</p>
          <div class="opening-list">
            {shownFams.map(([fam, n]) => (
              <a key={fam} class="opening-row" href={`/openings/puzzles/${encodeURIComponent(fam)}`}>
                <span class="opening-name">{openingName(fam)}</span>
                <span class="muted num">{n.toLocaleString('fr-FR')} puzzles</span>
                <IconChevron />
              </a>
            ))}
          </div>
          {fams.length > 12 && <button class="btn btn-ghost" style={{ marginTop: '10px' }} onClick={() => setAllOpenings((v) => !v)}>{allOpenings ? 'Moins d’ouvertures' : `Toutes les ouvertures (${fams.length})`}</button>}
        </section>
      )}
    </div>
  );
}
