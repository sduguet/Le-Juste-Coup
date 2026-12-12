import { useEffect, useState } from 'preact/hooks';
import { account, cloud, cloudEnabled, deleteOnlineData, signInWithGoogle, signOut, syncProgress } from '../lib/cloud';
import { chesscom, flag, refreshChessCom, setChessComUser, suggestedLevel, type CcRating, type ChessComData } from '../lib/chesscom';
import { awardBadges, settings, stats, updateStats } from '../lib/store';
import { announceBadges } from './Rewards';
import { toast } from './Fx';
import { GoogleG, IconCloud, IconExternal, IconLogout, IconSync } from './Icons';

const time = (t: number) => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

/** Settings card: optional Google account that saves progress online. */
export function AccountCard() {
  const [busy, setBusy] = useState(false);
  if (!cloudEnabled) return null;
  const a = account.value;
  const c = cloud.value;
  if (!a) {
    return (
      <div class="card account-card">
        <div class="account-head">
          <span class="account-ico"><IconCloud /></span>
          <div class="s-text">
            <b>Sauvegarder ma progression</b>
            <small>Connecte-toi pour retrouver tes records, ton rating et tes badges sur tous tes appareils. C’est facultatif : sans compte, tout reste sur cet appareil.</small>
          </div>
        </div>
        <button class="btn btn-google" disabled={busy || c.state === 'loading'} onClick={async () => { setBusy(true); await signInWithGoogle(); setBusy(false); }}>
          <GoogleG />Se connecter avec Google
        </button>
      </div>
    );
  }
  const status = c.state === 'syncing' || c.state === 'loading' ? 'Synchronisation…'
    : c.state === 'ok' ? `Synchronisé à ${time(c.at)}`
    : c.state === 'offline' ? 'Hors ligne : la synchronisation reprendra toute seule'
    : c.state === 'error' ? 'Échec de la synchronisation' : '';
  return (
    <div class="card account-card">
      <div class="account-head">
        {a.avatar ? <img class="account-avatar" src={a.avatar} alt="" referrerpolicy="no-referrer" width="48" height="48" /> : <span class="account-avatar letter">{a.name.slice(0, 1).toUpperCase()}</span>}
        <div class="s-text" style={{ minWidth: 0 }}>
          <b class="ellipsis">{a.name}</b>
          <small class="ellipsis" style={{ display: 'block' }}>{a.email}</small>
          <span class={`sync-state ${c.state}`}><i />{status}</span>
        </div>
      </div>
      <div class="account-actions">
        <button class="btn" disabled={c.state === 'syncing'} onClick={() => void syncProgress()}><IconSync />Synchroniser</button>
        <button class="btn btn-ghost" onClick={() => void signOut()}><IconLogout />Se déconnecter</button>
      </div>
      <button class="link-btn" onClick={async () => {
        if (!confirm('Supprimer ta sauvegarde en ligne ? Ta progression reste sur cet appareil.')) return;
        toast(await deleteOnlineData() ? { text: 'Sauvegarde en ligne supprimée', icon: '🗑️' } : { text: 'Suppression impossible, réessaie', icon: '⚠️' });
      }}>Supprimer ma sauvegarde en ligne</button>
    </div>
  );
}

/** Settings card: Chess.com username. */
export function ChessComSettings() {
  const saved = settings.value.chesscom;
  const cc = chesscom.value;
  const [editing, setEditing] = useState(!saved);
  const [value, setValue] = useState(saved);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (saved) void refreshChessCom(); }, [saved]);
  // also follows a username that arrives from another device
  useEffect(() => { setEditing(!saved); setValue(saved); }, [saved]);

  const submit = async (e: Event) => {
    e.preventDefault();
    setErr(null);
    const r = await setChessComUser(value);
    if (r) setErr(r);
    else { setEditing(false); if (value.trim()) { toast({ text: 'Profil Chess.com relié', icon: '♟️' }); announceBadges(awardBadges()); } }
  };
  const d = cc.data && saved && cc.data.username.toLowerCase() === saved.toLowerCase() ? cc.data : null;
  const lvl = suggestedLevel(d);
  const canSeed = lvl && stats.value.totalAttempts < 20 && Math.abs(lvl - Math.round(stats.value.glicko.rating)) >= 30;

  return (
    <div class="card" style={{ marginTop: '14px' }}>
      <div class="s-text" style={{ marginBottom: '12px' }}>
        <b style={{ display: 'block', fontSize: '16px' }}>Compte Chess.com</b>
        <small class="muted" style={{ fontSize: '14px' }}>Ton pseudo pour afficher tes ratings Chess.com dans ta progression.</small>
      </div>
      {editing || !saved ? (
        <form class="cc-form" onSubmit={submit}>
          <label class="cc-input">
            <span>chess.com/member/</span>
            <input value={value} onInput={(e) => { setValue((e.target as HTMLInputElement).value); setErr(null); }} placeholder="ton_pseudo" autocomplete="off" autocapitalize="off" spellcheck={false} maxLength={30} aria-label="Pseudo Chess.com" aria-invalid={!!err} />
          </label>
          <div class="cc-buttons">
            <button class="btn btn-primary" type="submit" disabled={cc.loading || (!value.trim() && !saved)}>{cc.loading ? 'Recherche…' : 'Valider'}</button>
            {saved && <button class="btn btn-ghost" type="button" onClick={() => { setValue(saved); setEditing(false); setErr(null); }}>Annuler</button>}
          </div>
          {err && <p class="form-error" role="alert">{err}</p>}
        </form>
      ) : (
        <>
          {d ? <CcMini d={d} /> : <p class="muted" style={{ margin: 0 }}>{cc.loading ? 'Chargement…' : cc.error ?? saved}</p>}
          <div class="account-actions" style={{ marginTop: '12px' }}>
            <button class="btn" onClick={() => { setValue(saved); setEditing(true); }}>Modifier</button>
            <button class="btn btn-ghost" onClick={() => { void setChessComUser(''); setValue(''); }}>Retirer</button>
          </div>
          {canSeed && (
            <div class="seed">
              <span>D’après Chess.com, ton niveau tactique tourne autour de <b class="num">{lvl}</b>.</span>
              <button class="btn btn-gold" onClick={() => {
                updateStats((s) => ({ glicko: { ...s.glicko, rating: lvl!, rd: Math.max(s.glicko.rd, 200) } }));
                toast({ text: `Rating de départ réglé à ${lvl}`, icon: '🎯' });
              }}>Partir de {lvl}</button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const ccName = (d: ChessComData) => d.url?.split('/').pop() || d.username;

function CcMini({ d }: { d: ChessComData }) {
  const r = d.ratings;
  return (
    <div class="cc-mini">
      {d.avatar ? <img src={d.avatar} alt="" width="48" height="48" loading="lazy" /> : <span class="account-avatar letter">♟</span>}
      <div style={{ minWidth: 0 }}>
        <b class="ellipsis">{d.title && <span class="cc-title">{d.title}</span>}{ccName(d)} {flag(d.country)}</b>
        <div class="cc-chips">
          {r.rapid?.last && <span class="chip">Rapide {r.rapid.last}</span>}
          {r.blitz?.last && <span class="chip">Blitz {r.blitz.last}</span>}
          {r.bullet?.last && <span class="chip">Bullet {r.bullet.last}</span>}
          {d.tactics?.highest && <span class="chip">Tactiques {d.tactics.highest}</span>}
        </div>
      </div>
    </div>
  );
}

const MODES: { k: keyof ChessComData['ratings']; label: string; icon: string }[] = [
  { k: 'rapid', label: 'Rapide', icon: '⏱️' }, { k: 'blitz', label: 'Blitz', icon: '⚡' },
  { k: 'bullet', label: 'Bullet', icon: '🔫' }, { k: 'daily', label: 'Par jour', icon: '📅' },
];

function Tile({ label, icon, r }: { label: string; icon: string; r: CcRating }) {
  const n = r.win + r.loss + r.draw || 1;
  return (
    <div class="cc-tile">
      <small>{icon} {label}</small>
      <b class="num">{r.last}</b>
      <span class="muted">Record {r.best ?? '—'}</span>
      <div class="wld" title={`${r.win} victoires, ${r.draw} nulles, ${r.loss} défaites`}>
        <i class="w" style={{ width: `${(r.win / n) * 100}%` }} /><i class="d" style={{ width: `${(r.draw / n) * 100}%` }} /><i class="l" style={{ width: `${(r.loss / n) * 100}%` }} />
      </div>
      <span class="wld-txt num">{r.win} V · {r.draw} N · {r.loss} D</span>
    </div>
  );
}

/** Profile section with the Chess.com data. */
export function ChessComProfile() {
  const saved = settings.value.chesscom;
  const cc = chesscom.value;
  useEffect(() => { if (saved) void refreshChessCom(); }, [saved]);
  if (!saved) {
    return (
      <a class="card cc-cta" href="/settings">
        <span class="account-ico">♟</span>
        <span><b>Relie ton compte Chess.com</b><small class="muted">Ajoute ton pseudo dans les réglages pour voir tes ratings ici.</small></span>
      </a>
    );
  }
  const d = cc.data && cc.data.username.toLowerCase() === saved.toLowerCase() ? cc.data : null;
  if (!d) return <div class="card"><p class="muted" style={{ margin: 0 }}>{cc.loading ? 'Chargement des données Chess.com…' : cc.error ?? 'Données Chess.com indisponibles.'}</p></div>;
  const modes = MODES.filter((m) => d.ratings[m.k]);
  const mine = Math.round(stats.value.glicko.rating);
  return (
    <div class="card cc-card">
      <div class="cc-head">
        {d.avatar ? <img src={d.avatar} alt="" width="64" height="64" loading="lazy" /> : <span class="account-avatar letter big">♟</span>}
        <div style={{ minWidth: 0, flex: 1 }}>
          <b class="cc-name ellipsis">{d.title && <span class="cc-title">{d.title}</span>}{ccName(d)} <span aria-hidden="true">{flag(d.country)}</span></b>
          <small class="muted ellipsis" style={{ display: 'block' }}>
            {[d.name, d.joined ? `membre depuis ${new Date(d.joined * 1000).getFullYear()}` : '', d.league ? `ligue ${d.league}` : ''].filter(Boolean).join(' · ')}
          </small>
        </div>
        {d.url && <a class="icon-btn" href={d.url} target="_blank" rel="noopener noreferrer" aria-label="Voir le profil sur Chess.com"><IconExternal /></a>}
      </div>
      {modes.length > 0 ? (
        <div class="cc-tiles">{modes.map((m) => <Tile key={m.k} label={m.label} icon={m.icon} r={d.ratings[m.k]!} />)}</div>
      ) : <p class="muted">Pas encore de parties classées sur Chess.com.</p>}
      <div class="cc-extra">
        {d.tactics?.highest && <span><small>Tactiques (record)</small><b class="num">{d.tactics.highest}</b></span>}
        {d.puzzleRush && <span><small>Puzzle Rush</small><b class="num">{d.puzzleRush}</b></span>}
        {d.fide && <span><small>FIDE</small><b class="num">{d.fide}</b></span>}
        <span class="mine"><small>Le juste coup</small><b class="num">{mine}</b></span>
      </div>
      <small class="muted cc-foot">Mis à jour à {time(d.fetchedAt)} · <button class="link-btn" onClick={() => void refreshChessCom(true)} disabled={cc.loading}>{cc.loading ? 'actualisation…' : 'actualiser'}</button></small>
    </div>
  );
}
