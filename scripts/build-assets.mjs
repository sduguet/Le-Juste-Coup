/**
 * Converts the 12 piece PNGs to WebP and generates the PWA icons.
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
const knight = files.find((x) => x.endsWith('wN.png'));

async function icon(size, out, { pad, radius }) {
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">
      <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#95cc5c"/><stop offset="1" stop-color="#4f7a2a"/></linearGradient></defs>
      <rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>
    </svg>`,
  );
  const inner = Math.round(size * (1 - pad * 2));
  const piece = await sharp(join(src, knight)).trim().resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  await sharp(bg).composite([{ input: piece, gravity: 'center' }]).png({ compressionLevel: 9 }).toFile(out);
}
await icon(192, 'public/icons/icon-192.png', { pad: 0.16, radius: 40 });
await icon(512, 'public/icons/icon-512.png', { pad: 0.16, radius: 108 });
await icon(512, 'public/icons/maskable-512.png', { pad: 0.24, radius: 0 });
await icon(180, 'public/icons/apple-touch-icon.png', { pad: 0.15, radius: 0 });
console.log('pieces + icons OK');
