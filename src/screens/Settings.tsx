import { resetProgress, settings, updateSettings, type BoardTheme } from '../lib/store';
import { canInstall, isIOS, isStandalone, promptInstall } from '../components/Install';
import { toast } from '../components/Fx';
import { IconDownload } from '../components/Icons';
import { ReminderSettings } from '../components/Reminders';
import { AccountCard, ChessComSettings } from '../components/Account';

const BOARDS: { id: BoardTheme; name: string; l: string; d: string }[] = [
  { id: 'lunar', name: 'Lunaire', l: '#f6ead2', d: '#3b3166' },
  { id: 'green', name: 'Vert classique', l: '#ebecd0', d: '#739552' },
  { id: 'wood', name: 'Bois', l: '#f0d9b5', d: '#b58863' },
  { id: 'blue', name: 'Bleu', l: '#dee3e6', d: '#8ca2ad' },
  { id: 'grey', name: 'Gris', l: '#d9d9d9', d: '#9a9a9a' },
];

function Toggle({ k, label, desc }: { k: 'sound' | 'haptics' | 'autoQueen' | 'coords' | 'showLegal'; label: string; desc: string }) {
  const v = settings.value[k];
  return (
    <div class="setting">
      <div class="s-text"><b>{label}</b><small>{desc}</small></div>
      <button class="switch" role="switch" aria-checked={v} aria-label={label} onClick={() => updateSettings({ [k]: !v })} />
    </div>
  );
}

export function Settings() {
  const s = settings.value;
  return (
    <div class="page" style={{ maxWidth: '720px' }}>
      <div class="page-head"><h1>Réglages</h1></div>
      <AccountCard />
      <ChessComSettings />
      <div class="card" style={{ marginTop: '14px' }}>
        <div class="setting">
          <div class="s-text"><b>Apparence</b><small>Thème de l’interface</small></div>
          <div class="seg">
            <button aria-pressed={s.theme === 'dark'} onClick={() => updateSettings({ theme: 'dark' })}>Sombre</button>
            <button aria-pressed={s.theme === 'light'} onClick={() => updateSettings({ theme: 'light' })}>Clair</button>
          </div>
        </div>
        <div class="setting">
          <div class="s-text"><b>Échiquier</b><small>{BOARDS.find((b) => b.id === s.board)?.name}</small></div>
          <div class="board-swatches">
            {BOARDS.map((b) => (
              <button key={b.id} class="swatch" aria-pressed={s.board === b.id} aria-label={b.name} onClick={() => updateSettings({ board: b.id })}>
                <i style={{ background: b.l }} /><i style={{ background: b.d }} /><i style={{ background: b.d }} /><i style={{ background: b.l }} />
              </button>
            ))}
          </div>
        </div>
        <Toggle k="sound" label="Sons" desc="Coups, réussites et erreurs" />
        <Toggle k="haptics" label="Vibrations" desc="Sur les téléphones compatibles (Android)" />
        <Toggle k="coords" label="Coordonnées" desc="Lettres et chiffres sur l’échiquier" />
        <Toggle k="showLegal" label="Coups possibles" desc="Points sur les cases accessibles" />
        <Toggle k="autoQueen" label="Promotion automatique en dame" desc="Ignorée dans le thème Sous-promotion" />
      </div>

      <ReminderSettings />

      {!isStandalone() && (
        <div class="card" style={{ marginTop: '14px' }}>
          <div class="setting">
            <div class="s-text"><b>Installer l’appli</b><small>{isIOS() ? 'Safari : Partager, puis « Sur l’écran d’accueil »' : 'Lance-la comme une vraie application, même hors ligne'}</small></div>
            {canInstall.value && <button class="btn btn-primary" onClick={promptInstall}><IconDownload />Installer</button>}
          </div>
        </div>
      )}

      <div class="card" style={{ marginTop: '14px' }}>
        <div class="setting">
          <div class="s-text"><b>Réinitialiser la progression</b><small>Efface records, rating, badges et historique de cet appareil</small></div>
          <button class="btn btn-red" onClick={() => {
            if (confirm('Effacer toute ta progression ? Cette action est définitive.')) { resetProgress(); toast({ text: 'Progression effacée', icon: '🗑️' }); }
          }}>Effacer</button>
        </div>
      </div>
      <p class="muted" style={{ fontSize: '13px', textAlign: 'center', marginTop: '20px' }}><a href="/about">À propos et crédits</a></p>
    </div>
  );
}
