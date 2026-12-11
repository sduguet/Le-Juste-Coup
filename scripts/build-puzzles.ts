/**
 * Builds the static puzzle files from the Lichess CC0 puzzle database.
 *   node scripts/build-puzzles.ts <path/to/lichess_db_puzzle.csv>
 * Output (public/puzzles/v1/):
 *   manifest.json            version, bands, categories, counts, theme dictionary
 *   s/{band}-{k}.json        streak pool for one 100-Elo band, split in small random chunks
 *   t/{category}.json        self-contained theme pool, sorted by rating
 * File format: { t: [theme names], p: [[id, fen, "uci uci ...", rating, [index in t...]], ...] }
 * (each file carries its own theme dictionary, so cached files never depend on another file's version)
 * Every exported puzzle is replayed with the app's own engine; failures are dropped.
 */
import { createReadStream, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createZstdDecompress } from 'node:zlib';
import { createInterface } from 'node:readline';
import { CATEGORIES } from '../src/lib/categories.ts';
import { replayPuzzle } from '../src/lib/puzzle-engine.ts';

const VERSION = 1;
const SRC = process.argv[2] ?? '../data/lichess_db_puzzle.csv.zst';
const OUT = `public/puzzles/v${VERSION}`;
const BAND_MIN = 400, BAND_MAX = 2800;
const STREAK_PER_BAND = 2500;
const STREAK_CHUNK = 320;
const THEME_PER_BAND = 100;
const MIN_POP = 80, MIN_PLAYS = 100, MAX_RD = 90;

const band = (r: number) => Math.min(BAND_MAX, Math.max(BAND_MIN, Math.floor(r / 100) * 100));
const bands: number[] = [];
for (let b = BAND_MIN; b <= BAND_MAX; b += 100) bands.push(b);

interface Row { id: string; fen: string; moves: string; rating: number; themes: string[]; score: number }

/** Bucket that keeps the top-K rows by score (amortized sort/truncate). */
class TopK {
  rows: Row[] = [];
  k: number;
  constructor(k: number) { this.k = k; }
  push(r: Row) {
    this.rows.push(r);
    if (this.rows.length > this.k * 3) this.trim();
  }
  trim() {
    this.rows.sort((a, b) => b.score - a.score);
    this.rows.length = Math.min(this.rows.length, this.k);
  }
  final(pred: (r: Row) => boolean) {
    this.rows.sort((a, b) => b.score - a.score);
    const out: Row[] = [];
    for (const r of this.rows) {
      if (out.length >= this.k) break;
      if (pred(r)) out.push(r);
    }
    return out;
  }
}

// Keep a margin (x1.3) so puzzles failing replay can be replaced.
const streak = new Map(bands.map((b) => [b, new TopK(Math.ceil(STREAK_PER_BAND * 1.3))]));
const tagToCats = new Map<string, string[]>();
for (const c of CATEGORIES) for (const t of c.tags) tagToCats.set(t, [...(tagToCats.get(t) ?? []), c.id]);
const themeBuckets = new Map<string, TopK>();
const tb = (cat: string, b: number) => {
  const k = `${cat}|${b}`;
  let v = themeBuckets.get(k);
  if (!v) themeBuckets.set(k, (v = new TopK(Math.ceil(THEME_PER_BAND * 1.3))));
  return v;
};

let total = 0, kept = 0;
// .csv (already decompressed, e.g. `zstd -d`) or .csv.zst (Node >= 22.15 zstd support)
const input = SRC.endsWith('.zst') ? createReadStream(SRC).pipe(createZstdDecompress()) : createReadStream(SRC);
const rl = createInterface({ input, crlfDelay: Infinity });
for await (const line of rl) {
  if (total++ === 0 && line.startsWith('PuzzleId')) continue;
  const f = line.split(',');
  const rating = +f[3], rd = +f[4], pop = +f[5], plays = +f[6];
  if (!(pop >= MIN_POP && plays >= MIN_PLAYS && rd <= MAX_RD)) continue;
  kept++;
  const themes = f[7].split(' ').filter(Boolean);
  // quality score: popularity first, then confidence from play count; tiny random jitter for variety
  const score = pop + Math.min(plays, 20000) / 4000 + Math.random() * 6;
  const row: Row = { id: f[0], fen: f[1], moves: f[2], rating, themes, score };
  const b = band(rating);
  streak.get(b)!.push(row);
  const cats = new Set<string>();
  for (const t of themes) for (const c of tagToCats.get(t) ?? []) cats.add(c);
  for (const c of cats) tb(c, b).push(row);
  if (total % 1_000_000 === 0) console.log(`${total} lignes lues, ${kept} retenues`);
}
console.log(`Total ${total} lignes, ${kept} passent le filtre qualité`);

/** Encodes rows with a per-file theme dictionary. */
function encodeFile(rows: Row[]) {
  const dict: string[] = [];
  const idx = new Map<string, number>();
  const p = rows.map((r) => [r.id, r.fen, r.moves, r.rating, r.themes.map((t) => {
    let i = idx.get(t);
    if (i === undefined) { i = dict.length; dict.push(t); idx.set(t, i); }
    return i;
  })]);
  return JSON.stringify({ t: dict, p });
}
const replayCache = new Map<string, boolean>();
const valid = (r: Row) => {
  let ok = replayCache.get(r.id);
  if (ok === undefined) {
    ok = replayPuzzle({ id: r.id, fen: r.fen, moves: r.moves.split(' '), rating: r.rating, themes: r.themes });
    replayCache.set(r.id, ok);
  }
  return ok;
};

rmSync(OUT, { recursive: true, force: true });
mkdirSync(`${OUT}/s`, { recursive: true });
mkdirSync(`${OUT}/t`, { recursive: true });

const streakCounts: Record<number, number> = {};
const streakChunks: Record<number, number> = {};
for (const b of bands) {
  const rows = streak.get(b)!.final(valid).slice(0, STREAK_PER_BAND);
  // Fisher-Yates shuffle so every chunk is a random, varied sample of the band
  for (let i = rows.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [rows[i], rows[j]] = [rows[j], rows[i]]; }
  streakCounts[b] = rows.length;
  const n = Math.max(1, Math.ceil(rows.length / STREAK_CHUNK));
  streakChunks[b] = n;
  for (let k = 0; k < n; k++) writeFileSync(`${OUT}/s/${b}-${k}.json`, encodeFile(rows.slice(k * STREAK_CHUNK, (k + 1) * STREAK_CHUNK)));
}

const catCounts: Record<string, { total: number; bands: Record<number, number> }> = {};
for (const c of CATEGORIES) {
  const all: Row[] = [];
  const per: Record<number, number> = {};
  for (const b of bands) {
    const rows = themeBuckets.get(`${c.id}|${b}`)?.final(valid).slice(0, THEME_PER_BAND) ?? [];
    per[b] = rows.length;
    all.push(...rows);
  }
  all.sort((a, b) => a.rating - b.rating);
  catCounts[c.id] = { total: all.length, bands: per };
  writeFileSync(`${OUT}/t/${c.id}.json`, encodeFile(all));
}

const failed = [...replayCache.values()].filter((v) => !v).length;
const manifest = {
  version: VERSION,
  generatedAt: new Date().toISOString(),
  source: 'Lichess puzzle database (CC0) — database.lichess.org',
  bands,
  chunks: streakChunks,
  categories: Object.fromEntries(Object.entries(catCounts).map(([k, v]) => [k, v.total])),
};
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest));
writeFileSync('scripts/coverage-report.json', JSON.stringify({ total, kept, replayChecked: replayCache.size, replayFailed: failed, streak: streakCounts, categories: catCounts }, null, 1));
console.log('Rejeu :', replayCache.size, 'vérifiés,', failed, 'rejetés');
console.log('Streak :', streakCounts);
console.log('Catégories :', Object.fromEntries(Object.entries(catCounts).map(([k, v]) => [k, v.total])));
