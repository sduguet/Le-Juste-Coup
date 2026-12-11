import { signal } from '@preact/signals';

export const path = signal(typeof location !== 'undefined' ? location.pathname : '/');

export function navigate(to: string, replace = false) {
  if (to === location.pathname + location.search) return;
  const go = () => {
    if (replace) history.replaceState(null, '', to);
    else history.pushState(null, '', to);
    path.value = location.pathname;
    window.scrollTo(0, 0);
  };
  const d = document as any;
  if (d.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) d.startViewTransition(go);
  else go();
}

if (typeof window !== 'undefined') {
  window.addEventListener('popstate', () => { path.value = location.pathname; });
  // intercept same-origin <a data-link> clicks
  document.addEventListener('click', (e) => {
    const a = (e.target as HTMLElement).closest?.('a');
    if (!a || a.target || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const url = new URL(a.href, location.href);
    if (url.origin !== location.origin || a.hasAttribute('download')) return;
    e.preventDefault();
    navigate(url.pathname + url.search);
  });
}

export function match(pattern: string, p: string): Record<string, string> | null {
  const a = pattern.split('/'), b = p.replace(/\/+$/, '').split('/');
  if (p === '/' && pattern === '/') return {};
  if (a.length !== b.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < a.length; i++) {
    if (a[i].startsWith(':')) params[a[i].slice(1)] = decodeURIComponent(b[i]);
    else if (a[i] !== b[i]) return null;
  }
  return params;
}
