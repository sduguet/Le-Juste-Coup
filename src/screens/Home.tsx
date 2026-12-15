import { huntBest } from '../lib/coords';
import { dueReviews, flame as flameSig, flameLit, sessionDone, settings, stats, streakLevel, today as todaySig, updateStats, REST_EVERY } from '../lib/store';
import { RemindOptIn } from '../components/Reminders';
import { FlameChip } from '../components/Rewards';
import { IconBolt, IconChevron, IconCloud, IconFlame } from '../components/Icons';
import { Brand } from '../components/Shell';
import { Mascot } from '../components/Mascot';
import { BLOCKS, loadSession, sessionPlan } from '../lib/session';
import { account, cloudEnabled, signInWithGoogle } from '../lib/cloud';

/** Ask once a week of play is at stake, then not again for 3 weeks (conclave idea 14). */
const LOGIN_AFTER_DAYS = 7, LOGIN_AGAIN_MS = 21 * 864e5;

export function Home() {
  const s = stats.value;
  void todaySig.value;
  const st = loadSession();
  const plan = sessionPlan(st);
  const done = sessionDone.value;
  const started = plan.done > 0 && !done;
  const pct = done ? 1 : Math.min(1, plan.done / Math.max(1, plan.total));
  const hunt = huntBest(s.coords.best);
  const r = 34, C = 2 * Math.PI * r;
  const flame = flameSig.value;
  const lit = flameLit.value;
  const lvl = streakLevel.value;
  const due = dueReviews.value.length;
  const minutes = Math.max(8, Math.round((plan.total - plan.done) * 0.6));
  const sessions = Object.keys(s.sessionDays).length;
  const toRest = REST_EVERY - ((sessions - s.restEarned) % REST_EVERY);
  const askLogin = cloudEnabled && !account.value && Object.keys(s.solvedDays).length >= LOGIN_AFTER_DAYS && Date.now() - (s.loginAskedAt ?? 0) > LOGIN_AGAIN_MS;
  const rep = s.rep?.chosen?.length ?? 0;
  const cc = settings.value.chesscom;
  return (
    <div class="page">
      <div class="page-head mobile-brand"><Brand /><FlameChip /></div>
      {due > 0 && (
        <a class="due-banner demon-banner deal" href={done ? '/review' : '/session'}>
          <span class="due-count num">{due}</span>
          <span class="due-text">
            <b>{due > 1 ? `${due} vieux démons à affronter` : '1 vieux démon à affronter'}</b>
            <small>{done ? 'Les puzzles qui t’ont battu reviennent' : 'Ils t’attendent dans ta séance du jour'} · environ {Math.max(1, Math.round(due * 0.6))} min</small>
          </span>
          <IconChevron />
        </a>
      )}
      <RemindOptIn />
      {askLogin && (
        <div class="card login-ask deal">
          <IconCloud />
          <div style={{ flex: 1 }}>
            <b>Ne perds pas {Object.keys(s.solvedDays).length} jours de progression</b>
            <small>Connecte-toi avec Google : ta progression est sauvegardée et suit sur tous tes appareils.</small>
          </div>
          <div class="login-ask-actions">
            <button class="btn btn-ghost" onClick={() => updateStats(() => ({ loginAskedAt: Date.now() }))}>Plus tard</button>
            <button class="btn btn-blue" onClick={() => { updateStats(() => ({ loginAskedAt: Date.now() })); void signInWithGoogle(); }}>Se connecter</button>
          </div>
        </div>
      )}
      <section class="hero session-hero">
        <div class="hero-piece" aria-hidden="true"><Mascot theme={done ? 'famousMates' : 'default'} size={150} /></div>
        <span class="chip"><IconBolt />{done ? 'Séance faite' : 'Chaque jour'}</span>
        <div style={{ marginTop: '14px' }}><span class="wobble"><h2>Ma séance<br />du jour</h2></span></div>
        <span class="kicker">{done ? 'Objectif atteint !' : `Environ ${minutes} min`}</span>
        <p>{done ? 'Tu peux continuer ou finir sur une streak.' : 'Échauffement, vieux démons, tes faiblesses et du neuf : l’ordre qui fait progresser.'}</p>
        <ol class="session-steps" aria-label="Étapes de la séance">
          {BLOCKS.filter((b) => b.id !== 'openings' || rep > 0).map((b) => {
            const n = st.done[b.id] ?? 0;
            const tgt = b.id === 'demons' ? Math.min(b.target, n + due) : b.target;
            const ok = done || (b.id !== 'openings' && n >= tgt) || (b.id === 'openings' && st.openingsDone) || (b.id === 'demons' && tgt === 0);
            return <li key={b.id} class={ok ? 'ok' : ''}>{b.name}{b.id === 'demons' && due > 0 && !ok ? <span class="num"> · {due}</span> : null}</li>;
          })}
        </ol>
        <a class="btn btn-primary btn-lg" href={done ? '/streak' : '/session'} style={{ minWidth: '220px' }}>{done ? 'Une streak en dessert' : started ? 'Reprendre ma séance' : 'Lancer ma séance'}</a>
      </section>

      <div class="home-grid">
        <div class="cren cren-sm goal deal" style={{ '--i': 1 } as any}>
          <div class="ring" aria-label={done ? 'Séance du jour terminée' : `Séance : ${plan.done} puzzles sur ${plan.total}`}>
            <svg viewBox="0 0 80 80">
              <circle class="bg" cx="40" cy="40" r={r} />
              <circle class={`fg${pct >= 1 ? ' done' : ''}`} cx="40" cy="40" r={r} stroke-dasharray={C} stroke-dashoffset={C * (1 - pct)} />
            </svg>
            <div class="ring-label num"><span>{done ? '✓' : <>{plan.done}<span class="muted" style={{ fontSize: '12px' }}>/{plan.total}</span></>}</span></div>
          </div>
          <div style={{ flex: 1 }}>
            <h3>Objectif du jour</h3>
            <p style={{ margin: '4px 0 8px', fontSize: '14.5px', fontWeight: 600 }}>
              {done ? 'Séance faite, bravo !' : !lit
                ? flame > 0 ? 'Résous 1 puzzle avant 2 h pour garder ta flamme, puis termine ta séance.' : 'Résous 1 puzzle pour allumer ta flamme, puis termine ta séance.'
                : 'Flamme sauvée ! Termine ta séance pour l’objectif.'}
            </p>
            <span class={`flame${flame > 0 ? ' lit' : ''}${flame > 0 && !lit ? ' waiting' : ''}`} title={lit ? 'Flamme du jour allumée' : 'Pas encore de puzzle résolu aujourd’hui'}>
              <IconFlame /><span class="num">{flame}</span><small class="muted" style={{ fontSize: '14px', fontWeight: 700, fontFamily: 'var(--font)', textTransform: 'uppercase', letterSpacing: '.06em' }}>jour{flame > 1 ? 's' : ''}</small>
              {flame > 0 && !lit && <small class="flame-tag">à garder aujourd’hui</small>}
            </span>
            <p class="rest-line" title="Un jour de repos gagné toutes les 7 séances (2 au maximum). Il protège ta flamme un jour sans puzzle.">
              {s.restStock > 0
                ? <>🛌 <b class="num">{s.restStock}</b> jour{s.restStock > 1 ? 's' : ''} de repos en réserve</>
                : <>🛌 Prochain jour de repos dans <b class="num">{toRest}</b> séance{toRest > 1 ? 's' : ''}</>}
            </p>
          </div>
        </div>

        <div class="cren cren-sm train-card deal" style={{ '--i': 2, '--cren': '#5b8fd6' } as any}>
          <h3>Entraînement</h3>
          <div class="train-tiles">
            <a class="train-tile" href="/coords">
              <Mascot theme="coords" size={64} disc={false} />
              <b>Coordonnées</b>
              <small>{hunt ? `Record ${hunt}` : 'Lis l’échiquier'}</small>
            </a>
            <a class="train-tile train-tile-defense" href="/defense">
              <Mascot theme="defense" size={64} disc={false} />
              <b>Défense</b>
              <small>{s.defense.played ? `Rating ${Math.round(s.defense.glicko.rating)}` : 'Le seul coup qui tient'}</small>
            </a>
          </div>
        </div>

        <a class="cren cren-sm link-card deal" style={{ '--i': 2 } as any} href="/streak">
          <div class="ico"><Mascot theme="doubleCheck" size={54} disc={false} /></div>
          <div>
            <h3>Streak de puzzles</h3>
            <p>Trois vies, de plus en plus dur · record {s.streakBest}{lvl ? ` · niveau ${lvl}` : ''}</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card demon-card deal" style={{ '--i': 3 } as any} href="/review">
          <div class="ico">{due > 0 && <span class="ico-badge num">{due}</span>}<Mascot theme="demons" size={54} disc={false} /></div>
          <div>
            <h3>Mes vieux démons</h3>
            <p>{due ? `${due} à affronter aujourd’hui` : s.missed.length ? `${s.missed.length} en sommeil · aucun ne rôde aujourd’hui` : 'Aucun démon pour l’instant'}</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card deal" style={{ '--i': 4 } as any} href="/themes">
          <div class="ico"><Mascot theme="fork" size={54} disc={false} /></div>
          <div>
            <h3>Entraînement par thème</h3>
            <p>Fourchettes, clouages, mats… à ton niveau ({Math.round(s.glicko.rating)}).</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card deal" style={{ '--i': 5 } as any} href="/games">
          <div class="ico"><Mascot theme="hangingPiece" size={54} disc={false} /></div>
          <div>
            <h3>Mes parties Chess.com</h3>
            <p>{cc ? 'Les tactiques ratées dans tes dernières parties' : 'Relie ton pseudo : tes coups ratés deviennent des puzzles'}</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card deal" style={{ '--i': 6 } as any} href="/openings">
          <div class="ico"><Mascot theme="sacrifice" size={54} disc={false} /></div>
          <div>
            <h3>Mes ouvertures</h3>
            <p>{rep ? `${rep} ouverture${rep > 1 ? 's' : ''} au répertoire` : 'Choisis 1 à 3 ouvertures et retiens-les'}</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card deal" style={{ '--i': 7 } as any} href="/endgames">
          <div class="ico"><Mascot theme="rookEndgame" size={54} disc={false} /></div>
          <div>
            <h3>Finales théoriques</h3>
            <p>Lucena, Philidor, l’opposition… les positions à connaître par cœur.</p>
          </div>
          <IconChevron />
        </a>

        <a class="cren cren-sm link-card deal" style={{ '--i': 8 } as any} href="/profile">
          <div class="ico"><Mascot theme="promotion" size={54} disc={false} /></div>
          <div>
            <h3>Ma progression</h3>
            <p>{s.totalSolved} puzzles résolus · {Object.keys(s.badges).length} badge{Object.keys(s.badges).length > 1 ? 's' : ''}</p>
          </div>
          <IconChevron />
        </a>
      </div>
    </div>
  );
}
