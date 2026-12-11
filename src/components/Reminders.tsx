import { useState } from 'preact/hooks';
import { dayStreak, settings, stats, updateSettings, updateStats } from '../lib/store';
import { disablePush, enablePush, permission, pushKey, pushSupport } from '../lib/reminders';
import { toast } from './Fx';
import { IconBell, IconClose, IconShare } from './Icons';

const ASK_AGAIN = 14 * 864e5;

const result = (r: Awaited<ReturnType<typeof enablePush>>) => {
  if (r === 'ok') toast({ text: 'Rappels activés : au plus un par jour', icon: '🔔' });
  else if (r === 'denied') toast({ text: 'Notifications refusées. Tu peux changer ça dans les réglages du navigateur.', icon: '🔕', ms: 4200 });
  else toast({ text: 'Rappels indisponibles pour le moment', icon: '⚠️' });
};

/** Home card proposing reminders, only once the player has a reason to want them. */
export function RemindOptIn() {
  const [busy, setBusy] = useState(false);
  const [iosHelp, setIosHelp] = useState(false);
  const s = stats.value;
  const support = pushSupport();
  const eligible = !!s.badges.reviewed || dayStreak.value >= 3;
  if (!eligible || settings.value.push || support === 'unsupported' || permission.value === 'denied') return null;
  if (Date.now() - s.pushAskedAt < ASK_AGAIN) return null;
  if (support === 'ok' && !pushKey.value) return null;
  const later = () => updateStats(() => ({ pushAskedAt: Date.now() }));
  return (
    <div class="remind-card deal" role="region" aria-label="Rappels">
      <span class="remind-ico"><IconBell /></span>
      <div class="remind-text">
        <b>Un rappel quand des positions sont à revoir ?</b>
        {iosHelp ? (
          <small>Sur iPhone, ajoute d’abord l’appli à l’écran d’accueil : touche <span class="ios-share"><IconShare /></span> Partager, puis « Sur l’écran d’accueil ». Ouvre-la depuis l’icône et active les rappels.</small>
        ) : (
          <small>Au plus une notification par jour, seulement s’il y a quelque chose à faire.</small>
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
    : 'Au plus une par jour, seulement s’il y a quelque chose à faire, vers 18 h.';
  const toggle = async () => {
    setBusy(true);
    if (s.push) { await disablePush(); toast({ text: 'Rappels coupés', icon: '🔕' }); }
    else result(await enablePush());
    setBusy(false);
  };
  return (
    <div class="card" style={{ marginTop: '14px' }}>
      <div class="setting">
        <div class="s-text"><b>Rappels</b><small>{why}</small></div>
        <button class="switch" role="switch" aria-checked={s.push} aria-label="Rappels" disabled={busy || (off && !s.push)} onClick={toggle} />
      </div>
      {s.push && (
        <>
          <div class="setting">
            <div class="s-text"><b>Erreurs à revoir</b><small>Quand des positions ratées arrivent à leur date de révision</small></div>
            <button class="switch" role="switch" aria-checked={s.remindErrors} aria-label="Erreurs à revoir" onClick={() => updateSettings({ remindErrors: !s.remindErrors })} />
          </div>
          <div class="setting">
            <div class="s-text"><b>Protéger ma flamme</b><small>Si ta série de jours est en jeu et que tu n’as pas encore joué</small></div>
            <button class="switch" role="switch" aria-checked={s.remindStreak} aria-label="Protéger ma flamme" onClick={() => updateSettings({ remindStreak: !s.remindStreak })} />
          </div>
        </>
      )}
    </div>
  );
}
