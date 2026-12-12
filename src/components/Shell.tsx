import type { ComponentChildren } from 'preact';
import { path } from '../lib/router';
import { APP_NAME } from '../config';
import { IconGrid, IconHome, IconSettings, IconUser } from './Icons';
import { FlameCaption, FlameChip } from './Rewards';

const NAV = [
  { href: '/', label: 'Accueil', icon: IconHome },
  { href: '/themes', label: 'Tactiques', icon: IconGrid },
  { href: '/profile', label: 'Progression', icon: IconUser },
  { href: '/settings', label: 'Réglages', icon: IconSettings },
];

export const Brand = () => (
  <a class="brand" href="/" aria-label={`${APP_NAME}, accueil`}>
    <img class="brand-logo" src="/logo.svg" alt="" width="44" height="44" />
    <span class="brand-name">{APP_NAME}</span>
  </a>
);

const isActive = (href: string, p: string) => (href === '/' ? p === '/' : p.startsWith(href));

export function Shell({ children, game }: { children: ComponentChildren; game: boolean }) {
  const p = path.value;
  return (
    <div class={`shell${game ? ' no-nav' : ''}`}>
      <nav class="rail" aria-label="Navigation principale">
        <Brand />
        <div class="rail-flame"><FlameChip /><FlameCaption /></div>
        {NAV.map((n) => (
          <a key={n.href} href={n.href} class={`nav-link${isActive(n.href, p) ? ' active' : ''}`} aria-current={isActive(n.href, p) ? 'page' : undefined}>
            <n.icon />{n.label}
          </a>
        ))}
        <div class="rail-foot">Puzzles : base Lichess (CC0)<br /><a href="/about">À propos</a></div>
      </nav>
      <main class="main">{children}</main>
      <nav class="tabbar" aria-label="Navigation">
        {NAV.map((n) => (
          <a key={n.href} href={n.href} class={`tab${isActive(n.href, p) ? ' active' : ''}`} aria-current={isActive(n.href, p) ? 'page' : undefined}>
            <n.icon /><span>{n.label}</span>
          </a>
        ))}
      </nav>
    </div>
  );
}
