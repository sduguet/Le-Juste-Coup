/**
 * Theme mascots: a friendly pawn character, drawn in SVG in the same flat style as the pieces,
 * with a colour and a prop per tactical theme.
 * To use your own illustration for a theme, drop an image in public/mascots/{themeId}.webp (or .png/.svg)
 * and add the theme id to MASCOT_IMAGES in src/lib/mascots.ts.
 */
import type { JSX } from 'preact';
import { useMemo } from 'preact/hooks';
import { MASCOT_IMAGES, mascotFor } from '../lib/mascots';
import { detectMotif } from '../lib/motif';
import type { Puzzle } from '../lib/puzzle-engine';

const O = '#2c2b28'; // outline, same as the pieces
const S = { stroke: O, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const;

interface Look { color: string; prop: (c: string) => JSX.Element; hat?: (c: string) => JSX.Element; mood?: 'happy' | 'wink' | 'proud' | 'cool' }

const Num = ({ n, x = 92, y = 24 }: { n: string; x?: number; y?: number }) => (
  <g>
    <circle cx={x} cy={y} r="13" fill="#fff" {...S} />
    <text x={x} y={y + 5.5} text-anchor="middle" font-size={n.length > 1 ? 13 : 16} font-weight="900" fill={O} font-family="Inter, system-ui, sans-serif">{n}</text>
  </g>
);
const Crown = ({ y = 17, fill = '#f4b53f' }: { y?: number; fill?: string }) => (
  <path d={`M44 ${y + 18} L42 ${y + 2} L52 ${y + 10} L60 ${y} L68 ${y + 10} L78 ${y + 2} L76 ${y + 18} Z`} fill={fill} {...S} />
);
const Hand = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="5.5" fill="#fff" {...S} />;

/* Props are drawn around the right hand (≈ 96,74) or on the head (≈ 60,20). */
const LOOKS: Record<string, Look> = {
  mateIn1: { color: '#e2574c', mood: 'proud', hat: () => <Crown />, prop: () => <Num n="1" /> },
  mateIn2: { color: '#e9784a', mood: 'proud', hat: () => <Crown />, prop: () => <Num n="2" /> },
  mateIn3: { color: '#d9534f', mood: 'proud', hat: () => <Crown />, prop: () => <Num n="3" /> },
  mateIn4: { color: '#b8433c', mood: 'cool', hat: () => <Crown />, prop: () => <Num n="4+" /> },
  backRankMate: { color: '#c96a3b', prop: () => (
    <g>{[0, 1, 2].map((i) => <rect key={i} x={84 + (i % 2) * 6} y={60 + i * 10} width="22" height="10" rx="2" fill="#c8794a" {...S} />)}</g>
  ) },
  smotheredMate: { color: '#9b5de5', mood: 'wink', prop: () => (
    <g><rect x="80" y="60" width="32" height="22" rx="9" fill="#fff" {...S} /><path d="M86 66h20M86 71h20M86 76h20" stroke="#c9c4bb" stroke-width="2" /></g>
  ) },
  famousMates: { color: '#f4b53f', mood: 'proud', prop: () => (
    <g><path d="M96 54l4 8 9 1.3-6.5 6.3 1.5 9-8-4.3-8 4.3 1.5-9-6.5-6.3 9-1.3z" fill="#ffd25e" {...S} /></g>
  ) },

  fork: { color: '#81b64c', prop: () => (
    <g fill="none" {...S}><path d="M98 96V62" stroke-width="4" /><path d="M88 46v10a10 10 0 0 0 20 0V46M98 46v16" stroke-width="3.5" /></g>
  ) },
  pin: { color: '#4ea3e0', prop: () => (
    <g><path d="M98 98V70" {...S} stroke-width="3.5" /><circle cx="98" cy="62" r="10" fill="#e2574c" {...S} /><circle cx="95" cy="59" r="3" fill="#fff" /></g>
  ) },
  skewer: { color: '#3fb6a8', prop: () => (
    <g><path d="M78 98L112 46" {...S} stroke-width="3.5" /><circle cx="101" cy="63" r="7" fill="#e9784a" {...S} /><circle cx="90" cy="80" r="7" fill="#81b64c" {...S} /></g>
  ) },
  discoveredAttack: { color: '#5aa9e6', prop: () => (
    <g><circle cx="100" cy="60" r="12" fill="#dff1ff" {...S} /><path d="M92 69l-10 14" {...S} stroke-width="5" /></g>
  ) },
  discoveredCheck: { color: '#3a7fb6', mood: 'cool', prop: () => (
    <g><circle cx="100" cy="60" r="12" fill="#ffe1df" {...S} /><path d="M92 69l-10 14" {...S} stroke-width="5" /><path d="M100 53v8" {...S} stroke="#e2574c" /><circle cx="100" cy="66" r="1.6" fill="#e2574c" /></g>
  ) },
  doubleCheck: { color: '#f08a24', mood: 'cool', prop: () => (
    <g><path d="M92 46l-8 16h8l-5 14 14-20h-8l5-10z" fill="#ffd25e" {...S} /><path d="M108 52l-6 12h6l-4 10 11-15h-6l4-7z" fill="#ffd25e" {...S} /></g>
  ) },
  hangingPiece: { color: '#7bc17e', mood: 'wink', prop: () => (
    <g fill="none" {...S}><path d="M84 100L108 46" stroke-width="3.5" /><path d="M108 46c4 0 6 6 2 16" stroke-width="2" /><path d="M110 62a4 4 0 1 1-6 3" stroke-width="2.5" /></g>
  ) },
  trappedPiece: { color: '#8d99ae', prop: () => (
    <g><rect x="82" y="54" width="30" height="34" rx="4" fill="#fff8" {...S} /><path d="M90 54v34M97 54v34M104 54v34" {...S} stroke-width="2.5" /><path d="M86 54c0-10 22-10 22 0" fill="none" {...S} /></g>
  ) },
  capturingDefender: { color: '#e2574c', mood: 'cool', prop: () => (
    <g><path d="M96 50l14 5v12c0 10-7 16-14 19-7-3-14-9-14-19V55z" fill="#cfd8dc" {...S} /><path d="M98 52l-5 12 6 4-4 12" fill="none" {...S} stroke-width="2.5" /></g>
  ) },
  deflection: { color: '#b68cf0', prop: () => (
    <g fill="none" {...S}><path d="M84 88c18 0 24-12 22-30" stroke-width="4" /><path d="M98 62l8-6 6 9" stroke-width="4" /></g>
  ) },
  attraction: { color: '#e05d8c', mood: 'wink', prop: () => (
    <g><path d="M86 52v14a12 12 0 0 0 24 0V52h-8v14a4 4 0 0 1-8 0V52z" fill="#e2574c" {...S} /><path d="M86 52h8v6h-8zM102 52h8v6h-8z" fill="#fff" {...S} stroke-width="2" /></g>
  ) },
  sacrifice: { color: '#f4b53f', mood: 'happy', prop: () => (
    <g><rect x="84" y="62" width="26" height="22" rx="3" fill="#e2574c" {...S} /><path d="M97 62v22M84 70h26" stroke="#ffd25e" stroke-width="3.5" /><path d="M97 62c-6-8-14-4-8 0m8 0c6-8 14-4 8 0" fill="none" {...S} stroke-width="2.5" /></g>
  ) },
  xRayAttack: { color: '#4a4e69', mood: 'cool', hat: () => (
    <g><rect x="40" y="38" width="17" height="12" rx="5" fill="#7ef0c6" {...S} /><rect x="63" y="38" width="17" height="12" rx="5" fill="#7ef0c6" {...S} /><path d="M57 43h6" {...S} /></g>
  ), prop: () => <g /> },
  intermezzo: { color: '#06aed5', prop: () => (
    <g><circle cx="98" cy="64" r="14" fill="#fff" {...S} /><path d="M98 56v9l6 4" fill="none" {...S} /></g>
  ) },
  interference: { color: '#ff9f1c', prop: () => (
    <g><rect x="80" y="56" width="34" height="11" rx="3" fill="#fff" {...S} /><path d="M86 56l-5 11M96 56l-5 11M106 56l-5 11" stroke="#e2574c" stroke-width="4" /><path d="M86 67v24M108 67v24" {...S} /></g>
  ) },
  clearance: { color: '#57cc99', mood: 'wink', prop: () => (
    <g><path d="M108 44L92 80" {...S} stroke-width="3.5" /><path d="M86 76l14 6-6 14-16-8z" fill="#f4b53f" {...S} /></g>
  ) },
  quietMove: { color: '#9aa5b1', mood: 'wink', prop: () => (
    <g><text x="88" y="50" font-size="15" font-weight="900" fill={O} font-family="Inter, system-ui">z</text><text x="100" y="38" font-size="19" font-weight="900" fill={O} font-family="Inter, system-ui">z</text></g>
  ) },
  zugzwang: { color: '#c77dff', prop: () => (
    <g><path d="M86 50h24M86 86h24M89 50c0 12 16 12 16 18s-16 6-16 18M105 50c0 12-16 12-16 18s16 6 16 18" fill="#ffe6a7" {...S} /></g>
  ) },
  defensiveMove: { color: '#4ea3e0', mood: 'proud', prop: () => (
    <g><path d="M96 50l15 5v12c0 11-8 17-15 20-7-3-15-9-15-20V55z" fill="#81b64c" {...S} /><path d="M90 67l5 5 9-10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" /></g>
  ) },

  promotion: { color: '#ffb703', mood: 'proud', hat: () => <Crown y={15} />, prop: () => (
    <g fill="none" {...S}><path d="M98 92V56" stroke-width="4" /><path d="M88 66l10-12 10 12" stroke-width="4" /></g>
  ) },
  underPromotion: { color: '#8ecae6', mood: 'wink', prop: () => (
    <g><path d="M90 88c0-12 2-20 10-28l-4-6 10 2c6 4 8 12 4 20l-6-2-2 14z" fill="#fff" {...S} /><circle cx="103" cy="64" r="1.8" fill={O} /></g>
  ) },
  advancedPawn: { color: '#fb8500', mood: 'cool', prop: () => (
    <g><path d="M98 46c8 6 10 18 6 30H92c-4-12-2-24 6-30z" fill="#fff" {...S} /><circle cx="98" cy="60" r="4" fill="#5aa9e6" {...S} stroke-width="2" /><path d="M93 78l-3 12 8-6 8 6-3-12" fill="#e2574c" {...S} stroke-width="2.5" /></g>
  ) },
  pawnEndgame: { color: '#90be6d', prop: () => (
    <g><path d="M90 98V48" {...S} stroke-width="3.5" /><path d="M90 50h22l-6 8 6 8H90z" fill="#e2574c" {...S} /></g>
  ) },
  rookEndgame: { color: '#a07855', prop: () => (
    <g><path d="M86 90h24l-3-24h-18z" fill="#fff" {...S} /><path d="M84 52h28v14H84z" fill="#fff" {...S} /><path d="M84 52v-6h6v6m6 0v-6h6v6m6 0v-6h4v6" fill="#fff" {...S} /></g>
  ) },
  bishopEndgame: { color: '#6d597a', hat: () => (
    <g transform="translate(0 12)"><path d="M48 26c0-14 10-22 12-24 2 2 12 10 12 24z" fill="#fff" {...S} /><path d="M56 12l8 8" {...S} /></g>
  ), prop: () => <g /> },
  knightEndgame: { color: '#bc6c25', mood: 'wink', prop: () => (
    <g><path d="M86 66a12 12 0 0 1 24 0v20h-6V66a6 6 0 0 0-12 0v20h-6z" fill="#cfd8dc" {...S} /><circle cx="89" cy="80" r="1.5" fill={O} /><circle cx="107" cy="80" r="1.5" fill={O} /></g>
  ) },
  queenEndgame: { color: '#e05d8c', mood: 'proud', hat: () => (
    <g transform="translate(0 13)"><path d="M44 24l2-12 8 7 6-11 6 11 8-7 2 12z" fill="#e9ecef" {...S} /><circle cx="60" cy="16" r="3" fill="#e2574c" {...S} stroke-width="2" /></g>
  ), prop: () => <g /> },
};

LOOKS.material = { color: '#d4a017', mood: 'proud', prop: () => (
  <g transform="translate(2 12)"><path d="M88 62c-7 6-10 14-7 22 2 6 28 6 30 0 3-8 0-16-7-22z" fill="#c8a165" {...S} /><path d="M89 62h14l-3-7h-8z" fill="#c8a165" {...S} />
    <circle cx="104" cy="82" r="7" fill="#ffd25e" {...S} stroke-width="2.4" /><path d="M104 78.5v7" stroke={O} stroke-width="2" stroke-linecap="round" /></g>
) };

const DEFAULT: Look = { color: '#5aa9e6', mood: 'proud', prop: () => (
  <g fill="#ffd25e" {...S} stroke-width="2.4"><path d="M100 50l3 7 7 1-5 5 1.5 7-6.5-3.5-6.5 3.5 1.5-7-5-5 7-1z" /><path d="M112 40l1.5 3.5 3.5.5-2.5 2.5.7 3.5-3.2-1.8-3.2 1.8.7-3.5-2.5-2.5 3.5-.5z" /></g>
) };

export function Mascot({ theme, size = 120, class: cls, disc = true }: { theme: string; size?: number; class?: string; disc?: boolean }) {
  const img = MASCOT_IMAGES[theme];
  if (img) return <img src={img} width={size} height={size} alt="" class={cls} style={{ objectFit: 'contain' }} />;
  const L = LOOKS[theme] ?? DEFAULT;
  const c = L.color;
  const mood = L.mood ?? 'happy';
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} class={cls} aria-hidden="true">
      {disc && <circle cx="60" cy="60" r="59" fill="#f6f2ea" />}
      {disc && <circle cx="60" cy="60" r="59" fill={L.color} opacity=".16" />}
      <g transform={disc ? 'translate(60 58) scale(.84) translate(-60 -58)' : undefined}>
      <ellipse cx="60" cy="110" rx="34" ry="5" fill="rgb(0 0 0 / .18)" />
      {/* body (pawn silhouette) */}
      <path d="M30 104c0-14 8-24 18-28-6-4-10-11-10-19a22 22 0 0 1 44 0c0 8-4 15-10 19 10 4 18 14 18 28z" fill={c} {...S} />
      <rect x="26" y="98" width="68" height="10" rx="5" fill={c} {...S} />
      {/* highlight like the pieces */}
      <path d="M46 46a15 15 0 0 1 10-12" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="4" stroke-linecap="round" />
      <path d="M38 98c1-8 5-14 10-17" fill="none" stroke="#fff" stroke-opacity=".4" stroke-width="4" stroke-linecap="round" />
      {/* arms */}
      <path d="M36 80c-6 2-10 0-12-6" fill="none" {...S} />
      <path d="M84 80c6 0 10-3 12-6" fill="none" {...S} />
      <Hand x={23} y={72} />
      {L.prop(c)}
      <Hand x={97} y={72} />
      {/* face */}
      {mood === 'cool' ? (
        <path d="M44 48h32l-2 6c-2 4-10 4-12 0h-4c-2 4-10 4-12 0z" fill={O} />
      ) : (
        <>
          <ellipse cx="52" cy="50" rx="4.6" ry="5.4" fill="#fff" {...S} stroke-width="2.4" />
          {mood === 'wink'
            ? <path d="M64 50q4.5-4 9 0" fill="none" {...S} stroke-width="2.6" />
            : <ellipse cx="68.5" cy="50" rx="4.6" ry="5.4" fill="#fff" {...S} stroke-width="2.4" />}
          <circle cx="53" cy="51" r="2.3" fill={O} />
          {mood !== 'wink' && <circle cx="69.5" cy="51" r="2.3" fill={O} />}
        </>
      )}
      <ellipse cx="45" cy="58" rx="4" ry="2.5" fill="#ff8fa3" opacity=".7" />
      <ellipse cx="75" cy="58" rx="4" ry="2.5" fill="#ff8fa3" opacity=".7" />
      <path d={mood === 'proud' ? 'M53 59q7 8 14 0z' : 'M54 59q6 5 12 0'} fill={mood === 'proud' ? O : 'none'} {...S} stroke-width="2.6" />
      {L.hat?.(c)}
      </g>
    </svg>
  );
}

export const hasLook = (theme: string) => theme in LOOKS;

const CHEERS = ['Bien joué !', 'Bravo !', 'Joli coup !', 'Bien vu !', 'Impeccable !', 'Superbe !'];

/** Pop-up shown on the board when a puzzle is solved: the theme's mascot and a speech bubble. */
export function MascotPop({ puzzle, category }: { puzzle: Puzzle; category?: string }) {
  const m = useMemo(() => mascotFor(puzzle.themes, category, detectMotif(puzzle)), [puzzle, category]);
  const seed = puzzle.id;
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  const cheer = CHEERS[Math.abs(h) % CHEERS.length];
  return (
    <div class="mascot-pop" role="status" aria-live="polite">
      <Mascot theme={m.id} class="mascot-pop-img" size={120} />
      <div class="mascot-bubble">
        <small>{cheer} C’était…</small>
        <b>{m.name}</b>
      </div>
    </div>
  );
}
