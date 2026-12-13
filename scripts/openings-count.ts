/**
 * Stage 1 of the openings build (conclave idea 21): counts the first moves of Lichess games.
 *
 *   curl -r 0-2500000000 https://database.lichess.org/standard/lichess_db_standard_rated_2025-10.pgn.zst \
 *     | zstd -dc --long=31 | node scripts/openings-count.ts > openings-tree.json
 *
 * Reads PGN on stdin (a truncated download is fine: zstd stops at the cut). Keeps rated games without bullet. Two sets:
 *  - "club": both players 1600–2200, for what opponents really play (reply frequencies);
 *  - "strong": both players 2000+, for which of my moves scores best.
 * Output: { games, club, strong, nodes: { "e4 e5 Nf3": [club count, strong count, strong score for the mover] } }
 */
import { createInterface } from 'node:readline';
import { ROOTS } from './openings-config.ts';

const MAX_PLY = 22;
const roots = ROOTS.map((r) => r.split(' '));

const nodes = new Map<string, [number, number, number]>();
let games = 0, club = 0, strong = 0;

const relevant = (mv: string[]) => roots.some((r) => r.every((m, i) => mv[i] === m));

function addGame(mv: string[], isClub: boolean, isStrong: boolean, result: number) {
  if (isClub) club++;
  if (isStrong) strong++;
  let key = '';
  for (let i = 0; i < Math.min(MAX_PLY, mv.length); i++) {
    key = i ? `${key} ${mv[i]}` : mv[i];
    let n = nodes.get(key);
    if (!n) { n = [0, 0, 0]; nodes.set(key, n); }
    if (isClub) n[0]++;
    if (isStrong) { n[1]++; n[2] += i % 2 === 0 ? result : 1 - result; }
  }
}

function prune(min: number) {
  for (const [k, v] of nodes) if (v[0] + v[1] < min) nodes.delete(k);
}

const input = process.stdin;
const rl = createInterface({ input, crlfDelay: Infinity });

let we = 0, be = 0, tc = '', res = '', variant = false;
let done = false;
function finish() {
  if (done) return;
  done = true;
  prune(3);
  const out: Record<string, [number, number, number]> = {};
  for (const [k, v] of nodes) out[k] = v;
  process.stdout.write(JSON.stringify({ games, club, strong, nodes: out }));
  process.stderr.write(`\n${games} games read, ${club} club, ${strong} strong, ${nodes.size} nodes\n`);
}

rl.on('line', (line) => {
  if (line.startsWith('[')) {
    if (line.startsWith('[WhiteElo ')) we = +line.slice(11, -2) || 0;
    else if (line.startsWith('[BlackElo ')) be = +line.slice(11, -2) || 0;
    else if (line.startsWith('[TimeControl ')) tc = line.slice(14, -2);
    else if (line.startsWith('[Result ')) res = line.slice(9, -2);
    else if (line.startsWith('[Variant ')) variant = true;
    return;
  }
  if (!line || !line.startsWith('1.')) return;
  games++;
  const base = parseInt(tc, 10);
  const ok = !variant && base >= 180 && (res === '1-0' || res === '0-1' || res === '1/2-1/2');
  const isClub = ok && we >= 1600 && we <= 2200 && be >= 1600 && be <= 2200;
  const isStrong = ok && we >= 2000 && be >= 2000;
  we = be = 0; tc = ''; variant = false;
  if (isClub || isStrong) {
    const mv = line.replace(/\{[^}]*\}/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter((t) => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t)).slice(0, MAX_PLY).map((t) => t.replace(/[?!]+$/, ''));
    if (mv.length >= 8 && relevant(mv)) addGame(mv, isClub, isStrong, res === '1-0' ? 1 : res === '0-1' ? 0 : 0.5);
  }
  res = '';
  if (games % 2_000_000 === 0) { prune(2); process.stderr.write(`${games} games, ${nodes.size} nodes\r`); }
});
rl.on('close', finish);
