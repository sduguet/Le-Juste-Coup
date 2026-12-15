import { useRef, useState } from 'preact/hooks';
import { FILES } from '../lib/coords';

export type PickMark = 'sel' | 'bad' | 'ok';

/**
 * A layer over the board that picks squares instead of moving pieces (« Quelle est la menace ? »: the piece
 * that attacks, then its target). Validated on release; keyboard: arrows move a cursor, Enter or Space picks.
 */
export function SquarePicker({ orientation, marks = {}, onPick, label }: {
  orientation: 'w' | 'b';
  marks?: Record<string, PickMark>;
  onPick: (sq: string) => void;
  label: string;
}) {
  const root = useRef<HTMLDivElement>(null);
  const press = useRef<number | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);

  const pos = (sq: string) => {
    const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1;
    const [x, y] = orientation === 'w' ? [f, 7 - r] : [7 - f, r];
    return { left: `${x * 12.5}%`, top: `${y * 12.5}%` };
  };
  const at = (e: PointerEvent): string | null => {
    const r = root.current!.getBoundingClientRect();
    const x = Math.floor(((e.clientX - r.left) / r.width) * 8), y = Math.floor(((e.clientY - r.top) / r.height) * 8);
    if (x < 0 || x > 7 || y < 0 || y > 7) return null;
    return orientation === 'w' ? FILES[x] + (8 - y) : FILES[7 - x] + (y + 1);
  };

  const key = (e: KeyboardEvent) => {
    const d: Record<string, [number, number]> = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
    if (d[e.key]) {
      e.preventDefault();
      const s = orientation === 'w' ? 1 : -1;
      const c = cursor ?? (orientation === 'w' ? 'e4' : 'd5');
      const f = Math.min(7, Math.max(0, c.charCodeAt(0) - 97 + d[e.key][0] * s));
      const r = Math.min(7, Math.max(0, +c[1] - 1 + d[e.key][1] * s));
      setCursor(FILES[f] + (r + 1));
    } else if ((e.key === 'Enter' || e.key === ' ') && cursor) {
      e.preventDefault();
      onPick(cursor);
    }
  };

  return (
    <div
      ref={root}
      class="sq-picker"
      tabIndex={0}
      role="application"
      aria-label={`${label} Flèches pour choisir une case, Entrée pour valider.`}
      onKeyDown={key}
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        press.current = e.pointerId;
        try { root.current!.setPointerCapture(e.pointerId); } catch { /* */ }
        e.preventDefault();
      }}
      onPointerUp={(e) => {
        if (press.current !== e.pointerId) return;
        press.current = null;
        const sq = at(e);
        if (sq) onPick(sq);
      }}
      onPointerCancel={() => { press.current = null; }}
      onContextMenu={(e) => e.preventDefault()}
    >
      {Object.entries(marks).map(([sq, k]) => (
        <div key={sq + k} class={`sq pick-${k}`} style={pos(sq)}>{k === 'bad' ? <span>✗</span> : null}</div>
      ))}
      {cursor && <div class="sq co-cursor" style={pos(cursor)} aria-hidden="true" />}
      <span class="sr-only" aria-live="polite">{cursor ? `Case ${cursor}` : ''}</span>
    </div>
  );
}
