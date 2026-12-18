/** The daily session's plan and saved state (light module: used by the home screen). Conclave idea 1. */
import type { Puzzle } from './puzzle-engine';
import { dayKey, stats } from './store';

/**
 * The blocks, in order:
 * 1. warm-up: easy, short puzzles (mostly mates in 1) to get going;
 * 2. recall: dropped in the middle of the lines already learned (one position per line, 15 lines at most), play on;
 * 3. learn: one new line of the repertoire, which the player can skip;
 * 4. opening puzzles: puzzles from the repertoire's openings (the side I play);
 * 5. weakness mix.
 * Blocks 2 to 4 need a repertoire (they are left out without one).
 */
export type SessionBlock = 'warmup' | 'recall' | 'learn' | 'openPuzzles' | 'mix';
/** Blocks played on their own screen (the session shows a step card before them). */
export type SessionStep = 'recall' | 'learn';

export interface BlockDef {
  id: SessionBlock;
  name: string;
  /** Puzzles of the block (steps: 1, they are done or skipped as a whole). */
  target: number;
  desc: string;
  /** Played on its own screen, not as puzzles of the trainer. */
  step?: boolean;
  /** Part of the session only with a repertoire. */
  repertoire?: boolean;
}

/** Positions of the recall step: one per learned line, at most this many. */
export const RECALL_MAX = 15;

export const BLOCKS: BlockDef[] = [
  { id: 'warmup', name: 'Échauffement', target: 6, desc: 'Des problèmes simples, des mats en 1 surtout, pour se mettre en jambes.' },
  { id: 'recall', name: 'Mes lignes', target: 1, desc: 'Au milieu d’une de tes lignes : trouve la suite.', step: true, repertoire: true },
  { id: 'learn', name: 'Nouvelle ligne', target: 1, desc: 'Une ligne de plus dans ton répertoire, si tu en as envie.', step: true, repertoire: true },
  { id: 'openPuzzles', name: 'Problèmes d’ouverture', target: 10, desc: 'Des problèmes tirés de tes ouvertures.', repertoire: true },
  { id: 'mix', name: 'Mélange de faiblesses', target: 10, desc: 'Tes motifs fragiles, sans savoir lequel.' },
];

export interface SessionState {
  /** 3: warm-up, recall, new line, opening puzzles, weakness mix. */
  v?: number;
  day: string;
  block: number;
  /** Puzzles done per block. */
  done: Record<string, number>;
  /** Puzzles failed in the session, back 5 to 8 puzzles later. */
  requeue: { puzzle: Puzzle; at: number; tries: number; block: SessionBlock }[];
  /** Puzzles played in the session (to place the requeued ones). */
  seq: number;
  solved: number;
  total: number;
  /** Steps done or skipped today (recall, new line). */
  steps: Partial<Record<SessionStep, boolean>>;
  finished: boolean;
}

const SKEY = 'ljc:session';
const VERSION = 3;

export const hasRepertoire = () => (stats.value.rep?.chosen?.length ?? 0) > 0;
/** The blocks of today's session (without a repertoire, the opening blocks are left out). */
export const activeBlocks = (rep = hasRepertoire()) => BLOCKS.filter((b) => rep || !b.repertoire);

const fresh = (day: string): SessionState => ({ v: VERSION, day, block: 0, done: {}, requeue: [], seq: 0, solved: 0, total: 0, steps: {}, finished: false });

export function loadSession(): SessionState {
  const day = dayKey();
  try {
    const s = JSON.parse(localStorage.getItem(SKEY) ?? 'null') as (SessionState & { openingsDone?: boolean }) | null;
    if (s && s.day === day) {
      if (s.v === VERSION) return { ...s, steps: s.steps ?? {} };
      // a session started today with an older plan: keep what was played, restart the blocks from the top
      // (the blocks already full are skipped right away)
      const old = s.done ?? {};
      const migrated = fresh(day);
      migrated.done = { warmup: old.warmup ?? 0, mix: old.mix ?? 0 };
      migrated.requeue = (s.requeue ?? []).map((r) => ({ ...r, block: r.block === 'warmup' ? 'warmup' : 'mix' }));
      migrated.seq = s.seq ?? 0;
      migrated.solved = s.solved ?? 0;
      migrated.total = s.total ?? 0;
      migrated.finished = !!s.finished;
      if (s.openingsDone) migrated.steps = { recall: true, learn: true };
      return migrated;
    }
  } catch { /* */ }
  return fresh(day);
}
export function saveSession(s: SessionState) {
  try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* */ }
}
/** A step (recall, new line) is done or skipped: the session goes on after it. */
export function markStep(step: SessionStep) {
  const st = loadSession();
  st.steps = { ...st.steps, [step]: true };
  saveSession(st);
}

/** Is a block over (puzzles all played, or step done or skipped)? */
export function blockDone(st: SessionState, b: BlockDef): boolean {
  return b.step ? !!st.steps[b.id as SessionStep] : (st.done[b.id] ?? 0) >= b.target;
}

/** Total puzzles planned today (for the progress bar): the steps played on their own screens are not counted. */
export function sessionPlan(st: SessionState): { done: number; total: number } {
  const blocks = activeBlocks().filter((b) => !b.step);
  const total = blocks.reduce((n, b) => n + b.target, 0) + st.requeue.length;
  const done = blocks.reduce((n, b) => n + Math.min(st.done[b.id] ?? 0, b.target), 0);
  return { done, total: Math.max(total, done) };
}
