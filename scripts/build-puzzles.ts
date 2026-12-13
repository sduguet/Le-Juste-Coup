/**
 * Builds the static puzzle files from the Lichess CC0 puzzle database.
 *   node scripts/build-puzzles.ts <path/to/lichess_db_puzzle.csv>
 * Output (public/puzzles/v2/):
 *   manifest.json            version, bands, categories, openings, counts
 *   s/{band}-{k}.json        streak pool for one 100-Elo band, split in small random chunks
 *   t/{category}.json        self-contained theme pool, sorted by rating
 *   o/{family}.json          puzzles of one opening family (Lichess OpeningTags), sorted by rating
 * File format: { t: [tag names], p: [[id, fen, "uci uci ...", rating, [theme index in t...], "game", [opening index in t...]], ...] }
 *   "game" is the Lichess game id + side + ply ("787zsVup/black#48"), "" when unknown.
 * (each file carries its own theme dictionary, so cached files never depend on another file's version)
 * Every exported puzzle is replayed with the app's own engine; failures are dropped.
 */
import { createReadStream, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { createZstdDecompress } from 'node:zlib';
import { createInterface } from 'node:readline';
import { CATEGORIES, mainTheme } from '../src/lib/categories.ts';
import { replayPuzzle } from '../src/lib/puzzle-engine.ts';

const VERSION = 2;
const SRC = process.argv[2] ?? '../data/lichess_db_puzzle.csv.zst';
const OUT = `public/puzzles/v${VERSION}`;
const BAND_MIN = 400, BAND_MAX = 2800;
const STREAK_PER_BAND = 2500;
const STREAK_CHUNK = 320;
const THEME_PER_BAND = 250;
/** Streak pools are sorted by popularity: cap any single main motif so one pattern can't dominate a band. */
const STREAK_MOTIF_SHARE = 0.18;
const OPENING_PER_BAND = 60, OPENING_MIN = 400, OPENING_MAX_FAMILIES = 60;
const MIN_POP = 80, MIN_PLAYS = 100, MAX_RD = 90;

const band = (r: number) => Math.min(BAND_MAX, Math.max(BAND_MIN, Math.floor(r / 100) * 100));
const bands: number[] = [];
for (let b = BAND_MIN; b <= BAND_MAX; b += 100) bands.push(b);

interface Row { id: string; fen: string; moves: string; rating: number; themes: string[]; score: number; game: string; openings: string[] }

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
const streak = new Map(bands.map((b) => [b, new TopK(Math.ceil(STREAK_PER_BAND * 2))]));
const tagToCats = new Map<string, string[]>();
for (const c of CATEGORIES) for (const t of c.tags) tagToCats.set(t, [...(tagToCats.get(t) ?? []), c.id]);
const themeBuckets = new Map<string, TopK>();
const tb = (cat: string, b: number) => {
  const k = `${cat}|${b}`;
  let v = themeBuckets.get(k);
  if (!v) themeBuckets.set(k, (v = new TopK(Math.ceil(THEME_PER_BAND * 1.3))));
  return v;
};

const familyCount = new Map<string, number>();
const openingBuckets = new Map<string, TopK>();
const ob = (fam: string, b: number) => {
  const k = `${fam}|${b}`;
  let v = openingBuckets.get(k);
  if (!v) openingBuckets.set(k, (v = new TopK(Math.ceil(OPENING_PER_BAND * 1.3))));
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
  const game = (f[8] ?? '').replace(/^https:\/\/lichess\.org\/(game\/)?/, '');
  const openings = (f[9] ?? '').split(' ').filter(Boolean);
  const row: Row = { id: f[0], fen: f[1], moves: f[2], rating, themes, score, game, openings };
  const b = band(rating);
  streak.get(b)!.push(row);
  const cats = new Set<string>();
  for (const t of themes) for (const c of tagToCats.get(t) ?? []) cats.add(c);
  for (const c of cats) tb(c, b).push(row);
  if (openings[0]) {
    familyCount.set(openings[0], (familyCount.get(openings[0]) ?? 0) + 1);
    ob(openings[0], b).push(row);
  }
  if (total % 1_000_000 === 0) console.log(`${total} lignes lues, ${kept} retenues`);
}
console.log(`Total ${total} lignes, ${kept} passent le filtre qualité`);

/** Encodes rows with a per-file theme dictionary. */
function encodeFile(rows: Row[]) {
  const dict: string[] = [];
  const idx = new Map<string, number>();
  const at = (t: string) => {
    let i = idx.get(t);
    if (i === undefined) { i = dict.length; dict.push(t); idx.set(t, i); }
    return i;
  };
  const p = rows.map((r) => [r.id, r.fen, r.moves, r.rating, r.themes.map(at), r.game, r.openings.map(at)]);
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
mkdirSync(`${OUT}/o`, { recursive: true });

const streakCounts: Record<number, number> = {};
const streakChunks: Record<number, number> = {};
for (const b of bands) {
  const perMotif = new Map<string, number>();
  const cap = Math.ceil(STREAK_PER_BAND * STREAK_MOTIF_SHARE);
  const rows = streak.get(b)!.final((r) => {
    const m = mainTheme(r.themes);
    if ((perMotif.get(m) ?? 0) >= cap || !valid(r)) return false;
    perMotif.set(m, (perMotif.get(m) ?? 0) + 1);
    return true;
  }).slice(0, STREAK_PER_BAND);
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

const families = [...familyCount.entries()].filter(([, n]) => n >= OPENING_MIN).sort((a, b) => b[1] - a[1]).slice(0, OPENING_MAX_FAMILIES);
const openingCounts: Record<string, number> = {};
for (const [fam] of families) {
  const all: Row[] = [];
  for (const b of bands) all.push(...(openingBuckets.get(`${fam}|${b}`)?.final(valid).slice(0, OPENING_PER_BAND) ?? []));
  if (all.length < 100) continue;
  all.sort((a, b) => a.rating - b.rating);
  openingCounts[fam] = all.length;
  writeFileSync(`${OUT}/o/${fam}.json`, encodeFile(all));
}

const failed = [...replayCache.values()].filter((v) => !v).length;
const manifest = {
  version: VERSION,
  generatedAt: new Date().toISOString(),
  source: 'Lichess puzzle database (CC0) — database.lichess.org',
  bands,
  chunks: streakChunks,
  categories: Object.fromEntries(Object.entries(catCounts).map(([k, v]) => [k, v.total])),
  openings: openingCounts,
};
writeFileSync(`${OUT}/manifest.json`, JSON.stringify(manifest));
writeFileSync('scripts/coverage-report.json', JSON.stringify({ total, kept, replayChecked: replayCache.size, replayFailed: failed, streak: streakCounts, categories: catCounts }, null, 1));
console.log('Rejeu :', replayCache.size, 'vérifiés,', failed, 'rejetés');
console.log('Streak :', streakCounts);
console.log('Catégories :', Object.fromEntries(Object.entries(catCounts).map(([k, v]) => [k, v.total])));
