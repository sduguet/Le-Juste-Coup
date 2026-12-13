/**
 * Stage 2 of the openings build (conclave idea 21): turns the move counts of openings-count.ts into
 * the lines of each opening, written to public/data/openings/{id}.json.
 *
 *   node scripts/openings-build.ts openings-tree.json path/to/chess-openings
 *
 * - My moves: among the moves club players really play (≥ 10 % or well tested), the best scored by 2000+ players.
 * - Their replies: every reply played ≥ 5 % of the time by 1600–2200 players (rarer ones are cut).
 * - Lines stop around move 10, or when the position gets rare. The first 6 moves are learned first,
 *   the rest once the line is known (extension).
 * - Names come from lichess-org/chess-openings (CC0); the ideas are handwritten (openings-ideas.ts).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { OPENINGS } from './openings-config.ts';
import { IDEAS } from './openings-ideas.ts';

const [treePath = 'openings-tree.json', tsvDir = 'chess-openings'] = process.argv.slice(2);
const tree = JSON.parse(readFileSync(treePath, 'utf8')) as { nodes: Record<string, [number, number, number]> };
const nodes = tree.nodes;

const MAX_PLY = 20, BASE_PLY = 12, MIN_GAMES = 60, REPLY_SHARE = 0.05, MY_SHARE = 0.2, MIN_PROB = 0.003, MAX_LINES = 10;

// children index
const kids = new Map<string, { m: string; n: number; nq: number; sq: number }[]>();
for (const [k, v] of Object.entries(nodes)) {
  const i = k.lastIndexOf(' ');
  const parent = i < 0 ? '' : k.slice(0, i);
  const m = i < 0 ? k : k.slice(i + 1);
  if (!kids.has(parent)) kids.set(parent, []);
  kids.get(parent)!.push({ m, n: v[0], nq: v[1], sq: v[2] });
}
const count = (k: string) => (k ? nodes[k]?.[0] ?? 0 : Infinity);

// opening names (chess-openings TSV: eco, name, pgn)
const names: { moves: string; name: string }[] = [];
for (const f of ['a', 'b', 'c', 'd', 'e']) {
  for (const row of readFileSync(`${tsvDir}/${f}.tsv`, 'utf8').split('\n').slice(1)) {
    const [, name, pgn] = row.split('\t');
    if (!pgn) continue;
    names.push({ moves: pgn.replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(Boolean).join(' '), name });
  }
}
names.sort((a, b) => b.moves.length - a.moves.length);
const nameOf = (moves: string[]) => {
  const s = moves.join(' ');
  return names.find((n) => s === n.moves || s.startsWith(n.moves + ' '))?.name ?? '';
};

// French reading of the English names: "Two Knights Defense" → "Défense des deux cavaliers"
const HEADS: Record<string, string> = { Defense: 'Défense', Variation: 'Variante', Attack: 'Attaque', Gambit: 'Gambit', System: 'Système', Line: 'Ligne', Opening: 'Ouverture', Game: 'Partie', Formation: 'Formation' };
const WORDS: [RegExp, string][] = [
  [/^Exchange Variation$/, 'Variante d’échange'], [/^Advance Variation$/, 'Variante d’avance'], [/^Main Line$/, 'Ligne principale'],
  [/^Two Knights/, 'des deux cavaliers'], [/^Four Knights/, 'des quatre cavaliers'], [/^Three Knights/, 'des trois cavaliers'],
  [/^Classical/, 'classique'], [/^Modern/, 'moderne'], [/^Closed/, 'fermée'], [/^Open/, 'ouverte'], [/^Normal/, 'normale'],
  [/^Queen's Knight/, 'du cavalier dame'], [/^King's Knight/, 'du cavalier roi'], [/^Fianchetto/, 'fianchetto'], [/^Hungarian/, 'hongroise'],
  [/^Accepted$/, 'accepté'], [/^Declined$/, 'refusé'],
];
function frPart(p: string): string {
  for (const [re, w] of WORDS) if (re.test(p) && !/ /.test(w) === false && re.source.endsWith('$')) return w;
  const m = p.match(/^(.*) (Defense|Variation|Attack|Gambit|System|Line|Opening|Game|Formation)$/);
  if (!m) return WORDS.reduce((x, [re, w]) => x.replace(re, w), p);
  const rest = WORDS.reduce((x, [re, w]) => x.replace(re, w), m[1]);
  return `${HEADS[m[2]]} ${rest}`;
}
const fr = (s: string) => s.split(',').map((x) => frPart(x.trim())).join(' · ');

/** Stable short id of a line (FNV-1a of its moves): learned lines keep their progress across rebuilds. */
const hash = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); };

interface Line { moves: string[]; prob: number }

function build(o: (typeof OPENINGS)[number]) {
  const me = o.color === 'w' ? 0 : 1;
  const lines: Line[] = [];
  const walk = (moves: string[], prob: number) => {
    const key = moves.join(' ');
    const ply = moves.length;
    const ch = (kids.get(key) ?? []).filter((c) => c.n > 0);
    const total = ch.reduce((s, c) => s + c.n, 0);
    if (ply >= MAX_PLY || count(key) < MIN_GAMES || !total) { lines.push({ moves, prob }); return; }
    if (ply % 2 === me) {
      const pref = o.prefer?.[key];
      let pick = pref ? ch.find((c) => c.m === pref) : undefined;
      if (!pick) {
        // the moves club players really play, then the one that scores best at 2000+ (smoothed towards 50 %)
        const top = [...ch].sort((a, b) => b.n - a.n);
        const cand = top.filter((c, i) => i === 0 || c.n / total >= MY_SHARE);
        const score = (c: (typeof ch)[number]) => (c.nq >= 30 ? (c.sq + 25) / (c.nq + 50) : 0.5) + 0.1 * (c.n / total);
        pick = [...cand].sort((a, b) => score(b) - score(a))[0];
      }
      if (!pick) { lines.push({ moves, prob }); return; }
      walk([...moves, pick.m], prob);
    } else {
      const replies = ch.filter((c) => c.n / total >= REPLY_SHARE && prob * (c.n / total) >= MIN_PROB);
      if (!replies.length) { lines.push({ moves, prob }); return; }
      for (const r of replies) walk([...moves, r.m], prob * (r.n / total));
    }
  };
  // roots: forced moves of the opening (their share counts for the probability of the line)
  for (const root of o.roots) walk(root.split(' '), 1);
  // end every line on my move, keep the main ones
  const out = lines
    .map((l) => ({ ...l, moves: l.moves.length % 2 === (me === 0 ? 1 : 0) ? l.moves : l.moves.slice(0, -1) }))
    .filter((l, i, all) => l.moves.length >= 8 && all.findIndex((x) => x.moves.join(' ') === l.moves.join(' ')) === i)
    .sort((a, b) => b.prob - a.prob)
    .slice(0, MAX_LINES);
  const ideas = IDEAS[o.id];
  return {
    id: o.id, name: o.name, color: o.color, family: o.family, version: 1,
    ideas: ideas?.opening ?? [],
    lines: out.map((l) => {
      const full = nameOf(l.moves);
      const sub = full.includes(':') ? fr(full.split(':').slice(1).join(':').trim()) : '';
      // the first ~6 moves are learned first (ending on my move), the rest once the line is known
      const base = Math.min(l.moves.length, BASE_PLY + (me === 0 ? 1 : 0));
      const lineIdeas = ideas?.lines.find((x) => x.match.every((m, j) => l.moves[j] === m || m === '*'))?.ideas ?? [];
      return {
        id: `${o.id}-${hash(l.moves.join(' '))}`,
        name: sub || o.name,
        eco: full,
        moves: l.moves,
        base,
        share: Math.round(l.prob * 1000) / 10,
        ideas: lineIdeas,
      };
    }),
  };
}

mkdirSync(new URL('../public/data/openings/', import.meta.url), { recursive: true });
const index = [];
for (const o of OPENINGS) {
  const data = build(o);
  writeFileSync(new URL(`../public/data/openings/${o.id}.json`, import.meta.url), JSON.stringify(data));
  index.push({ id: o.id, name: o.name, color: o.color, family: o.family, lines: data.lines.length, desc: data.ideas[0] ?? '' });
  console.error(`\n${o.name} (${data.lines.length} lines)`);
  for (const l of data.lines) console.error(`  ${l.share}%  ${l.name}  [${l.base}/${l.moves.length}]  ${l.moves.join(' ')}${l.ideas.length ? '' : '  (no ideas)'}`);
}
writeFileSync(new URL('../public/data/openings/index.json', import.meta.url), JSON.stringify(index));
