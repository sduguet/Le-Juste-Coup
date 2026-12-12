/** Toasts for unlocked badges and rewards, and the daily flame celebration. */
import { BADGES } from '../lib/badges';
import { flame, flameLit, flameListeners } from '../lib/store';
import { IconFlame } from './Icons';
import { toast } from './Fx';

const BOARD_NAMES: Record<string, string> = { neon: 'Néon', inferno: 'Brasier', gold: 'Or' };

export function announceBadges(ids: string[]) {
  for (const id of ids) {
    const b = BADGES[id];
    if (!b) continue;
    toast({ text: `Badge débloqué : ${b.name}`, icon: b.icon, kind: 'gold', ms: 3200 });
    if (b.reward) toast({ text: `Nouvel échiquier : ${BOARD_NAMES[b.reward] ?? b.reward} (Réglages)`, icon: '🎁', kind: 'gold', ms: 4200 });
  }
}

let ready = false;
export function initRewards() {
  if (ready) return;
  ready = true;
  flameListeners.push((n) => {
    toast({ text: n > 1 ? `Flamme du jour allumée : ${n} jours d’affilée` : 'Flamme du jour allumée !', icon: '🔥', kind: 'gold', ms: 3000 });
  });
}

/** Small flame counter (header and sidebar): lit once today's puzzle is solved. */
export function FlameChip() {
  const n = flame.value;
  const lit = flameLit.value;
  const state = lit ? 'lit' : n > 0 ? 'waiting' : 'off';
  const label = lit ? `Flamme : ${n} jour${n > 1 ? 's' : ''}, allumée aujourd’hui`
    : n > 0 ? `Flamme : ${n} jour${n > 1 ? 's' : ''}, résous un puzzle avant 2 h pour la garder`
    : 'Flamme éteinte : résous un puzzle pour l’allumer';
  return (
    <a class={`flame-chip ${state}`} href="/profile" title={label} aria-label={label}>
      <IconFlame /><span class="num">{n}</span>
    </a>
  );
}

/** Short state line next to the chip in the desktop rail. */
export function FlameCaption() {
  const state = flameLit.value ? 'lit' : flame.value > 0 ? 'waiting' : 'off';
  return <small class={state} aria-hidden="true">{state === 'lit' ? 'Allumée aujourd’hui' : state === 'waiting' ? 'À garder aujourd’hui' : 'À allumer'}</small>;
}
