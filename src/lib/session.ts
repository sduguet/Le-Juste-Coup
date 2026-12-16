/** The daily session's plan and saved state (light module: used by the home screen). Conclave idea 1. */
import type { Puzzle } from './puzzle-engine';
import { dayKey } from './store';

export type SessionBlock = 'warmup' | 'openings' | 'mix' | 'new';

export const BLOCKS: { id: SessionBlock; name: string; target: number; desc: string }[] = [
  { id: 'warmup', name: 'Échauffement', target: 4, desc: 'Des motifs simples, pour aller vite.' },
  { id: 'openings', name: 'Ouvertures', target: 1, desc: 'Tes lignes à revoir.' },
  { id: 'mix', name: 'Mélange de faiblesses', target: 8, desc: 'Tes motifs fragiles, sans savoir lequel.' },
  { id: 'new', name: 'Du neuf', target: 4, desc: 'Des motifs que tu pratiques peu.' },
];

export interface SessionState {
  /** 2: blocks without the old "vieux démons" step (they stay in their own screen). */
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
  /** Openings step done or skipped today. */
  openingsDone: boolean;
  finished: boolean;
}

const SKEY = 'ljc:session';
export function loadSession(): SessionState {
  const day = dayKey();
  try {
    const s = JSON.parse(localStorage.getItem(SKEY) ?? 'null') as SessionState | null;
    if (s && s.day === day) {
      // a session saved today before the demons block was removed: shift its block index
      if (s.v !== 2) { s.block = s.block <= 1 ? s.block : s.block - 1; s.v = 2; }
      return s;
    }
  } catch { /* */ }
  return { v: 2, day, block: 0, done: {}, requeue: [], seq: 0, solved: 0, total: 0, openingsDone: false, finished: false };
}
export function saveSession(s: SessionState) {
  try { localStorage.setItem(SKEY, JSON.stringify(s)); } catch { /* */ }
}

/** Total puzzles planned today (for the progress bar). */
export function sessionPlan(st: SessionState): { done: number; total: number } {
  const total = BLOCKS.filter((b) => b.id !== 'openings').reduce((n, b) => n + b.target, 0) + st.requeue.length;
  const done = BLOCKS.filter((b) => b.id !== 'openings').reduce((n, b) => n + Math.min(st.done[b.id] ?? 0, b.target), 0);
  return { done, total: Math.max(total, done) };
}
