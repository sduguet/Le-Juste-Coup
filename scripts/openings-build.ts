/**
 * Stage 2 of the openings build (conclave idea 21): turns the move counts of openings-count.ts into
 * the lines of each opening, written to public/data/openings/{id}.json.
 *
 *   node scripts/openings-build.ts openings-tree.json path/to/chess-openings [--keep]
 *
 * --keep: the lines already in public/data/openings are kept as they are (same ids: learned lines keep their
 *   progress) and only the variants are (re)computed around them. Use it when the games sample changed.
 *
 * - My moves: among the moves club players really play (≥ 10 % or well tested), the best scored by 2000+ players.
 * - Their replies: every reply played ≥ 5 % of the time by 1600–2200 players (rarer ones are cut).
 * - Lines stop around move 10, or when the position gets rare. The first 6 moves are learned first,
 *   the rest once the line is known (extension).
 * - Names come from lichess-org/chess-openings (CC0); the ideas are handwritten (openings-ideas.ts).
 * - Variants ("choices"): where club players often play another move than mine (≥ 8 %), that move is kept as an
 *   option with its own lines; the player picks his move in the app. The default lines are unchanged.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { OPENINGS } from './openings-config.ts';
import { IDEAS } from './openings-ideas.ts';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const KEEP = process.argv.includes('--keep');
const [treePath = 'openings-tree.json', tsvDir = 'chess-openings'] = args;
const tree = JSON.parse(readFileSync(treePath, 'utf8')) as { nodes: Record<string, [number, number, number]> };
const nodes = tree.nodes;

const MAX_PLY = 20, BASE_PLY = 12, MIN_GAMES = 60, REPLY_SHARE = 0.05, MY_SHARE = 0.2, MIN_PROB = 0.003, MAX_LINES = 10;
/** Variants: share of club games for another move of mine, how often the position must be reached, how many. */
const ALT_SHARE = 0.08, ALT_MIN_PROB = 0.02, ALT_MAX = 3, ALT_MAX_PLY = 14, ALT_MIN_LINES = 4;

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

type Kid = { m: string; n: number; nq: number; sq: number };

interface OutLine { id: string; name: string; eco: string; moves: string[]; base: number; share: number; ideas: string[] }
interface OutChoice { at: string; def: string; options: { move: string; share: number; name: string }[] }

/** The default lines of a built file (those that follow the default move at every choice). */
function defaultLines(f: { lines: OutLine[]; choices?: OutChoice[] }): OutLine[] {
  return f.lines.filter((l) => (f.choices ?? []).every((c) => {
    const at = c.at.split(' ');
    return l.moves.length <= at.length || !at.every((m, i) => l.moves[i] === m) || l.moves[at.length] === c.def;
  }));
}

function build(o: (typeof OPENINGS)[number]) {
  const me = o.color === 'w' ? 0 : 1;
  // --keep: the current default lines stay, and my moves in them are the preferred ones
  const prevPath = new URL(`../public/data/openings/${o.id}.json`, import.meta.url);
  const kept: OutLine[] | null = KEEP && existsSync(prevPath) ? defaultLines(JSON.parse(readFileSync(prevPath, 'utf8'))) : null;
  const prefer: Record<string, string> = { ...(o.prefer ?? {}) };
  for (const l of kept ?? []) for (let i = me; i < l.moves.length; i += 2) prefer[l.moves.slice(0, i).join(' ')] ??= l.moves[i];
  /** Children of a position that are worth reading (null: the line stops there). */
  const childrenOf = (moves: string[]) => {
    const key = moves.join(' ');
    const ch = (kids.get(key) ?? []).filter((c) => c.n > 0);
    const total = ch.reduce((s, c) => s + c.n, 0);
    if (moves.length >= MAX_PLY || count(key) < MIN_GAMES || !total) return null;
    return { key, ch, total };
  };
  /** My move in a position: the preferred one, else the best of the moves club players really play. */
  const pickMine = (key: string, ch: Kid[], total: number) => {
    const pref = prefer[key];
    let pick = pref ? ch.find((c) => c.m === pref) : undefined;
    if (!pick) {
      // the moves club players really play, then the one that scores best at 2000+ (smoothed towards 50 %)
      const top = [...ch].sort((a, b) => b.n - a.n);
      const cand = top.filter((c, i) => i === 0 || c.n / total >= MY_SHARE);
      const score = (c: Kid) => (c.nq >= 30 ? (c.sq + 25) / (c.nq + 50) : 0.5) + 0.1 * (c.n / total);
      pick = [...cand].sort((a, b) => score(b) - score(a))[0];
    }
    return pick;
  };
  const walk = (moves: string[], prob: number, lines: Line[]) => {
    const kids = childrenOf(moves);
    if (!kids) { lines.push({ moves, prob }); return; }
    const { key, ch, total } = kids;
    if (moves.length % 2 === me) {
      const pick = pickMine(key, ch, total);
      if (!pick) { lines.push({ moves, prob }); return; }
      walk([...moves, pick.m], prob, lines);
    } else {
      const replies = ch.filter((c) => c.n / total >= REPLY_SHARE && prob * (c.n / total) >= MIN_PROB);
      if (!replies.length) { lines.push({ moves, prob }); return; }
      for (const r of replies) walk([...moves, r.m], prob * (r.n / total), lines);
    }
  };
  // end every line on my move, keep the main ones
  const finish = (lines: Line[], max: number) => lines
    .map((l) => ({ ...l, moves: l.moves.length % 2 === (me === 0 ? 1 : 0) ? l.moves : l.moves.slice(0, -1) }))
    .filter((l, i, all) => l.moves.length >= 8 && all.findIndex((x) => x.moves.join(' ') === l.moves.join(' ')) === i)
    .sort((a, b) => b.prob - a.prob)
    .slice(0, max);
  // roots: forced moves of the opening (their share counts for the probability of the line)
  const lines: Line[] = [];
  for (const root of o.roots) walk(root.split(' '), 1, lines);
  const out = kept ? kept.map((l) => ({ moves: l.moves, prob: l.share / 100 })) : finish(lines, MAX_LINES);

  // variants: other moves of mine that club players often play, each with its own lines
  const choices: { at: string; def: string; options: { move: string; share: number; name: string }[] }[] = [];
  const extra: Line[] = [];
  const seen = new Set<string>();
  const through = (key: string) => [...out, ...extra].filter((l) => l.moves.join(' ').startsWith(key + ' ')).length;
  const explore = (moves: string[], prob: number) => {
    const kids = childrenOf(moves);
    if (!kids) return;
    const { key, ch, total } = kids;
    if (moves.length % 2 === me) {
      const pick = pickMine(key, ch, total);
      if (!pick) return;
      if (prob >= ALT_MIN_PROB && moves.length < ALT_MAX_PLY && !seen.has(key)) {
        seen.add(key);
        const alts = ch.filter((c) => c !== pick && c.n / total >= ALT_SHARE && c.n >= MIN_GAMES).sort((a, b) => b.n - a.n).slice(0, ALT_MAX);
        const k = Math.min(MAX_LINES, Math.max(ALT_MIN_LINES, through(key)));
        const options = [pick, ...alts].map((c) => {
          const full = nameOf([...moves, c.m]);
          return { move: c.m, share: Math.round((c.n / total) * 100), name: full.includes(':') ? fr(full.split(':').slice(1).join(':').trim()) : '' };
        });
        const kept: typeof alts = [];
        for (const a of alts) {
          const sub: Line[] = [];
          walk([...moves, a.m], prob, sub);
          const got = finish(sub, k);
          if (!got.length) continue;
          kept.push(a);
          extra.push(...got);
        }
        if (kept.length) choices.push({ at: key, def: pick.m, options: options.filter((x) => x.move === pick.m || kept.some((a) => a.m === x.move)) });
        for (const a of kept) explore([...moves, a.m], prob);
      }
      explore([...moves, pick.m], prob);
    } else {
      for (const r of ch.filter((c) => c.n / total >= REPLY_SHARE && prob * (c.n / total) >= MIN_PROB)) explore([...moves, r.m], prob * (r.n / total));
    }
  };
  for (const root of o.roots) explore(root.split(' '), 1);
  let all = [...out, ...extra.filter((l, i, xs) => !out.some((x) => x.moves.join(' ') === l.moves.join(' ')) && xs.findIndex((x) => x.moves.join(' ') === l.moves.join(' ')) === i)];
  // a choice is only offered where my default move has lines too; the variant lines of a dropped choice go with it
  let usable = choices;
  for (;;) {
    const next = usable.filter((c) => all.some((l) => `${l.moves.join(' ')} `.startsWith(`${c.at} ${c.def} `)));
    const dropped = usable.filter((c) => !next.includes(c));
    usable = next;
    if (!dropped.length) break;
    all = all.filter((l) => !dropped.some((c) => `${l.moves.join(' ')} `.startsWith(`${c.at} `) && l.moves[c.at.split(' ').length] !== c.def));
  }
  usable.sort((a, b) => a.at.split(' ').length - b.at.split(' ').length || a.at.localeCompare(b.at));
  const ideas = IDEAS[o.id];
  return {
    nDefault: out.length,
    id: o.id, name: o.name, color: o.color, family: o.family, version: 1,
    ideas: ideas?.opening ?? [],
    choices: usable,
    lines: all.map((l, i): OutLine => {
      if (kept && i < kept.length) return kept[i];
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
  const { nDefault, ...data } = build(o);
  writeFileSync(new URL(`../public/data/openings/${o.id}.json`, import.meta.url), JSON.stringify(data));
  index.push({ id: o.id, name: o.name, color: o.color, family: o.family, lines: nDefault, desc: data.ideas[0] ?? '' });
  console.error(`\n${o.name} (${data.lines.length} lines, ${data.choices.length} choices)`);
  for (const c of data.choices) console.error(`  choice after ${c.at}: ${c.options.map((x) => `${x.move} ${x.share}%`).join(', ')}`);
  for (const l of data.lines) console.error(`  ${l.share}%  ${l.name}  [${l.base}/${l.moves.length}]  ${l.moves.join(' ')}${l.ideas.length ? '' : '  (no ideas)'}`);
}
writeFileSync(new URL('../public/data/openings/index.json', import.meta.url), JSON.stringify(index));
