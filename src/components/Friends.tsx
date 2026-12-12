/** Profile section: flames and records of friends, followed by Chess.com username. */
import { useEffect, useState } from 'preact/hooks';
import { account, cloudEnabled, refreshFriends } from '../lib/cloud';
import { addFriend, friendsState, liveFlame, myRow, pending, removeFriend, MAX_FRIENDS, type FriendRow } from '../lib/friends';
import { flame, flameLit, settings, stats } from '../lib/store';
import { IconClose, IconFlame, IconSync } from './Icons';
import { toast } from './Fx';

interface Line { name: string; me?: boolean; row: FriendRow | null }

function Avatar({ src, name }: { src?: string | null; name: string }) {
  return src ? <img class="friend-avatar" src={src} alt="" width="40" height="40" loading="lazy" referrerpolicy="no-referrer" />
    : <span class="friend-avatar letter" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>;
}

export function Friends() {
  const s = settings.value;
  const a = account.value;
  const st = friendsState.value;
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { if (a && s.friends.length) void refreshFriends(); }, [a?.id, s.friends.length]);

  if (!cloudEnabled) return null;
  if (!a) {
    return (
      <a class="card cc-cta" href="/settings">
        <span class="account-ico">👥</span>
        <span><b>Suis la flamme de tes amis</b><small class="muted">Connecte-toi avec Google dans les réglages, puis ajoute tes amis par leur pseudo Chess.com.</small></span>
      </a>
    );
  }
  if (st.error === 'setup') {
    return <div class="card"><p class="muted" style={{ margin: 0 }}>Les amis ne sont pas encore activés sur le serveur (table « profiles » manquante dans Supabase).</p></div>;
  }

  const mine = myRow();
  const lines: Line[] = [
    { name: s.chesscom || 'Toi', me: true, row: mine ?? { chesscom: '', avatar: null, flame: flame.value, flame_day: null, lit_until: null, flame_best: stats.value.flameBest, streak_best: stats.value.streakBest } },
    ...s.friends.map((f) => ({ name: f, row: st.rows[f.toLowerCase()] ?? null })),
  ];
  const cur = (l: Line) => (l.me ? flame.value : l.row ? liveFlame(l.row) : -1);
  lines.sort((x, y) => cur(y) - cur(x) || (y.row?.flame_best ?? -1) - (x.row?.flame_best ?? -1));

  const submit = async (e: Event) => {
    e.preventDefault();
    if (!value.trim()) return;
    setBusy(true); setErr(null);
    const r = await addFriend(value);
    setBusy(false);
    if (r) { setErr(r); return; }
    setValue('');
    toast({ text: 'Ami ajouté', icon: '👥' });
    void refreshFriends();
  };

  return (
    <div class="card friends">
      {!s.chesscom && <p class="friends-note">Relie ton pseudo Chess.com dans les <a href="/settings">réglages</a> pour que tes amis te trouvent.</p>}
      {s.chesscom && s.shareFlame && st.taken && <p class="friends-note">Le pseudo {s.chesscom} est déjà relié à un autre compte : tes amis ne voient pas ta flamme.</p>}
      {s.chesscom && !s.shareFlame && <p class="friends-note">Ta flamme est masquée pour tes amis (<a href="/settings">réglages</a>).</p>}
      <ol class="friend-list">
        {lines.map((l, i) => {
          const r = l.row;
          const f = cur(l);
          const wait = l.me ? f > 0 && !flameLit.value : r ? pending(r) : false;
          return (
            <li key={l.name + (l.me ? ':me' : '')} class={`friend${l.me ? ' me' : ''}`}>
              <span class="friend-rank num">{i + 1}</span>
              <Avatar src={r?.avatar} name={l.name} />
              <span class="friend-name">
                <b class="ellipsis">{l.me ? 'Toi' : l.name}</b>
                {!r && <small class="muted ellipsis">{st.loading ? 'Chargement…' : 'Pas encore sur Le juste coup'}</small>}
              </span>
              {r && (
                <span class="friend-recs">
                  <small class="rec">Record flamme <b class="num">{r.flame_best} j</b></small>
                  <small class="rec">Record streak <b class="num">{r.streak_best}</b></small>
                </span>
              )}
              {r && (
                <span class={`flame-chip ${f > 0 ? (wait ? 'waiting' : 'lit') : 'off'}`} title={wait ? 'Pas encore joué aujourd’hui' : f > 0 ? 'Flamme allumée aujourd’hui' : 'Flamme éteinte'}>
                  <IconFlame /><span class="num">{Math.max(0, f)}</span>
                </span>
              )}
              {!l.me && <button class="icon-btn friend-x" aria-label={`Retirer ${l.name}`} onClick={() => removeFriend(l.name)}><IconClose /></button>}
            </li>
          );
        })}
      </ol>
      {s.friends.length < MAX_FRIENDS && (
        <form class="cc-form friends-form" onSubmit={submit}>
          <label class="cc-input">
            <span>Pseudo Chess.com</span>
            <input value={value} onInput={(e) => { setValue((e.target as HTMLInputElement).value); setErr(null); }} placeholder="pseudo_de_ton_ami" autocomplete="off" autocapitalize="off" spellcheck={false} maxLength={80} aria-label="Pseudo Chess.com d’un ami" aria-invalid={!!err} />
          </label>
          <div class="cc-buttons">
            <button class="btn btn-primary" type="submit" disabled={busy || !value.trim()}>{busy ? 'Recherche…' : 'Ajouter'}</button>
            {s.friends.length > 0 && <button class="icon-btn" type="button" aria-label="Actualiser" disabled={st.loading} onClick={() => void refreshFriends()}><IconSync /></button>}
          </div>
          {err && <p class="form-error" role="alert">{err}</p>}
        </form>
      )}
      <small class="muted friends-foot">Chess.com ne partage pas la liste d’amis : ajoute-les ici par pseudo. Ils apparaissent dès qu’ils utilisent Le juste coup avec un compte relié.</small>
    </div>
  );
}
