/**
 * Theme mascots: "pawn-o-nauts", little pawn astronauts in a retro space suit and bubble helmet,
 * drawn in SVG, with a suit colour and a prop per tactical theme.
 * To use your own illustration for a theme, drop an image in public/mascots/{themeId}.webp (or .png/.svg)
 * and add the theme id to MASCOT_IMAGES in src/lib/mascots.ts.
 */
import type { JSX } from 'preact';
import { MASCOT_IMAGES } from '../lib/mascots';

const O = '#1a1230'; // ink outline
const S = { stroke: O, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const;

interface Look { color: string; prop: (c: string) => JSX.Element; hat?: (c: string) => JSX.Element; mood?: 'happy' | 'wink' | 'proud' | 'cool' }

const Num = ({ n, x = 92, y = 24 }: { n: string; x?: number; y?: number }) => (
  <g>
    <circle cx={x} cy={y} r="13" fill="#f7f1e3" {...S} />
    <text x={x} y={y + 5.5} text-anchor="middle" font-size={n.length > 1 ? 11 : 15} fill={O} font-family="Bungee, Impact, sans-serif">{n}</text>
  </g>
);
const Crown = ({ y = 6, fill = '#ffc93c' }: { y?: number; fill?: string }) => (
  <path d={`M44 ${y + 18} L42 ${y + 2} L52 ${y + 10} L60 ${y} L68 ${y + 10} L78 ${y + 2} L76 ${y + 18} Z`} fill={fill} {...S} />
);
const Hand = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="5.8" fill="#f7f1e3" {...S} />;

/* Props are drawn around the right hand (≈ 96,74) or on the head (≈ 60,20). */
const LOOKS: Record<string, Look> = {
  mateIn1: { color: '#ff4b3e', mood: 'proud', hat: () => <Crown />, prop: () => <Num n="1" /> },
  mateIn2: { color: '#ff6a3d', mood: 'proud', hat: () => <Crown />, prop: () => <Num n="2" /> },
  mateIn3: { color: '#e0302a', mood: 'proud', hat: () => <Crown />, prop: () => <Num n="3" /> },
  mateIn4: { color: '#b8233a', mood: 'cool', hat: () => <Crown />, prop: () => <Num n="4+" /> },
  backRankMate: { color: '#d9773a', prop: () => (
    <g>{[0, 1, 2].map((i) => <rect key={i} x={84 + (i % 2) * 6} y={60 + i * 10} width="22" height="10" rx="2" fill="#c8794a" {...S} />)}</g>
  ) },
  smotheredMate: { color: '#9b6cf0', mood: 'wink', prop: () => (
    <g><rect x="80" y="60" width="32" height="22" rx="9" fill="#f7f1e3" {...S} /><path d="M86 66h20M86 71h20M86 76h20" stroke="#c9c4bb" stroke-width="2" /></g>
  ) },
  famousMates: { color: '#ffc93c', mood: 'proud', prop: () => (
    <g><path d="M96 54l4 8 9 1.3-6.5 6.3 1.5 9-8-4.3-8 4.3 1.5-9-6.5-6.3 9-1.3z" fill="#ffc93c" {...S} /></g>
  ) },

  fork: { color: '#8fd14f', prop: () => (
    <g fill="none" {...S}><path d="M98 96V62" stroke-width="4" /><path d="M88 46v10a10 10 0 0 0 20 0V46M98 46v16" stroke-width="3.5" /></g>
  ) },
  pin: { color: '#4fc3ff', prop: () => (
    <g><path d="M98 98V70" {...S} stroke-width="3.5" /><circle cx="98" cy="62" r="10" fill="#ff4b3e" {...S} /><circle cx="95" cy="59" r="3" fill="#fff" /></g>
  ) },
  skewer: { color: '#3fd1b8', prop: () => (
    <g><path d="M78 98L112 46" {...S} stroke-width="3.5" /><circle cx="101" cy="63" r="7" fill="#e9784a" {...S} /><circle cx="90" cy="80" r="7" fill="#8fd14f" {...S} /></g>
  ) },
  discoveredAttack: { color: '#5aa9ff', prop: () => (
    <g><circle cx="100" cy="60" r="12" fill="#dff1ff" {...S} /><path d="M92 69l-10 14" {...S} stroke-width="5" /></g>
  ) },
  discoveredCheck: { color: '#2f7fd6', mood: 'cool', prop: () => (
    <g><circle cx="100" cy="60" r="12" fill="#ffe1df" {...S} /><path d="M92 69l-10 14" {...S} stroke-width="5" /><path d="M100 53v8" {...S} stroke="#ff4b3e" /><circle cx="100" cy="66" r="1.6" fill="#ff4b3e" /></g>
  ) },
  doubleCheck: { color: '#ff8a1e', mood: 'cool', prop: () => (
    <g><path d="M92 46l-8 16h8l-5 14 14-20h-8l5-10z" fill="#ffc93c" {...S} /><path d="M108 52l-6 12h6l-4 10 11-15h-6l4-7z" fill="#ffc93c" {...S} /></g>
  ) },
  hangingPiece: { color: '#7fd88a', mood: 'wink', prop: () => (
    <g fill="none" {...S}><path d="M84 100L108 46" stroke-width="3.5" /><path d="M108 46c4 0 6 6 2 16" stroke-width="2" /><path d="M110 62a4 4 0 1 1-6 3" stroke-width="2.5" /></g>
  ) },
  trappedPiece: { color: '#8f9bbd', prop: () => (
    <g><rect x="82" y="54" width="30" height="34" rx="4" fill="#fff8" {...S} /><path d="M90 54v34M97 54v34M104 54v34" {...S} stroke-width="2.5" /><path d="M86 54c0-10 22-10 22 0" fill="none" {...S} /></g>
  ) },
  capturingDefender: { color: '#ff4b3e', mood: 'cool', prop: () => (
    <g><path d="M96 50l14 5v12c0 10-7 16-14 19-7-3-14-9-14-19V55z" fill="#cfd8dc" {...S} /><path d="M98 52l-5 12 6 4-4 12" fill="none" {...S} stroke-width="2.5" /></g>
  ) },
  deflection: { color: '#b9a7ee', prop: () => (
    <g fill="none" {...S}><path d="M84 88c18 0 24-12 22-30" stroke-width="4" /><path d="M98 62l8-6 6 9" stroke-width="4" /></g>
  ) },
  attraction: { color: '#ff5fa2', mood: 'wink', prop: () => (
    <g><path d="M86 52v14a12 12 0 0 0 24 0V52h-8v14a4 4 0 0 1-8 0V52z" fill="#ff4b3e" {...S} /><path d="M86 52h8v6h-8zM102 52h8v6h-8z" fill="#f7f1e3" {...S} stroke-width="2" /></g>
  ) },
  sacrifice: { color: '#ffc93c', mood: 'happy', prop: () => (
    <g><rect x="84" y="62" width="26" height="22" rx="3" fill="#ff4b3e" {...S} /><path d="M97 62v22M84 70h26" stroke="#ffc93c" stroke-width="3.5" /><path d="M97 62c-6-8-14-4-8 0m8 0c6-8 14-4 8 0" fill="none" {...S} stroke-width="2.5" /></g>
  ) },
  xRayAttack: { color: '#6a5ca8', mood: 'cool', hat: () => (
    <g><rect x="40" y="38" width="17" height="12" rx="5" fill="#7fe0c0" {...S} /><rect x="63" y="38" width="17" height="12" rx="5" fill="#7fe0c0" {...S} /><path d="M57 43h6" {...S} /></g>
  ), prop: () => <g /> },
  intermezzo: { color: '#22c4e8', prop: () => (
    <g><circle cx="98" cy="64" r="14" fill="#f7f1e3" {...S} /><path d="M98 56v9l6 4" fill="none" {...S} /></g>
  ) },
  interference: { color: '#ff9f1c', prop: () => (
    <g><rect x="80" y="56" width="34" height="11" rx="3" fill="#f7f1e3" {...S} /><path d="M86 56l-5 11M96 56l-5 11M106 56l-5 11" stroke="#ff4b3e" stroke-width="4" /><path d="M86 67v24M108 67v24" {...S} /></g>
  ) },
  clearance: { color: '#57e0a8', mood: 'wink', prop: () => (
    <g><path d="M108 44L92 80" {...S} stroke-width="3.5" /><path d="M86 76l14 6-6 14-16-8z" fill="#f4b53f" {...S} /></g>
  ) },
  quietMove: { color: '#a7a3b5', mood: 'wink', prop: () => (
    <g><text x="88" y="50" font-size="15" font-weight="900" fill={O} font-family="Bungee, Impact, sans-serif">z</text><text x="100" y="38" font-size="19" font-weight="900" fill={O} font-family="Bungee, Impact, sans-serif">z</text></g>
  ) },
  zugzwang: { color: '#c77dff', prop: () => (
    <g><path d="M86 50h24M86 86h24M89 50c0 12 16 12 16 18s-16 6-16 18M105 50c0 12-16 12-16 18s16 6 16 18" fill="#ffe6a7" {...S} /></g>
  ) },
  defensiveMove: { color: '#4fc3ff', mood: 'proud', prop: () => (
    <g><path d="M96 50l15 5v12c0 11-8 17-15 20-7-3-15-9-15-20V55z" fill="#8fd14f" {...S} /><path d="M90 67l5 5 9-10" fill="none" stroke="#fff" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" /></g>
  ) },

  promotion: { color: '#ffd23a', mood: 'proud', hat: () => <Crown y={4} />, prop: () => (
    <g fill="none" {...S}><path d="M98 92V56" stroke-width="4" /><path d="M88 66l10-12 10 12" stroke-width="4" /></g>
  ) },
  underPromotion: { color: '#9fdcff', mood: 'wink', prop: () => (
    <g><path d="M90 88c0-12 2-20 10-28l-4-6 10 2c6 4 8 12 4 20l-6-2-2 14z" fill="#f7f1e3" {...S} /><circle cx="103" cy="64" r="1.8" fill={O} /></g>
  ) },
  advancedPawn: { color: '#ff8a1e', mood: 'cool', prop: () => (
    <g><path d="M98 46c8 6 10 18 6 30H92c-4-12-2-24 6-30z" fill="#f7f1e3" {...S} /><circle cx="98" cy="60" r="4" fill="#5aa9e6" {...S} stroke-width="2" /><path d="M93 78l-3 12 8-6 8 6-3-12" fill="#ff4b3e" {...S} stroke-width="2.5" /></g>
  ) },
  pawnEndgame: { color: '#9bd46d', prop: () => (
    <g><path d="M90 98V48" {...S} stroke-width="3.5" /><path d="M90 50h22l-6 8 6 8H90z" fill="#ff4b3e" {...S} /></g>
  ) },
  rookEndgame: { color: '#c49a6c', prop: () => (
    <g><path d="M86 90h24l-3-24h-18z" fill="#f7f1e3" {...S} /><path d="M84 52h28v14H84z" fill="#f7f1e3" {...S} /><path d="M84 52v-6h6v6m6 0v-6h6v6m6 0v-6h4v6" fill="#f7f1e3" {...S} /></g>
  ) },
  bishopEndgame: { color: '#9a7cc9', hat: () => (
    <g transform="translate(0 -1)"><path d="M48 26c0-14 10-22 12-24 2 2 12 10 12 24z" fill="#f7f1e3" {...S} /><path d="M56 12l8 8" {...S} /></g>
  ), prop: () => <g /> },
  knightEndgame: { color: '#d07a2c', mood: 'wink', prop: () => (
    <g><path d="M86 66a12 12 0 0 1 24 0v20h-6V66a6 6 0 0 0-12 0v20h-6z" fill="#cfd8dc" {...S} /><circle cx="89" cy="80" r="1.5" fill={O} /><circle cx="107" cy="80" r="1.5" fill={O} /></g>
  ) },
  queenEndgame: { color: '#ff5fa2', mood: 'proud', hat: () => (
    <g transform="translate(0 0)"><path d="M44 24l2-12 8 7 6-11 6 11 8-7 2 12z" fill="#e9ecef" {...S} /><circle cx="60" cy="16" r="3" fill="#ff4b3e" {...S} stroke-width="2" /></g>
  ), prop: () => <g /> },
};

LOOKS.material = { color: '#d4a017', mood: 'proud', prop: () => (
  <g transform="translate(2 12)"><path d="M88 62c-7 6-10 14-7 22 2 6 28 6 30 0 3-8 0-16-7-22z" fill="#c8a165" {...S} /><path d="M89 62h14l-3-7h-8z" fill="#c8a165" {...S} />
    <circle cx="104" cy="82" r="7" fill="#ffc93c" {...S} stroke-width="2.4" /><path d="M104 78.5v7" stroke={O} stroke-width="2" stroke-linecap="round" /></g>
) };

/* "Mes vieux démons": a pawn-o-naut dressed up as a little devil, horns and trident. */
LOOKS.demons = { color: '#d6336c', mood: 'wink', hat: () => (
  <g>
    <path d="M45 33c-7-6-9-15-6-24 4 8 9 12 15 16z" fill="#ff4b3e" {...S} />
    <path d="M75 33c7-6 9-15 6-24-4 8-9 12-15 16z" fill="#ff4b3e" {...S} />
    <path d="M41 14c1 4 3 7 6 9M79 14c-1 4-3 7-6 9" fill="none" stroke="#fff" stroke-opacity=".5" stroke-width="2" stroke-linecap="round" />
  </g>
), prop: () => (
  <g>
    <path d="M98 100V52" {...S} stroke-width="4" />
    <path d="M87 50c0 8 5 12 11 12s11-4 11-12" fill="none" {...S} stroke-width="3.5" />
    <path d="M87 52l-3-12 6 5zM109 52l3-12-6 5zM98 52l-4-14h8z" fill="#ffc93c" {...S} stroke-width="2.4" />
    <path d="M30 100c-8 2-12-2-10-8 1-3 5-3 6 0" fill="none" {...S} stroke-width="3" />
    <path d="M23 88l-6-4 7-1z" fill="#ff4b3e" {...S} stroke-width="2" />
  </g>
) };

/* Coordinates: a star chart, a little board with the target square starred. */
LOOKS.coords = { color: '#5b8fd6', mood: 'wink', prop: () => (
  <g transform="rotate(8 96 66)">
    <rect x="80" y="50" width="32" height="32" rx="2" fill="#fdf6e7" {...S} />
    {[0, 1, 2, 3].flatMap((y) => [0, 1, 2, 3].filter((x) => (x + y) % 2).map((x) => <rect key={`${x}${y}`} x={80 + x * 8} y={50 + y * 8} width="8" height="8" fill="#5b8fd6" />))}
    <rect x="80" y="50" width="32" height="32" rx="2" fill="none" {...S} />
    <path d="M100 55.5l1.6 3.4 3.7.5-2.7 2.6.7 3.7-3.3-1.8-3.3 1.8.7-3.7-2.7-2.6 3.7-.5z" fill="#ffc93c" stroke={O} stroke-width="1.4" stroke-linejoin="round" />
  </g>
) };

/* Defence: a big amber shield with a star (« Houston, on a un problème »). */
LOOKS.defense = { color: '#4fc3ff', mood: 'cool', prop: () => (
  <g>
    <path d="M98 44l17 6v14c0 13-9 20-17 24-8-4-17-11-17-24V50z" fill="#ffb21e" {...S} />
    <path d="M98 47v38" stroke="#fff" stroke-opacity=".5" stroke-width="3" stroke-linecap="round" />
    <path d="M98 57l2.2 4.6 5 .7-3.6 3.5.9 5-4.5-2.4-4.5 2.4.9-5-3.6-3.5 5-.7z" fill="#2a1f3d" />
  </g>
) };

const DEFAULT: Look = { color: '#5aa9e6', mood: 'proud', prop: () => (
  <g fill="#ffc93c" {...S} stroke-width="2.4"><path d="M100 50l3 7 7 1-5 5 1.5 7-6.5-3.5-6.5 3.5 1.5-7-5-5 7-1z" /><path d="M112 40l1.5 3.5 3.5.5-2.5 2.5.7 3.5-3.2-1.8-3.2 1.8.7-3.5-2.5-2.5 3.5-.5z" /></g>
) };

export function Mascot({ theme, size = 120, class: cls, disc = true }: { theme: string; size?: number; class?: string; disc?: boolean }) {
  const img = MASCOT_IMAGES[theme];
  if (img) return <img src={img} width={size} height={size} alt="" class={cls} style={{ objectFit: 'contain' }} />;
  const L = LOOKS[theme] ?? DEFAULT;
  const c = L.color;
  const mood = L.mood ?? 'happy';
  const vid = `visor-${theme}`;
  const mate = theme.startsWith('mate');
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} class={cls} aria-hidden="true">
      {disc && (
        <g>
          <circle cx="60" cy="60" r="59" fill="#1d1838" />
          <circle cx="60" cy="60" r="59" fill={c} opacity=".2" />
          <circle cx="22" cy="30" r="1.4" fill="#fff" /><circle cx="96" cy="20" r="1.1" fill="#fff" /><circle cx="106" cy="46" r="1.5" fill="#ffe9a8" />
          <circle cx="14" cy="58" r="1" fill="#cfc6ff" /><circle cx="40" cy="12" r="1" fill="#fff" />
          <path d="M7 86 Q60 70 113 86 A59 59 0 0 1 7 86Z" fill="#a7a3b5" />
          <ellipse cx="30" cy="96" rx="8" ry="2.6" fill="#6c6880" /><ellipse cx="90" cy="102" rx="10" ry="3" fill="#6c6880" />
          <circle cx="60" cy="60" r="57.5" fill="none" stroke={O} stroke-width="3" />
        </g>
      )}
      <g transform={disc ? 'translate(60 60) scale(.8) translate(-60 -58)' : undefined}>
        <ellipse cx="60" cy="110" rx="34" ry="5" fill="rgb(0 0 0 / .25)" />
        {/* suit (pawn silhouette) */}
        <path d="M30 104c0-14 8-24 18-28-6-4-10-11-10-19a22 22 0 0 1 44 0c0 8-4 15-10 19 10 4 18 14 18 28z" fill={c} {...S} />
        <path d="M38 98c1-8 5-14 10-17" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="4" stroke-linecap="round" />
        {/* chest panel */}
        <rect x="50" y="85" width="20" height="10" rx="2" fill="#2a1f3d" {...S} stroke-width="2" />
        <circle cx="56" cy="90" r="2" fill="#ff4b3e" /><circle cx="64" cy="90" r="2" fill="#8fd14f" />
        {/* moon boots */}
        <rect x="26" y="98" width="68" height="10" rx="5" fill="#cfd3dc" {...S} />
        <path d="M32 103h56" stroke="#8a8699" stroke-width="2.5" stroke-linecap="round" />
        {/* arms */}
        <path d="M36 80c-6 2-10 0-12-6" fill="none" {...S} />
        <path d="M84 80c6 0 10-3 12-6" fill="none" {...S} />
        <Hand x={23} y={72} />
        {L.prop(c)}
        <Hand x={97} y={72} />
        {/* face */}
        {mood === 'cool' ? (
          <>
            <defs>
              <linearGradient id={vid} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="#ffd23a" /><stop offset=".5" stop-color="#ff8a1e" /><stop offset="1" stop-color="#e05d8c" />
              </linearGradient>
            </defs>
            <path d="M42 45h36v8c-11 5-25 5-36 0z" fill={`url(#${vid})`} {...S} stroke-width="2.4" />
            <path d="M46 48h10" stroke="#fff" stroke-width="2" stroke-linecap="round" opacity=".8" />
          </>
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
        <ellipse cx="45" cy="58" rx="4" ry="2.5" fill="#ff8fa3" opacity=".75" />
        <ellipse cx="75" cy="58" rx="4" ry="2.5" fill="#ff8fa3" opacity=".75" />
        <path d={mood === 'proud' ? 'M53 59q7 8 14 0z' : 'M54 59q6 5 12 0'} fill={mood === 'proud' ? O : 'none'} {...S} stroke-width="2.6" />
        {/* bubble helmet */}
        <circle cx="60" cy="52" r="28" fill="#bfe8ff" fill-opacity=".16" {...S} />
        <path d="M41 38a22 22 0 0 1 15-10" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" opacity=".85" />
        <circle cx="78" cy="64" r="2.2" fill="#fff" opacity=".75" />
        {/* collar ring */}
        <rect x="38" y="74" width="44" height="8" rx="4" fill="#cfd3dc" {...S} stroke-width="2.6" />
        {/* antenna (hidden under hats) */}
        {!L.hat && <g><path d="M74 27l7-11" {...S} stroke-width="2.5" /><circle cx="82" cy="14" r="4" fill={mate ? '#ffc93c' : '#ff4b3e'} {...S} stroke-width="2" /></g>}
        {L.hat?.(c)}
      </g>
    </svg>
  );
}

export const hasLook = (theme: string) => theme in LOOKS;

