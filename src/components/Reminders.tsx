import { useState } from 'preact/hooks';
import { flame, settings, stats, updateStats } from '../lib/store';
import { disablePush, enablePush, permission, pushKey, pushSupport, sendTestPush } from '../lib/reminders';
import { toast } from './Fx';
import { IconBell, IconClose, IconShare } from './Icons';

const ASK_AGAIN = 14 * 864e5;

const result = (r: Awaited<ReturnType<typeof enablePush>>) => {
  if (r === 'ok') toast({ text: 'Rappel activé : vers 18 h 30 si ton puzzle du jour n’est pas fait', icon: '🔔', ms: 3600 });
  else if (r === 'denied') toast({ text: 'Notifications refusées. Tu peux changer ça dans les réglages du navigateur.', icon: '🔕', ms: 4200 });
  else toast({ text: 'Rappels indisponibles pour le moment', icon: '⚠️' });
};

const AUTO_KEY = 'ljc-push-auto';

/**
 * The daily reminder is on by default: a browser only shows its permission prompt after a tap,
 * so the first tap once the player has solved a puzzle turns it on (one try per device).
 * A player who already answered the opt-in card, or switched reminders off, is left alone.
 */
export function armDefaultReminder() {
  if (typeof window === 'undefined' || pushSupport() !== 'ok') return;
  try { if (localStorage.getItem(AUTO_KEY)) return; } catch { return; }
  const undecided = () => !settings.value.push && stats.value.pushAskedAt === 0 && permission.value !== 'denied';
  if (!undecided()) return;
  const onTap = (e: MouseEvent) => {
    if (!undecided()) { stop(); return; }
    // the reminder card and the settings switch ask on their own
    if ((e.target as Element | null)?.closest?.('.remind-card, .switch')) return;
    if (!pushKey.value || Object.keys(stats.value.solvedDays).length === 0) return;
    stop();
    try { localStorage.setItem(AUTO_KEY, '1'); } catch { /* */ }
    void enablePush().then((r) => { if (r === 'ok') result(r); });
  };
  const stop = () => document.removeEventListener('click', onTap, true);
  document.addEventListener('click', onTap, true);
}

/** Home card proposing reminders, only once the player has a reason to want them. */
export function RemindOptIn() {
  const [busy, setBusy] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const s = stats.value;
  const support = pushSupport();
  const eligible = flame.value >= 2 || s.totalSolved >= 5;
  if (!eligible || settings.value.push || support === 'unsupported' || permission.value === 'denied') return null;
  if (Date.now() - s.pushAskedAt < ASK_AGAIN) return null;
  if (support === 'ok' && !pushKey.value) return null;
  const later = () => updateStats(() => ({ pushAskedAt: Date.now() }));
  return (
    <div class="remind-card deal" role="region" aria-label="Rappels">
      <span class="remind-ico"><IconBell /></span>
      <div class="remind-text">
        <b>Un rappel pour ne pas éteindre ta flamme ?</b>
        {iosHelp ? (
          <small>Sur iPhone, ajoute d’abord l’appli à l’écran d’accueil : touche <span class="ios-share"><IconShare /></span> Partager, puis « Sur l’écran d’accueil ». Ouvre-la depuis l’icône et active les rappels.</small>
        ) : (
          <small>Une notification vers 18 h 30, seulement si tu n’as pas encore résolu ton puzzle du jour.</small>
        )}
      </div>
      <div class="remind-actions">
        {support === 'ok' ? (
          <button class="btn btn-primary" disabled={busy} onClick={async () => { setBusy(true); result(await enablePush()); setBusy(false); }}>Activer</button>
        ) : !iosHelp ? (
          <button class="btn btn-primary" onClick={() => setIosHelp(true)}>Comment faire</button>
        ) : null}
        <button class="icon-btn" aria-label="Plus tard" onClick={later}><IconClose /></button>
      </div>
    </div>
  );
}

/** Settings block for reminders. */
export function ReminderSettings() {
  const [busy, setBusy] = useState(false);
  const s = settings.value;
  const support = pushSupport();
  const off = support !== 'ok' || pushKey.value === null || permission.value === 'denied';
  const why = support === 'ios-install'
    ? 'Sur iPhone, ajoute l’appli à l’écran d’accueil (Partager, puis « Sur l’écran d’accueil ») et ouvre-la depuis l’icône.'
    : support === 'unsupported' ? 'Ce navigateur ne gère pas les notifications.'
    : permission.value === 'denied' ? 'Notifications bloquées dans les réglages du navigateur.'
    : pushKey.value === null ? 'Service de rappels indisponible pour le moment.'
    : 'Chaque jour vers 18 h 30, seulement si ton puzzle du jour n’est pas encore résolu.';
  const toggle = async () => {
    setBusy(true);
    if (s.push) { await disablePush(); toast({ text: 'Rappels coupés', icon: '🔕' }); }
    else result(await enablePush());
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    const r = await sendTestPush();
    setBusy(false);
    if (r === 'sent') toast({ text: 'Notification envoyée : elle doit arriver dans quelques secondes', icon: '🔔', ms: 3600 });
    else if (r === 'wait') toast({ text: 'Une notification de test vient de partir. Réessaie dans une minute.', icon: '⏳' });
    else toast({ text: 'Échec de l’envoi. Désactive puis réactive les rappels, puis réessaie.', icon: '⚠️', ms: 4200 });
  };
  return (
    <div class="card" style={{ marginTop: '14px' }}>
      <div class="setting">
        <div class="s-text"><b>Rappel quotidien</b><small>{why}</small></div>
        <button class="switch" role="switch" aria-checked={s.push} aria-label="Rappels" disabled={busy || (off && !s.push)} onClick={toggle} />
      </div>
      {s.push && !off && (
        <div class="setting">
          <div class="s-text"><b>Tester</b><small>Envoie tout de suite une vraie notification sur cet appareil.</small></div>
          <button class="btn" disabled={busy} onClick={test}>Envoyer</button>
        </div>
      )}
    </div>
  );
}
