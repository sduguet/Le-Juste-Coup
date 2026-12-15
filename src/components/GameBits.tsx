import { useEffect, useRef, useState } from 'preact/hooks';
import { IconHeart, IconReplay, IconShield } from './Icons';
import { Check, Cross, Star } from './Icons';
import type { Phase } from '../hooks/usePuzzle';

/** Lives, as hearts (Streak) or shields (defence « Survie »). */
export function Hearts({ lives, max = 3, shield = false }: { lives: number; max?: number; shield?: boolean }) {
  const prev = useRef(lives);
  const [breaking, setBreaking] = useState<number | null>(null);
  useEffect(() => {
    if (lives < prev.current) {
      setBreaking(lives);
      const t = setTimeout(() => setBreaking(null), 900);
      prev.current = lives;
      return () => clearTimeout(t);
    }
    prev.current = lives;
  }, [lives]);
  return (
    <div class={`hearts${shield ? ' shields' : ''}`} aria-label={`${lives} ${shield ? 'bouclier' : 'vie'}${lives > 1 ? 's' : ''} restant${shield ? '' : 'e'}${lives > 1 ? 's' : ''}`}>
      {Array.from({ length: max }, (_, i) => (
        <div key={i} class={`heart${i >= lives ? ' lost' : ''}${breaking === i ? ' breaking' : ''}`}>
          {shield ? <IconShield /> : <IconHeart />}
          {breaking === i && (
            <>
              {[0, 1, 2, 3, 4, 5].map((k) => {
                const a = (k / 6) * Math.PI * 2;
                return <i key={k} class="heart-shard" style={{ '--dx': `${Math.cos(a) * 26}px`, '--dy': `${Math.sin(a) * 26}px`, '--r': `${k * 60}deg` } as any} />;
              })}
              <span class="minus-life">{shield ? '−1 bouclier' : '−1 vie'}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function useCountUp(target: number, ms = 900) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setV(target); return; }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / ms);
      setV(Math.round(target * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}

export function Status({ phase, color, goodMove, loading, error, extra }: {
  phase: Phase; color: 'w' | 'b'; goodMove: boolean; loading?: boolean; error?: string | null;
  extra?: { solved?: string; solvedSub?: string; wrong?: string; wrongSub?: string; failed?: string; failedSub?: string };
}) {
  const side = color === 'w' ? 'les Blancs' : 'les Noirs';
  let cls = '', icon: any = null, title = '', sub = '';
  if (error) { cls = 'bad'; icon = <Cross />; title = 'Impossible de charger'; sub = error; }
  else if (loading || phase === 'idle') { title = 'Chargement…'; sub = 'Préparation du puzzle'; }
  else if (phase === 'opponent' && goodMove) { cls = 'good'; icon = <Check />; title = 'Bon coup !'; sub = 'Continue, ce n’est pas fini…'; }
  else if (phase === 'opponent') { title = 'L’adversaire joue…'; sub = `Tu joues ${side}`; }
  else if (phase === 'player') { title = 'À toi de jouer'; sub = `Trouve le meilleur coup pour ${side}`; }
  else if (phase === 'solved') { cls = 'gold'; icon = <Star />; title = extra?.solved ?? 'Résolu !'; sub = extra?.solvedSub ?? 'Bien joué'; }
  else if (phase === 'wrong') { cls = 'bad'; icon = <Cross />; title = extra?.wrong ?? 'Raté !'; sub = extra?.wrongSub ?? 'Ce n’est pas le bon coup'; }
  else if (phase === 'solution') { cls = 'bad'; icon = <Cross />; title = 'La bonne suite'; sub = 'Regarde bien la solution…'; }
  else if (phase === 'replay') { cls = 'info'; icon = <IconReplay />; title = 'Démonstration'; sub = 'Depuis la position de départ…'; }
  else if (phase === 'redo') { cls = 'info'; icon = <IconReplay />; title = 'À toi de la rejouer'; sub = 'Rejoue la bonne suite, coup par coup'; }
  else if (phase === 'redone') { cls = 'good'; icon = <Check />; title = 'Ligne gravée'; sub = 'Tu as rejoué toute la solution'; }
  else if (phase === 'failed') { cls = 'bad'; icon = <Cross />; title = extra?.failed ?? 'Solution affichée'; sub = extra?.failedSub ?? 'On passe au suivant ?'; }
  const showDot = !cls && !loading && !error;
  return (
    <div class={`status ${cls}`} data-phase={phase} aria-live="polite">
      {icon ? <div class="status-ico" key={title}>{icon}</div> : showDot ? <div class={`turn-dot ${color}`} /> : <div class="turn-dot" style={{ opacity: .3 }} />}
      <div class="status-anim" key={title + sub}>
        <h3>{title}</h3>
        <p>{sub}</p>
      </div>
    </div>
  );
}

/** Lichess analysis board on a position, seen from the player's side. */
export const lichessAnalysis = (fen: string, color: 'w' | 'b') =>
  `https://lichess.org/analysis/standard/${fen.replace(/ /g, '_')}?color=${color === 'w' ? 'white' : 'black'}`;

export function useKey(handler: (e: KeyboardEvent) => void) {
  const h = useRef(handler);
  h.current = handler;
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      h.current(e);
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);
}
