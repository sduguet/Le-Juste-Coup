import { useRef, useState } from 'preact/hooks';
import { Coords } from './Board';
import { FILES } from '../lib/coords';

/** What a square shows: right (outline + ✓), wrong (hatching + ✗ + its name), lit (to name), line (warm-up). */
export type TapMark = 'ok' | 'bad' | 'lit' | 'line' | 'blink';

interface Props {
  orientation: 'w' | 'b';
  /** Coordinates around the board. */
  aid: 'edges' | 'faded' | 'none';
  marks?: Record<string, TapMark>;
  /** Accepts touches (validated on release). */
  active: boolean;
  onTap?: (sq: string) => void;
  /** Accessible name of the board (the squares are not named: that would give the answer). */
  label: string;
}

/**
 * Empty board for the coordinates modes. A touch is validated when the finger lifts, so it can slide to correct;
 * a loupe above the finger shows the squares it hides (without their names, which would give the answer).
 * Keyboard: arrows move a cursor, Enter or Space answers.
 */
export function TapBoard({ orientation, aid, marks = {}, active, onTap, label }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: number; rect: DOMRect } | null>(null);
  const [hover, setHover] = useState<{ sq: string | null; x: number; y: number; touch: boolean } | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const xy = (sq: string) => {
    const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    return orientation === 'w' ? [f, 7 - r] : [7 - f, r];
  };
  const pos = (sq: string) => { const [x, y] = xy(sq); return { left: `${x * 12.5}%`, top: `${y * 12.5}%` }; };
  const at = (cx: number, cy: number, r: DOMRect): string | null => {
    const x = Math.floor(((cx - r.left) / r.width) * 8), y = Math.floor(((cy - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  };

  const down = (e: PointerEvent) => {
    if (!active || !e.isPrimary || e.button !== 0 || press.current) return;
    const rect = root.current!.getBoundingClientRect();
    press.current = { id: e.pointerId, rect };
    try { root.current!.setPointerCapture(e.pointerId); } catch { /* */ }
    setHover({ sq: at(e.clientX, e.clientY, rect), x: e.clientX - rect.left, y: e.clientY - rect.top, touch: e.pointerType !== 'mouse' });
    e.preventDefault();
  };
  const move = (e: PointerEvent) => {
    const p = press.current;
    if (!p || e.pointerId !== p.id) return;
    setHover({ sq: at(e.clientX, e.clientY, p.rect), x: e.clientX - p.rect.left, y: e.clientY - p.rect.top, touch: e.pointerType !== 'mouse' });
  };
  const up = (e: PointerEvent) => {
    const p = press.current;
    if (!p || e.pointerId !== p.id) return;
    press.current = null;
    setHover(null);
    const sq = at(e.clientX, e.clientY, p.rect);
    if (sq && active) onTap?.(sq);
  };
  const cancel = () => { press.current = null; setHover(null); };

  const key = (e: KeyboardEvent) => {
    if (!active) return;
    const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    if (d[e.key]) {
      e.preventDefault();
      const [x, y] = cursor ? xy(cursor) : [3, 4];
      const nx = Math.max(0, Math.min(7, x + d[e.key][0])), ny = Math.max(0, Math.min(7, y + d[e.key][1]));
      setCursor(orientation === 'w' ? FILES[nx] + (8 - ny) : FILES[7 - nx] + (ny + 1));
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor) {
      e.preventDefault();
      onTap?.(cursor);
    }
  };

  // loupe: a small copy of the board with the touched square in gold, above the finger (never a square name)
  const loupe = hover?.touch && hover.sq ? (() => {
    const [cx, cy] = xy(hover.sq);
    const w = root.current?.offsetWidth ?? 320;
    const below = hover.y < 150; // near the top edge, the loupe goes under the finger
    const cells = [];
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) cells.push(<i key={x * 8 + y} class={x === cx && y === cy ? 'on' : (x + y) % 2 ? 'dk' : 'lt'} />);
    return <div class={`co-loupe${below ? ' below' : ''}`} style={{ left: `${Math.min(Math.max(hover.x, 46), w - 46)}px`, top: `${hover.y}px` }} aria-hidden="true">{cells}</div>;
  })() : null;

  // the loupe sits outside the board (which clips its content), in the same board-wrap
  return (
    <>
    <div
      ref={root}
      class={`board tapboard${active ? ' movable' : ''}`}
      tabIndex={active ? 0 : -1}
      role="application"
      aria-label={label}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={key}
      onContextMenu={(e) => e.preventDefault()}
    >
      {Object.entries(marks).map(([sq, k]) => (
        <div key={sq + k} class={`sq co-mark co-${k}`} style={pos(sq)}>
          {k === 'ok' && <span class="co-glyph">✓</span>}
          {k === 'bad' && <span class="co-glyph co-bad-name">✗ {sq}</span>}
        </div>
      ))}
      {hover?.sq && !hover.touch && <div class="sq co-hover" style={pos(hover.sq)} />}
      {cursor && active && <div class="sq co-cursor" style={pos(cursor)} />}
      {aid !== 'none' && <Coords orientation={orientation} faded={aid === 'faded'} />}
    </div>
    {loupe}
    </>
  );
}
