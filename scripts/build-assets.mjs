/**
 * Converts the 12 piece PNGs to WebP and generates the PWA icons from public/logo.svg (the mascot logo).
 *   node scripts/build-assets.mjs <folder with wK.png, bQ.png, ...>
 */
import sharp from 'sharp';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const src = process.argv[2] ?? 'assets/pieces';
const names = ['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'];
const files = readdirSync(src);
for (const n of names) {
  const f = files.find((x) => x.endsWith(`${n}.png`));
  if (!f) throw new Error(`missing ${n}.png in ${src}`);
  await sharp(join(src, f)).webp({ lossless: true, effort: 6 }).toFile(`public/pieces/${n}.webp`);
}
// the app logo: the crowned pawn-o-naut mascot (public/logo.svg)
const logoSvg = 'public/logo.svg';

async function icon(size, out, { pad, radius }) {
  // retro space backdrop: indigo sky, a few stars, a lavender planet behind the mascot
  const st = (x, y, r, c = '#fff') => `<circle cx="${x * size}" cy="${y * size}" r="${r * size}" fill="${c}"/>`;
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <defs>
        <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#31206a"/><stop offset=".6" stop-color="#190f3a"/><stop offset="1" stop-color="#0b0a1a"/></linearGradient>
        <clipPath id="cl"><rect width="${size}" height="${size}" rx="${radius}"/></clipPath>
        <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6dcff"/><stop offset=".4" stop-color="#b9a7ee"/><stop offset=".75" stop-color="#8b76d6"/><stop offset="1" stop-color="#5d4aa8"/></linearGradient>
      </defs>
      <rect width="${size}" height="${size}" rx="${radius}" fill="url(#sky)"/>
      ${st(.14, .18, .008)}${st(.82, .12, .006, '#ffe9a8')}${st(.9, .4, .007)}${st(.08, .6, .005, '#cfc6ff')}${st(.3, .08, .005)}
      <circle cx="${size / 2}" cy="${size * 0.52}" r="${size * (0.5 - pad) * 0.92}" fill="url(#sun)"/>
      <ellipse clip-path="url(#cl)" cx="${size / 2}" cy="${size * 1.02}" rx="${size * 0.8}" ry="${size * 0.2}" fill="#a7a3b5"/>
    </svg>`,
  );
  const inner = Math.round(size * (1 - pad * 2));
  const piece = await sharp(logoSvg, { density: 900 }).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  await sharp(bg).composite([{ input: piece, gravity: 'center' }]).png({ compressionLevel: 9 }).toFile(out);
}
await icon(192, 'public/icons/icon-192.png', { pad: 0.16, radius: 40 });
await icon(512, 'public/icons/icon-512.png', { pad: 0.16, radius: 108 });
await icon(512, 'public/icons/maskable-512.png', { pad: 0.24, radius: 0 });
await icon(180, 'public/icons/apple-touch-icon.png', { pad: 0.15, radius: 0 });
console.log('pieces + icons OK');
