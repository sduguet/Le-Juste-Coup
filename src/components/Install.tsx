import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { stats, updateStats } from '../lib/store';
import { APP_NAME } from '../config';
import { IconClose, IconShare } from './Icons';

let deferred: any = null;
export const canInstall = signal(false);

export const isStandalone = () =>
  typeof window !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true);
export const isIOS = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isMobile = () => matchMedia('(pointer: coarse)').matches;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    canInstall.value = true;
  });
  window.addEventListener('appinstalled', () => { deferred = null; canInstall.value = false; });
}

export async function promptInstall() {
  if (!deferred) return;
  deferred.prompt();
  try { await deferred.userChoice; } catch { /* */ }
  deferred = null;
  canInstall.value = false;
}

const SNOOZE = 5 * 864e5;

/** Bottom sheet that proposes installing the PWA (Android/desktop prompt, iOS instructions). */
export function InstallBanner() {
  const [show, setShow] = useState(false);
  const ios = isIOS();
  useEffect(() => {
    if (isStandalone()) return;
    if (Date.now() - stats.value.installDismissedAt < SNOOZE) return;
    const t = setTimeout(() => {
      if (canInstall.value || (ios && isMobile())) setShow(true);
    }, 2500);
    return () => clearTimeout(t);
  }, [canInstall.value]);
  if (!show || isStandalone()) return null;
  const close = () => { setShow(false); updateStats(() => ({ installDismissedAt: Date.now() })); };
  return (
    <div class="install" role="dialog" aria-label="Installer l’application">
      <div class="app-ico" />
      <div style={{ flex: 1, minWidth: 0 }}>
        <b>Installe {APP_NAME}</b>
        {ios && !canInstall.value ? (
          <small>Touche <IconShareInline /> <b style={{ display: 'inline', fontSize: '13px' }}>Partager</b>, puis « Sur l’écran d’accueil ».</small>
        ) : (
          <small>Lance-la comme une appli, en plein écran et même hors ligne.</small>
        )}
      </div>
      <div class="install-actions">
        {canInstall.value && <button class="btn btn-primary" onClick={async () => { await promptInstall(); setShow(false); }}>Installer</button>}
        <button class="icon-btn" aria-label="Plus tard" onClick={close} style={{ width: '36px', height: '36px', alignSelf: 'flex-end' }}><IconClose /></button>
      </div>
    </div>
  );
}

const IconShareInline = () => <span class="ios-share"><IconShare /></span>;
