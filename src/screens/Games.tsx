import { useEffect, useState } from 'preact/hooks';
import { IconBack, IconExternal, IconNext } from '../components/Icons';
import { ScanCard, timeClass } from '../components/GameScan';
import { navigate } from '../lib/router';
import { settings } from '../lib/store';
import { chesscom, setChessComUser } from '../lib/chesscom';
import { bank, BATCH, loadBank, remaining, scan, startScan, stopScan, type GameMeta } from '../lib/games';

const RESULT_LABEL = { win: 'Gagnée', loss: 'Perdue', draw: 'Nulle' } as const;

/** "Mes parties": the tactics the player missed in their last Chess.com games. */
export function GamesScreen() {
  const user = settings.value.chesscom;
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let live = true;
    setReady(false);
    if (!user) { stopScan(); return; }
    void loadBank().then((b) => {
      if (!live || !b) return;
      setReady(true);
      // first visit: the 10 latest games; a batch cut short (app closed): carry on
      if (!scan.value.running && (b.queue.length || !b.games.length) && scan.value.phase !== 'error') void startScan();
    });
    return () => { live = false; };
  }, [user]);

  return (
    <div class="page games-page">
      <div class="page-head"><button class="icon-btn" aria-label="Retour" onClick={() => navigate('/')}><IconBack /></button><h1>Mes parties</h1></div>
      {!user ? <AskUser /> : !ready ? <div class="card empty"><div class="spinner dark" /></div> : <Bank user={user} />}
    </div>
  );
}

function AskUser() {
  const [value, setValue] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const loading = chesscom.value.loading;
  const submit = async (e: Event) => {
    e.preventDefault();
    setErr(null);
    const r = await setChessComUser(value);
    if (r) setErr(r);
  };
  return (
    <div class="card games-intro">
      <div class="big" aria-hidden="true">♟️</div>
      <h2>Tes coups ratés deviennent tes puzzles</h2>
      <p class="muted">
        Indique ton pseudo Chess.com : l’app analyse tes {BATCH} dernières parties et en tire les tactiques évidentes que tu as laissé passer.
        Tu peux jouer dès le premier problème trouvé, l’analyse continue en fond.
      </p>
      <form class="cc-form" onSubmit={submit}>
        <label class="cc-input">
          <span>chess.com/member/</span>
          <input value={value} onInput={(e) => { setValue((e.target as HTMLInputElement).value); setErr(null); }} placeholder="ton_pseudo" autocomplete="off" autocapitalize="off" spellcheck={false} maxLength={30} aria-label="Pseudo Chess.com" aria-invalid={!!err} />
        </label>
        <div class="cc-buttons">
          <button class="btn btn-primary" type="submit" disabled={loading || !value.trim()}>{loading ? 'Recherche…' : 'Analyser mes parties'}</button>
        </div>
        {err && <p class="form-error" role="alert">{err}</p>}
      </form>
    </div>
  );
}

function Bank({ user }: { user: string }) {
  const b = bank.value;
  const s = scan.value;
  if (!b) return null;
  const left = remaining(b).length;
  const played = Object.values(b.done);
  const firstTry = played.filter((o) => o === 1).length;
  const batchNo = Math.floor(b.games.length / BATCH) + (b.queue.length ? 1 : 0);
  const from = b.games.length + 1;
  // newest first: analysed games, then the batch in progress (older games)
  const queued = b.queue.map((q) => q.meta);
  const list = [...b.games, ...queued];
  const current = s.running && s.phase === 'analyse' ? s.current?.id : undefined;

  return (
    <>
      <p class="muted games-user">Chess.com : <b>{user}</b> · <a href="/settings">changer</a></p>

      {s.running && <ScanCard />}
      {s.phase === 'error' && s.error && (
        <div class="card games-error" role="alert">
          <p>{s.error}</p>
          <button class="btn" onClick={() => void startScan()}>Réessayer</button>
        </div>
      )}

      <section class="card games-play">
        <div>
          <h2 class="num">{left ? `${left} problème${left > 1 ? 's' : ''} à jouer` : s.running ? 'Analyse en cours' : 'Rien en attente'}</h2>
          <p class="muted">
            {left ? 'Tirés de tes parties, au moment où tu avais un coup gagnant.'
              : s.running ? 'Le premier problème arrive dès qu’il est trouvé : tu pourras jouer pendant que l’analyse continue.'
              : b.games.length ? 'Tous les problèmes trouvés sont faits.' : ''}
          </p>
          {played.length > 0 && <p class="games-score"><b class="num">{firstTry}</b> / <span class="num">{played.length}</span> trouvés du premier coup · les ratés rejoignent tes vieux démons</p>}
        </div>
        <div class="games-actions">
          <a class={`btn btn-primary btn-lg${left ? ' pulse' : ''}`} href="/games/train" aria-disabled={!left} onClick={(e) => { if (!left) e.preventDefault(); }}>
            <IconNext />Jouer
          </a>
          {!s.running && !s.exhausted && b.games.length > 0 && (
            <button class={`btn${left ? ' btn-ghost' : ''}`} onClick={() => void startScan()}>
              Analyser les parties {from} à {from + BATCH - 1}
            </button>
          )}
          {s.exhausted && <p class="muted">Toutes tes parties disponibles sont analysées.</p>}
        </div>
      </section>

      {list.length > 0 && (
        <section class="games-list">
          <h3>Tes parties{batchNo > 1 ? ` · ${b.games.length} analysées` : ''}</h3>
          {list.map((g) => <GameRow key={g.id} g={g} state={g.id === current ? 'now' : queued.some((q) => q.id === g.id) ? 'wait' : 'done'} />)}
        </section>
      )}
    </>
  );
}

function GameRow({ g, state }: { g: GameMeta; state: 'now' | 'wait' | 'done' }) {
  const date = g.date ? new Date(g.date * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
  return (
    <div class={`game-row ${state}`}>
      <span class={`res res-${g.result}`} title={RESULT_LABEL[g.result]} aria-label={RESULT_LABEL[g.result]} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <b class="ellipsis">contre {g.opp}{g.oppRating ? <span class="num muted"> ({g.oppRating})</span> : null}</b>
        <small class="muted">{[timeClass(g.timeClass), date].filter(Boolean).join(' · ')}</small>
      </div>
      {state === 'now' ? <span class="chip scan-now"><i class="dot-pulse" />en analyse</span>
        : state === 'wait' ? <span class="chip muted">en attente</span>
        : <span class={`chip num${g.found ? ' chip-gold' : ''}`}>{g.found ? `${g.found} problème${g.found > 1 ? 's' : ''}` : 'rien d’évident'}</span>}
      {g.url && <a class="icon-btn sm" href={g.url} target="_blank" rel="noopener noreferrer" aria-label="Voir la partie sur Chess.com"><IconExternal /></a>}
    </div>
  );
}
