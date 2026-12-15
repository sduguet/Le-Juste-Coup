import { FILES } from '../lib/coords';

/**
 * 8×8 map of mistakes per square: tinted by count and always carrying the number (never colour alone).
 * Seen from the side played.
 */
export function CoordHeat({ counts, orientation, label }: { counts: Record<string, number>; orientation: 'w' | 'b'; label: string }) {
  const files = orientation === 'w' ? [...FILES] : [...FILES].reverse();
  const ranks = orientation === 'w' ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8];
  const missed = Object.entries(counts).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return (
    <figure class="co-heat-fig">
      <div class="co-heat" role="img" aria-label={missed.length ? `${label} : ${missed.map(([q, n]) => `${q} ${n}`).join(', ')}` : `${label} : aucune`}>
        {ranks.map((r) => (
          <div class="co-heat-row" key={r}>
            <span class="co-heat-lbl">{r}</span>
            {files.map((f) => {
              const n = counts[f + r] ?? 0;
              return <span key={f} class={`co-heat-sq${n ? ' hit' : ''}`} style={n ? { '--a': Math.min(0.9, 0.25 + 0.25 * n) } as any : undefined}>{n || ''}</span>;
            })}
          </div>
        ))}
        <div class="co-heat-row"><span class="co-heat-lbl" />{files.map((f) => <span key={f} class="co-heat-lbl">{f}</span>)}</div>
      </div>
      <figcaption>Chiffre = nombre d’erreurs sur la case</figcaption>
    </figure>
  );
}
