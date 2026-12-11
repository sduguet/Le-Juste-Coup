import { signal } from '@preact/signals';
import { useEffect } from 'preact/hooks';

/* ---------- Toasts ---------- */
interface Toast { id: number; text: string; icon?: string; kind?: 'gold' | 'default'; action?: { label: string; run: () => void }; ms?: number }
export const toasts = signal<Toast[]>([]);
let tid = 0;
export function toast(t: Omit<Toast, 'id'>) {
  const id = ++tid;
  toasts.value = [...toasts.value, { ...t, id }];
  if (t.ms !== 0) setTimeout(() => dismissToast(id), t.ms ?? 2600);
}
export const dismissToast = (id: number) => { toasts.value = toasts.value.filter((x) => x.id !== id); };

export function Toasts({ inGame }: { inGame?: boolean }) {
  return (
    <div class={`toasts${inGame ? ' in-game' : ''}`} role="status" aria-live="polite">
      {toasts.value.map((t) => (
        <div key={t.id} class={`toast ${t.kind ?? ''}`}>
          {t.icon && <span class="t-ico">{t.icon}</span>}
          <span>{t.text}</span>
          {t.action && <button class="btn btn-primary" style={{ padding: '6px 12px', fontSize: '13px' }} onClick={() => { t.action!.run(); dismissToast(t.id); }}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}

/* ---------- Screen flash ---------- */
export const flashSig = signal<{ k: number; color: 'red' | 'green' | 'gold' } | null>(null);
export const flash = (color: 'red' | 'green' | 'gold') => { flashSig.value = { k: Date.now(), color }; };
export function Flash() {
  const f = flashSig.value;
  useEffect(() => {
    if (!f) return;
    const t = setTimeout(() => { if (flashSig.value?.k === f.k) flashSig.value = null; }, 650);
    return () => clearTimeout(t);
  }, [f?.k]);
  return f ? <div key={f.k} class={`flash ${f.color}`} /> : null;
}

/* ---------- Confetti (WAAPI, no library) ---------- */
export function confetti(count = 90) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const root = document.createElement('div');
  root.className = 'confetti';
  document.body.appendChild(root);
  const colors = ['#81b64c', '#f4b53f', '#5aa9e6', '#e2574c', '#ffffff', '#b68cf0'];
  const W = innerWidth, H = innerHeight;
  let done = 0;
  for (let i = 0; i < count; i++) {
    const el = document.createElement('i');
    el.style.left = `${Math.random() * 100}%`;
    el.style.background = colors[i % colors.length];
    root.appendChild(el);
    const dx = (Math.random() - 0.5) * W * 0.4;
    const rot = (Math.random() - 0.5) * 1440;
    const dur = 1600 + Math.random() * 1400;
    el.animate(
      [
        { transform: 'translate(0,0) rotate(0)', opacity: 1 },
        { transform: `translate(${dx}px, ${H + 40}px) rotate(${rot}deg)`, opacity: 0.9 },
      ],
      { duration: dur, delay: Math.random() * 300, easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' },
    ).onfinish = () => { if (++done === count) root.remove(); };
  }
}
