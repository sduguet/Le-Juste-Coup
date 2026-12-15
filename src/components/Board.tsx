import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { Chess, type Square } from 'chess.js';
import { Check, Cross, Star } from './Icons';
import { holdScreenAwake } from '../lib/wakelock';

type Color = 'w' | 'b';
type PType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
interface BP { id: number; sq: string; color: Color; type: PType; gone?: boolean; enter?: number }

export type Mark = 'hint' | 'good' | 'bad' | 'check';
export interface Arrow { from: string; to: string; color?: 'green' | 'red' | 'blue' | 'gold' | 'ghost' }

export interface BoardProps {
  fen: string;
  /** changes whenever a new puzzle is loaded (resets piece identities and plays the intro animation) */
  boardKey: string | number;
  orientation: Color;
  movable: boolean;
  lastMove?: [string, string] | null;
  marks?: Record<string, Mark>;
  badge?: { sq: string; kind: 'good' | 'bad' | 'win' } | null;
  arrows?: Arrow[];
  shake?: number;
  autoQueen?: boolean;
  coords?: boolean;
  showLegal?: boolean;
  /** Blind calculation: the shown position is imagined, so any move of the player's pieces is accepted (checked by the caller). */
  freeMoves?: boolean;
  onMove: (uci: string) => void;
}

const FILES = 'abcdefgh';
const PROMO_NAMES: Record<string, string> = { q: 'Dame', n: 'Cavalier', r: 'Tour', b: 'Fou' };
let nextId = 1;

function parseFen(fen: string) {
  const out: { sq: string; color: Color; type: PType }[] = [];
  const rows = fen.split(' ')[0].split('/');
  rows.forEach((row, i) => {
    let f = 0;
    for (const ch of row) {
      if (/\d/.test(ch)) f += +ch;
      else {
        out.push({ sq: FILES[f] + (8 - i), color: ch === ch.toUpperCase() ? 'w' : 'b', type: ch.toLowerCase() as PType });
        f++;
      }
    }
  });
  return out;
}

const dist = (a: string, b: string) => Math.abs(a.charCodeAt(0) - b.charCodeAt(0)) + Math.abs(+a[1] - +b[1]);

/** Keeps piece identities between positions so moves animate as slides. */
function diffPieces(prev: BP[], fen: string, lastMove?: [string, string] | null): BP[] {
  const next = parseFen(fen);
  const old = prev.filter((p) => !p.gone);
  const usedOld = new Set<number>();
  const result: (BP | null)[] = next.map(() => null);
  // 1. unchanged squares
  next.forEach((n, i) => {
    const o = old.find((p) => !usedOld.has(p.id) && p.sq === n.sq && p.color === n.color && p.type === n.type);
    if (o) { usedOld.add(o.id); result[i] = { ...o }; }
  });
  // 2. the piece that just moved (handles promotion type change)
  if (lastMove) {
    const i = next.findIndex((n, k) => !result[k] && n.sq === lastMove[1]);
    if (i >= 0) {
      const o = old.find((p) => !usedOld.has(p.id) && p.sq === lastMove[0] && p.color === next[i].color);
      if (o) { usedOld.add(o.id); result[i] = { ...o, sq: next[i].sq, type: next[i].type }; }
    }
  }
  // 3. same type nearest, then 4. pawn <-> promoted piece
  for (const sameType of [true, false]) {
    next.forEach((n, i) => {
      if (result[i]) return;
      let best: BP | null = null;
      for (const o of old) {
        if (usedOld.has(o.id) || o.color !== n.color) continue;
        if (sameType ? o.type !== n.type : !(o.type === 'p' || n.type === 'p')) continue;
        if (!best || dist(o.sq, n.sq) < dist(best.sq, n.sq)) best = o;
      }
      if (best) { usedOld.add(best.id); result[i] = { ...best, sq: n.sq, type: n.type }; }
    });
  }
  const live = next.map((n, i) => (result[i] ? { ...result[i]!, enter: undefined } : { id: nextId++, ...n, enter: 0 }));
  // pieces captured just before keep fading out
  const fading = prev.filter((p) => p.gone);
  const gone = old.filter((o) => !usedOld.has(o.id)).map((o) => ({ ...o, gone: true, enter: undefined }));
  // stable DOM order (by id) so Preact never re-inserts a node mid-transition
  return [...live, ...gone, ...fading].sort((a, b) => a.id - b.id);
}

export function Board(props: BoardProps) {
  const { fen, orientation, movable, boardKey } = props;
  const rootRef = useRef<HTMLDivElement>(null);
  const hoverRef = useRef<HTMLDivElement>(null);
  const pieceEls = useRef(new Map<number, HTMLDivElement>());
  const [pieces, setPieces] = useState<BP[]>([]);
  const keyRef = useRef<string | number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: string; to: string; color: Color; id: number } | null>(null);
  const drag = useRef<{
    sq: string; id: number; x: number; y: number; started: boolean; deselect: boolean; touch: boolean;
    pointerId: number; rect: DOMRect; raf: number; px: number; py: number;
  } | null>(null);

  // keep the phone screen on while a board is visible
  useEffect(() => holdScreenAwake(), []);

  // piece identities
  useEffect(() => {
    if (keyRef.current !== boardKey) {
      keyRef.current = boardKey;
      const fresh = parseFen(fen).map((p, i) => ({ ...p, id: nextId++, enter: i }));
      setPieces(fresh);
    } else {
      setPieces((prev) => diffPieces(prev, fen, props.lastMove));
    }
    setSelected(null);
    setPromo(null);
    drag.current = null;
  }, [fen, boardKey]);

  // purge captured pieces after their fade-out
  useEffect(() => {
    if (!pieces.some((p) => p.gone)) return;
    const t = setTimeout(() => setPieces((ps) => ps.filter((p) => !p.gone)), 260);
    return () => clearTimeout(t);
  }, [pieces]);

  // shake on mistake
  useEffect(() => {
    if (!props.shake || !rootRef.current) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    rootRef.current.animate(
      [{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(-4px)' }, { transform: 'translateX(2px)' }, { transform: 'translateX(0)' }],
      { duration: 380, easing: 'ease-out' },
    );
  }, [props.shake]);

  const turn = fen.split(' ')[1] as Color;
  const dests = useMemo(() => {
    const m = new Map<string, string[]>();
    if (!movable) return m;
    if (props.freeMoves) {
      const own = new Set<string>();
      const [placement, side] = fen.split(' ');
      placement.split('/').forEach((row, r) => {
        let f = 0;
        for (const ch of row) {
          if (/\d/.test(ch)) { f += +ch; continue; }
          if ((ch === ch.toUpperCase()) === (side === 'w')) own.add(FILES[f] + (8 - r));
          f++;
        }
      });
      const all: string[] = [];
      for (let r = 1; r <= 8; r++) for (const f of FILES) all.push(f + r);
      // the imagined board may still show my pieces the opponent captured: allow any target, the engine judges
      for (const sq of own) m.set(sq, all.filter((x) => x !== sq));
      return m;
    }
    try {
      const c = new Chess(fen);
      for (const mv of c.moves({ verbose: true })) {
        const arr = m.get(mv.from) ?? [];
        arr.push(mv.to);
        // also allow "king onto rook" castling input
        if (mv.flags.includes('k')) arr.push('h' + mv.from[1]);
        if (mv.flags.includes('q')) arr.push('a' + mv.from[1]);
        m.set(mv.from, arr);
      }
    } catch { /* invalid fen */ }
    return m;
  }, [fen, movable, props.freeMoves]);

  const xy = (sq: string) => {
    const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    return orientation === 'w' ? [f, 7 - r] : [7 - f, r];
  };
  const tf = (sq: string) => { const [x, y] = xy(sq); return `translate(${x * 100}%, ${y * 100}%)`; };
  const pos = (sq: string) => { const [x, y] = xy(sq); return { left: `${x * 12.5}%`, top: `${y * 12.5}%` }; };
  /** castling "king onto own rook" squares: accepted on drop but not shown as dots */
  const isOwnRookCastle = (from: string, to: string) => pieceAt(from)?.type === 'k' && pieceAt(to)?.type === 'r' && pieceAt(to)?.color === pieceAt(from)?.color;

  const squareAt = (cx: number, cy: number, rect?: DOMRect): string | null => {
    const r = rect ?? rootRef.current!.getBoundingClientRect();
    const x = Math.floor(((cx - r.left) / r.width) * 8), y = Math.floor(((cy - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  };
  const live = pieces.filter((p) => !p.gone);
  const pieceAt = (sq: string) => live.find((p) => p.sq === sq);

  const commit = (from: string, to: string, dropped: boolean) => {
    const p = pieceAt(from);
    setSelected(null);
    if (!p) return;
    if (dropped) {
      // place instantly where it was dropped (no slide from the old square)
      const el = pieceEls.current.get(p.id);
      if (el) {
        el.style.transition = 'none';
        el.style.transform = tf(to);
        el.classList.remove('dragging');
        void el.offsetWidth;
        requestAnimationFrame(() => { el.style.transition = ''; });
      }
    }
    if (p.type === 'p' && (to[1] === '8' || to[1] === '1')) {
      if (props.autoQueen) props.onMove(from + to + 'q');
      else setPromo({ from, to, color: p.color, id: p.id });
      return;
    }
    props.onMove(from + to);
  };

  const snapBack = (id: number, sq: string) => {
    const el = pieceEls.current.get(id);
    if (!el) return;
    el.classList.remove('dragging');
    el.style.transform = tf(sq);
  };
  const hideHover = () => { if (hoverRef.current) hoverRef.current.style.opacity = '0'; };

  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || promo || !e.isPrimary || drag.current) return;
    const rect = rootRef.current!.getBoundingClientRect();
    const sq = squareAt(e.clientX, e.clientY, rect);
    if (!sq || !movable) return;
    if (selected && selected !== sq && dests.get(selected)?.includes(sq)) {
      commit(selected, sq, false);
      return;
    }
    const p = pieceAt(sq);
    if (p && p.color === turn) {
      const deselect = selected === sq;
      setSelected(sq);
      drag.current = { sq, id: p.id, x: e.clientX, y: e.clientY, started: false, deselect, touch: e.pointerType !== 'mouse', pointerId: e.pointerId, rect, raf: 0, px: e.clientX, py: e.clientY };
      try { rootRef.current!.setPointerCapture(e.pointerId); } catch { /* */ }
      e.preventDefault();
    } else {
      setSelected(null);
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    const el = pieceEls.current.get(d.id);
    if (!el) return;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < (d.touch ? 6 : 3)) return;
      d.started = true;
      el.classList.add('dragging');
    }
    d.px = e.clientX;
    d.py = e.clientY;
    if (d.raf) return;
    // one DOM write per frame, no layout reads (rect cached at pointerdown)
    d.raf = requestAnimationFrame(() => {
      d.raf = 0;
      if (drag.current !== d) return;
      const r = d.rect, s = r.width / 8;
      const lift = d.touch ? s * 0.55 : 0;
      const scale = d.touch ? 1.6 : 1.12;
      el.style.transform = `translate(${d.px - r.left - s / 2}px, ${d.py - r.top - s / 2 - lift}px) scale(${scale})`;
      const over = squareAt(d.px, d.py - lift, r);
      const hv = hoverRef.current;
      if (hv) {
        if (over) { const [x, y] = xy(over); hv.style.transform = `translate(${x * 100}%, ${y * 100}%)`; hv.style.opacity = '1'; }
        else hv.style.opacity = '0';
      }
    });
  };

  const onPointerUp = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    if (d.raf) cancelAnimationFrame(d.raf);
    hideHover();
    if (d.started) {
      const lift = d.touch ? (d.rect.width / 8) * 0.55 : 0;
      const to = squareAt(e.clientX, e.clientY - lift, d.rect);
      if (to && to !== d.sq && dests.get(d.sq)?.includes(to)) commit(d.sq, to, true);
      else snapBack(d.id, d.sq);
    } else if (d.deselect) setSelected(null);
  };
  const onPointerCancel = () => {
    const d = drag.current;
    drag.current = null;
    hideHover();
    if (d) { if (d.raf) cancelAnimationFrame(d.raf); snapBack(d.id, d.sq); }
  };

  const selDests = selected ? (dests.get(selected) ?? []).filter((to) => !isOwnRookCastle(selected, to)) : [];
  const marks = props.marks ?? {};
  const promoPieces: PType[] = ['q', 'n', 'r', 'b'];

  return (
    <div
      ref={rootRef}
      class={`board${movable ? ' movable' : ''}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onLostPointerCapture={onPointerCancel}
      onContextMenu={(e) => e.preventDefault()}
      role="application"
      aria-label={`Échiquier, tu joues les ${orientation === 'w' ? 'Blancs' : 'Noirs'}`}
    >
      {props.lastMove && props.lastMove.map((sq) => <div key={'lm' + sq} class="sq last" style={pos(sq)} />)}
      {Object.entries(marks).map(([sq, k]) => <div key={'mk' + sq + k} class={`sq mark-${k}`} style={pos(sq)} />)}
      {selected && <div class="sq sel" style={pos(selected)} />}
      {props.showLegal !== false && selDests.map((sq) => (
        <div key={'d' + sq} class={`sq ${pieceAt(sq) && pieceAt(sq)!.color !== turn ? 'cap' : 'dot'}`} style={pos(sq)} />
      ))}
      <div ref={hoverRef} class="sq hover" />
      {props.coords !== false && <Coords orientation={orientation} />}
      {pieces.map((p) => (
        <div
          key={p.id}
          ref={(el) => { if (el) pieceEls.current.set(p.id, el); else pieceEls.current.delete(p.id); }}
          class={`pc ${p.color}${p.type.toUpperCase()}${p.gone ? ' gone' : ''}${p.enter !== undefined ? ' enter' : ''}`}
          style={{ transform: tf(p.sq), '--d': `${Math.min(p.enter ?? 0, 32) * 12}ms` } as any}
        />
      ))}
      {props.arrows && props.arrows.length > 0 && <Arrows arrows={props.arrows} xy={xy} />}
      {props.badge && (
        <div key={props.badge.sq + props.badge.kind} class={`badge badge-${props.badge.kind}`} style={pos(props.badge.sq)}>
          <span>{props.badge.kind === 'good' ? <Check /> : props.badge.kind === 'bad' ? <Cross /> : <Star />}</span>
        </div>
      )}
      {promo && (
        <div class="promo-back" onPointerDown={(e) => { e.stopPropagation(); snapBack(promo.id, promo.from); setPromo(null); }}>
          {promoPieces.map((t, i) => {
            const [x, y0] = xy(promo.to);
            const y = y0 === 0 ? i : 7 - i;
            return (
              <button
                key={t}
                class="promo-opt"
                style={{ left: `${x * 12.5}%`, top: `${y * 12.5}%` }}
                onPointerDown={(e) => { e.stopPropagation(); const p = promo; setPromo(null); props.onMove(p.from + p.to + t); }}
                aria-label={PROMO_NAMES[t]}
              >
                <span class={`pc-static ${promo.color}${t.toUpperCase()}`} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Coords({ orientation, faded }: { orientation: Color; faded?: boolean }) {
  const files = orientation === 'w' ? FILES : [...FILES].reverse().join('');
  const ranks = orientation === 'w' ? '87654321' : '12345678';
  return (
    <div class={`coords${faded ? ' faded' : ''}`} aria-hidden="true">
      {[...ranks].map((r, i) => <span key={'r' + r} class={`rk ${i % 2 ? 'on-dark' : 'on-light'}`} style={{ top: `${i * 12.5}%` }}>{r}</span>)}
      {[...files].map((f, i) => <span key={'f' + f} class={`fl ${i % 2 ? 'on-light' : 'on-dark'}`} style={{ left: `${i * 12.5}%` }}>{f}</span>)}
    </div>
  );
}

function Arrows({ arrows, xy }: { arrows: Arrow[]; xy: (sq: string) => number[] }) {
  const W = 0.2, HW = 0.56, HL = 0.42, START = 0.2, TIP = 0.12;
  return (
    <svg class="arrows" viewBox="0 0 8 8" aria-hidden="true">
      <defs>
        <filter id="arrow-shadow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="0.05" stdDeviation="0.045" flood-color="#140d24" flood-opacity="0.55" />
        </filter>
      </defs>
      {arrows.map((a, i) => {
        const [x1, y1] = xy(a.from), [x2, y2] = xy(a.to);
        const sx = x1 + 0.5, sy = y1 + 0.5, tx = x2 + 0.5, ty = y2 + 0.5;
        const dx = tx - sx, dy = ty - sy;
        const knight = (Math.abs(dx) === 1 && Math.abs(dy) === 2) || (Math.abs(dx) === 2 && Math.abs(dy) === 1);
        // Knight moves bend once: long leg first, then the short one.
        const pts: number[][] = knight
          ? [[sx, sy], Math.abs(dy) > Math.abs(dx) ? [sx, ty] : [tx, sy], [tx, ty]]
          : [[sx, sy], [tx, ty]];
        // Pull the start off the piece centre and stop the tip just short of the target centre.
        const unit = (p: number[], q: number[]) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; };
        const [ux0, uy0] = unit(pts[0], pts[1]);
        pts[0] = [pts[0][0] + ux0 * START, pts[0][1] + uy0 * START];
        const n = pts.length;
        const [ux, uy] = unit(pts[n - 2], pts[n - 1]);
        const tipX = tx - ux * TIP, tipY = ty - uy * TIP;
        const baseX = tipX - ux * HL, baseY = tipY - uy * HL;
        pts[n - 1] = [baseX + ux * 0.04, baseY + uy * 0.04];
        const px = -uy, py = ux;
        const head = [
          [tipX, tipY],
          [baseX + px * HW / 2, baseY + py * HW / 2],
          [baseX + ux * 0.07, baseY + uy * 0.07],
          [baseX - px * HW / 2, baseY - py * HW / 2],
        ].map((p) => p.map((v) => v.toFixed(3)).join(',')).join(' ');
        const d = pts.map((p, j) => `${j ? 'L' : 'M'}${p[0].toFixed(3)},${p[1].toFixed(3)}`).join(' ');
        const c = a.color ?? 'green';
        return (
          <g key={`${a.from}${a.to}${i}`} class={`arrow arrow-${c}`} filter="url(#arrow-shadow)">
            <path class="arrow-shaft" d={d} pathLength={1} stroke-width={W} />
            <polygon class="arrow-head" points={head} stroke-width="0.05" />
          </g>
        );
      })}
    </svg>
  );
}

/** Square of the king in check, if any. */
export function checkSquare(fen: string): string | null {
  try {
    const c = new Chess(fen);
    if (!c.inCheck()) return null;
    const turn = c.turn();
    for (const row of c.board()) for (const p of row) if (p && p.type === 'k' && p.color === turn) return p.square;
  } catch { /* */ }
  return null;
}
export type { Square };
