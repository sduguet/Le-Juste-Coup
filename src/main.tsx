import { render } from 'preact';
import { App } from './app';
import '@fontsource/bungee/latin-400.css';
import '@fontsource/kaushan-script/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import '@fontsource/barlow-semi-condensed/latin-800.css';
import './styles.css';
import { toast } from './components/Fx';
import { path } from './lib/router';
import { initReminders } from './lib/reminders';
import { initCloud } from './lib/cloud';
import { initRewards } from './components/Rewards';
import { armDefaultReminder } from './components/Reminders';

render(<App />, document.getElementById('app')!);
document.getElementById('boot')?.remove();
initReminders();
armDefaultReminder();
initCloud();
initRewards();

// Service worker (generated at build by vite-plugin-pwa) with an "update available" toast.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register').then(({ registerSW }) => {
    const update = registerSW({
      onNeedRefresh() {
        // never interrupt a game: wait until the player is outside a board screen
        const show = () => toast({ text: 'Nouvelle version disponible', icon: '✨', ms: 0, action: { label: 'Mettre à jour', run: () => update(true) } });
        const inGame = () => /^\/(streak|review|themes\/)/.test(location.pathname);
        if (!inGame()) show();
        else { const stop = path.subscribe(() => { if (!inGame()) { stop(); show(); } }); }
      },
    });
  });
}

// Ask the browser not to evict local progress (Safari evicts after 7 days without visits).
if (navigator.storage?.persist) setTimeout(() => { void navigator.storage.persist().catch(() => {}); }, 5000);

// Page views only (custom events need Vercel Pro); loaded when idle.
if (import.meta.env.PROD) {
  const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 2000));
  idle(() => import('@vercel/analytics').then(({ inject }) => inject()).catch(() => {}));
}
// puzzles moved to /puzzles/v2: free the space of the old runtime cache
if (typeof caches !== 'undefined') setTimeout(() => { void caches.delete('puzzles-v1').catch(() => {}); }, 8000);
