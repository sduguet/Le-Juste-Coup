/**
 * Lines to learn by heart, reviewed node by node (conclave ideas 21 and 22).
 * A "node" is a position of the line where it is my move: it has its own card on the same ladder as the
 * demons (1, 3, 7, 16, 35, 90 days). An error only sends that node back, the rest of the line keeps its rhythm.
 * Openings: lines of my repertoire (learned 6 moves first, extended once known). Endgames: reference positions.
 */
import { Chess } from 'chess.js';
import { dayKey, stats, updateStats } from './store';
import { addDays, newCard, schedule, type Card, type Grade } from './srs';

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** At most 3 new lines (or extensions) a day. */
export const NEW_PER_DAY = 3;
/** Once every node of the first part reached this rung (J+7), the line grows to its full length. */
export const EXTEND_STEP = 2;

export interface OpeningIndexItem { id: string; name: string; color: 'w' | 'b'; family: string; lines: number; desc: string }
export interface OpeningLine { id: string; name: string; eco: string; moves: string[]; base: number; share: number; ideas: string[] }
/** A variant choice: a position where I can play another move than the default one (each option has its own lines). */
export interface OpeningChoice { at: string; def: string; options: { move: string; share: number; name: string }[] }
export interface OpeningFile { id: string; name: string; color: 'w' | 'b'; family: string; ideas: string[]; lines: OpeningLine[]; choices?: OpeningChoice[] }
export interface EndgamePos { id: string; name: string; group: string; goal: 'win' | 'draw'; fen: string; color: 'w' | 'b'; moves: string[]; alts: Record<string, string[]>; ideas: string[] }

export type LineKind = 'openings' | 'endgames';

/** One line to play: where it starts, my side, the moves, how far it is learned. */
export interface Drill {
  kind: LineKind;
  id: string;
  /** Opening id (openings) or position id (endgames). */
  group: string;
  title: string;
  sub: string;
  fen: string;
  color: 'w' | 'b';
  moves: string[];
  /** Plies played in this drill (base part, or full line once extended). */
  upTo: number;
  /** First ply that is new (an extension starts after the base). */
  from: number;
  ideas: string[];
  /** Other moves that are also right (endgames), by ply: uci list. */
  alts?: Record<string, string[]>;
  family?: string;
  goal?: 'win' | 'draw';
}

const cache = new Map<string, Promise<any>>();
function getJson<T>(url: string): Promise<T> {
  if (!cache.has(url)) {
    const p = fetch(url).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); });
    p.catch(() => cache.delete(url));
    cache.set(url, p);
  }
  return cache.get(url)!;
}
export const loadOpeningIndex = () => getJson<OpeningIndexItem[]>('/data/openings/index.json');
export const loadOpening = (id: string) => getJson<OpeningFile>(`/data/openings/${id}.json`);
export const loadEndgames = () => getJson<{ positions: EndgamePos[] }>('/data/endgames.json').then((d) => d.positions);

/* ---------- cards ---------- */

export const nodeKey = (d: Pick<Drill, 'kind' | 'group' | 'moves' | 'id'>, ply: number) =>
  d.kind === 'openings' ? `${d.group}|${d.moves.slice(0, ply).join(' ')}` : `${d.id}|${ply}`;

const turnOf = (fen: string) => (fen.split(' ')[1] === 'b' ? 'b' : 'w');
/** Plies of the drill where it is my move. */
export function myPlies(d: Pick<Drill, 'fen' | 'color'>, upTo: number, from = 0): number[] {
  const first = turnOf(d.fen) === d.color ? 0 : 1;
  const out: number[] = [];
  for (let i = first; i < upTo; i += 2) if (i >= from) out.push(i);
  return out;
}

const box = (kind: LineKind) => (kind === 'openings' ? stats.value.rep : stats.value.endgames);
export const cardsOf = (kind: LineKind): Record<string, Card> => box(kind)?.cards ?? {};
export const learnedOf = (kind: LineKind): Record<string, string> => box(kind)?.learned ?? {};

export function newToday(): number {
  return stats.value.rep?.newByDay?.[dayKey()] ?? 0;
}

function patchBox(kind: LineKind, f: (b: { cards: Record<string, Card>; learned: Record<string, string> }) => void) {
  updateStats((s) => {
    if (kind === 'openings') {
      const rep = { ...s.rep, cards: { ...s.rep.cards }, learned: { ...s.rep.learned }, newByDay: { ...s.rep.newByDay } };
      f(rep);
      return { rep };
    }
    const eg = { ...s.endgames, cards: { ...s.endgames.cards }, learned: { ...s.endgames.learned } };
    f(eg);
    return { endgames: eg };
  });
}

/** Grades one node of a review. Not due yet: only an error moves it (back down the ladder). */
export function gradeNode(d: Drill, ply: number, grade: Grade) {
  const k = nodeKey(d, ply);
  const t = dayKey();
  patchBox(d.kind, (b) => {
    const c = b.cards[k];
    if (!c) { b.cards[k] = grade === 'fail' ? schedule(undefined, 'fail', t)! : newCard(t); return; }
    if (grade !== 'fail' && c.due > t) return;
    // a node that reaches the end of the ladder stays known: it comes back every 90 days
    b.cards[k] = schedule(c, grade, t) ?? { step: c.step, due: addDays(t, 90), lapses: c.lapses };
  });
}

/** A line (or its extension) has just been learned: its new nodes get a card, back tomorrow. */
export function markLearned(d: Drill, errors: Set<number>) {
  const t = dayKey();
  patchBox(d.kind, (b) => {
    for (const ply of myPlies(d, d.upTo, d.from)) {
      const k = nodeKey(d, ply);
      if (errors.has(ply)) b.cards[k] = schedule(b.cards[k], 'fail', t)!;
      else if (!b.cards[k]) b.cards[k] = newCard(t);
    }
    const ext = d.from > 0;
    b.learned[ext ? `${d.id}+` : d.id] = t;
    if (d.kind === 'openings') {
      const nb = (b as any).newByDay as Record<string, number>;
      nb[t] = (nb[t] ?? 0) + 1;
      for (const day of Object.keys(nb)) if (day < addDays(t, -30)) delete nb[day];
    }
  });
}

/* ---------- variants ---------- */

const prefKey = (o: Pick<OpeningFile, 'id'>, c: OpeningChoice) => `${o.id}|${c.at}`;
const split = (s: string) => (s ? s.split(' ') : []);
/** My move at a choice: the one I picked, else the default. */
export function chosenMove(o: OpeningFile, c: OpeningChoice): string {
  const m = stats.value.rep?.prefer?.[prefKey(o, c)];
  return m && c.options.some((x) => x.move === m) ? m : c.def;
}
/** Does this sequence follow my choices (at every choice it goes through)? */
function follows(o: OpeningFile, moves: string[], except?: OpeningChoice): boolean {
  return (o.choices ?? []).every((c) => {
    if (c === except) return true;
    const at = split(c.at);
    if (moves.length <= at.length || !at.every((m, i) => moves[i] === m)) return true;
    return moves[at.length] === chosenMove(o, c);
  });
}
/** The lines of my repertoire in this opening: those that follow my variant choices. */
export const activeLines = (o: OpeningFile): OpeningLine[] => o.lines.filter((l) => follows(o, l.moves));
/** The choices I can meet: their position follows my other choices. */
export const reachableChoices = (o: OpeningFile): OpeningChoice[] =>
  (o.choices ?? []).filter((c) => follows(o, split(c.at), c)).sort((a, b) => split(a.at).length - split(b.at).length || a.at.localeCompare(b.at));
export function setChoice(o: OpeningFile, c: OpeningChoice, move: string) {
  updateStats((s) => {
    const prefer = { ...(s.rep.prefer ?? {}) };
    if (move === c.def) delete prefer[prefKey(o, c)];
    else prefer[prefKey(o, c)] = move;
    return { rep: { ...s.rep, prefer } };
  });
}

/* ---------- drills ---------- */

export function openingDrill(o: OpeningFile, l: OpeningLine): { drill: Drill; state: 'new' | 'extend' | 'learned' } {
  const learned = learnedOf('openings');
  const cards = cardsOf('openings');
  const base: Drill = {
    kind: 'openings', id: l.id, group: o.id, title: o.name, sub: l.name, fen: START_FEN, color: o.color,
    moves: l.moves, upTo: l.base, from: 0, ideas: l.ideas.length ? l.ideas : o.ideas, family: o.family,
  };
  if (!learned[l.id]) return { drill: base, state: 'new' };
  if (learned[`${l.id}+`] || l.moves.length <= l.base) return { drill: { ...base, upTo: l.moves.length }, state: 'learned' };
  const ready = myPlies(base, l.base).every((p) => (cards[nodeKey(base, p)]?.step ?? 0) >= EXTEND_STEP);
  return ready ? { drill: { ...base, upTo: l.moves.length, from: l.base }, state: 'extend' } : { drill: base, state: 'learned' };
}

export function endgameDrill(e: EndgamePos): { drill: Drill; state: 'new' | 'learned' } {
  const drill: Drill = {
    kind: 'endgames', id: e.id, group: e.group, title: e.name, sub: e.goal === 'win' ? 'Gagner' : 'Faire nulle', fen: e.fen, color: e.color,
    moves: e.moves, upTo: e.moves.length, from: 0, ideas: e.ideas, alts: e.alts, goal: e.goal,
  };
  return { drill, state: learnedOf('endgames')[e.id] ? 'learned' : 'new' };
}

/** Due nodes of a learned drill (today or earlier). */
export function dueCount(d: Drill, today = dayKey()): number {
  const cards = cardsOf(d.kind);
  return myPlies(d, d.upTo).filter((p) => { const c = cards[nodeKey(d, p)]; return c && c.due <= today; }).length;
}
export function earliestDue(d: Drill): string {
  const cards = cardsOf(d.kind);
  return myPlies(d, d.upTo).map((p) => cards[nodeKey(d, p)]?.due ?? '9999').sort()[0] ?? '9999';
}

export interface QueueItem { drill: Drill; mode: 'learn' | 'review' }

/** The openings queue: lines due today first, then new lines (and extensions) within today's limit. */
export async function openingsQueue(opts: { maxReview?: number; maxNew?: number; only?: string } = {}): Promise<QueueItem[]> {
  const chosen = opts.only ? [opts.only] : stats.value.rep?.chosen ?? [];
  const files = await Promise.all(chosen.map((id) => loadOpening(id).catch(() => null)));
  if (chosen.length && files.every((f) => !f)) throw new Error('openings unavailable');
  const review: { d: Drill; due: string }[] = [];
  const fresh: QueueItem[] = [];
  for (const o of files) {
    if (!o) continue;
    for (const l of activeLines(o)) {
      const { drill, state } = openingDrill(o, l);
      if (state === 'new' || state === 'extend') fresh.push({ drill, mode: 'learn' });
      // an extension is learned on top of a known base: review the base too if due
      const known = state === 'extend' ? { ...drill, upTo: l.base, from: 0 } : drill;
      if (state !== 'new' && dueCount(known) > 0) review.push({ d: known, due: earliestDue(known) });
    }
  }
  review.sort((a, b) => a.due.localeCompare(b.due));
  // extensions first (they build on what is known), then new lines by frequency (file order)
  fresh.sort((a, b) => (b.drill.from > 0 ? 1 : 0) - (a.drill.from > 0 ? 1 : 0));
  const left = Math.max(0, Math.min(opts.maxNew ?? NEW_PER_DAY, NEW_PER_DAY - newToday()));
  return [
    ...review.slice(0, opts.maxReview ?? 99).map((r) => ({ drill: r.d, mode: 'review' as const })),
    ...fresh.slice(0, left),
  ];
}

export async function endgamesQueue(only?: string): Promise<QueueItem[]> {
  const all = await loadEndgames();
  const list = all.filter((e) => !only || e.id === only).map(endgameDrill);
  if (only) return list.map(({ drill, state }) => ({ drill, mode: state === 'new' ? 'learn' : 'review' }));
  const due = list.filter((x) => x.state === 'learned' && dueCount(x.drill) > 0).sort((a, b) => earliestDue(a.drill).localeCompare(earliestDue(b.drill)));
  return due.map(({ drill }) => ({ drill, mode: 'review' }));
}

/** SAN → uci on a position, for arrows and comparisons. */
export function sanToUci(fen: string, san: string): string | null {
  try {
    const c = new Chess(fen);
    const m = c.move(san);
    return m.from + m.to + (m.promotion ?? '');
  } catch { return null; }
}

/* ---------- recall (daily session): dropped in the middle of a learned line ---------- */

/** A learned line, up to the part already known (an extension not learned yet: its base only). */
export interface KnownLine { drill: Drill; upTo: number }
/** A recall question: the line, and the ply (my move) where it starts. */
export interface RecallQ { line: KnownLine; start: number }

/** The lines already learned in the chosen openings (all of them, or only `only`). */
export async function knownLines(only?: string[]): Promise<KnownLine[]> {
  const ids = only ?? stats.value.rep?.chosen ?? [];
  const files = await Promise.all(ids.map((id) => loadOpening(id).catch(() => null)));
  // nothing could load (offline): say so instead of « no learned line »
  if (ids.length && files.every((f) => !f)) throw new Error('openings unavailable');
  const out: KnownLine[] = [];
  const seen = new Set<string>();
  for (const o of files) {
    if (!o) continue;
    for (const l of activeLines(o)) {
      const { drill, state } = openingDrill(o, l);
      if (state === 'new') continue;
      const upTo = state === 'extend' ? l.base : drill.upTo;
      // two lines whose known parts are the same moves would ask the same thing twice
      const k = `${o.id}|${drill.moves.slice(0, upTo).join(' ')}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push({ drill, upTo });
    }
  }
  return out;
}

/**
 * Where to drop the player in a line: one of my moves in the middle (never the first two plies), leaving if possible
 * at least two of my moves to find. When a position of the line is due, the start is at or before it, so it is asked.
 */
export function recallStart(line: KnownLine, rand: () => number = Math.random, today = dayKey()): number {
  const plies = myPlies(line.drill, line.upTo);
  const deep = plies.filter((p) => p >= 2);
  const roomy = deep.filter((p) => plies.filter((x) => x >= p).length >= 2);
  // really in the middle: past the first third of the line when possible
  const middle = roomy.filter((p) => p >= Math.floor(line.upTo / 3));
  let from = middle.length ? middle : roomy.length ? roomy : deep.length ? deep : plies;
  const cards = cardsOf(line.drill.kind);
  const due = plies.find((p) => { const c = cards[nodeKey(line.drill, p)]; return !!c && c.due <= today; });
  if (due !== undefined) {
    const before = from.filter((p) => p <= due);
    from = before.length ? before : [due];
  }
  return from[Math.floor(rand() * from.length)];
}

/**
 * The recall questions of the day: one per learned line, `max` lines at most, in a random order.
 * Too many lines: those with a position due come first (earliest first), the others are drawn at random.
 */
export function recallQuestions(lines: KnownLine[], max: number, rand: () => number = Math.random, today = dayKey()): RecallQ[] {
  const shuffle = <T,>(xs: T[]) => {
    const a = [...xs];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const dueOf = (l: KnownLine) => (dueCount({ ...l.drill, upTo: l.upTo }, today) > 0 ? earliestDue({ ...l.drill, upTo: l.upTo }) : null);
  const withDue = lines.map((l) => ({ l, due: dueOf(l) }));
  const due = withDue.filter((x) => x.due).sort((a, b) => a.due!.localeCompare(b.due!)).map((x) => x.l);
  const rest = shuffle(withDue.filter((x) => !x.due).map((x) => x.l));
  const picked = [...due, ...rest].slice(0, Math.max(0, max));
  return shuffle(picked).map((line) => ({ line, start: recallStart(line, rand, today) }));
}
