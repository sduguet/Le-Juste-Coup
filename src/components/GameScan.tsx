import { scan, type ScanState } from '../lib/games';
import type { GameCtx } from '../lib/gamescan';

const TIME_CLASS: Record<string, string> = { bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapide', daily: 'Partie longue' };
export const timeClass = (t?: string) => (t ? TIME_CLASS[t] ?? t : '');
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? 's' : ''}`;

/** One line for the trainer header while the analysis runs. */
export function scanLine(s: ScanState): string | null {
  if (!s.running) return null;
  if (s.phase === 'fetch') return 'Récupération de tes parties…';
  if (s.phase === 'engine') return 'Démarrage du moteur…';
  return `Analyse ${s.index}/${s.total} · ${plural(s.found, 'trouvé')}`;
}

/** Loader: the batch being analysed, game by game. */
export function ScanCard() {
  const s = scan.value;
  const pct = s.total ? Math.round(((Math.max(0, s.index - 1) + (s.phase === 'analyse' ? s.sub : 0)) / s.total) * 100) : 0;
  const g = s.current;
  return (
    <div class="card scan-card" role="status" aria-live="polite">
      <div class="scan-head">
        <div class="scan-loader" aria-hidden="true"><i /><i /><i /></div>
        <div style={{ minWidth: 0, flex: 1 }}>
          <b>
            {s.phase === 'fetch' ? 'Récupération de tes parties…'
              : s.phase === 'engine' ? 'Démarrage du moteur d’analyse…'
              : `Analyse de la partie ${s.index} sur ${s.total}`}
          </b>
          <small class="muted ellipsis">
            {g ? `contre ${g.opp}${g.oppRating ? ` (${g.oppRating})` : ''}${g.timeClass ? ` · ${timeClass(g.timeClass)}` : ''}` : 'Chess.com'}
          </small>
        </div>
        <span class="chip num scan-found" title="Problèmes trouvés dans ce lot">{plural(s.found, 'problème')}</span>
      </div>
      <div class="bar eval-bar scan-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Avancement de l’analyse">
        <i style={{ width: `${Math.max(4, pct)}%` }} />
      </div>
    </div>
  );
}

/** Where the position comes from; after the puzzle, the move actually played (same height: the board never moves). */
export function GameCtxCard({ ctx, revealed }: { ctx: GameCtx; revealed: boolean }) {
  const date = ctx.date ? new Date(ctx.date * 1000).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '';
  return (
    <div class="side-card game-ctx">
      <b class="ellipsis">Ta partie contre {ctx.opp}{ctx.oppRating ? <span class="num muted"> ({ctx.oppRating})</span> : null}</b>
      {revealed
        ? <small class="game-ctx-played ellipsis">Coup {ctx.moveNo} · en partie, tu avais joué <b class="san">{ctx.playedSan}</b></small>
        : <small class="muted ellipsis">{[timeClass(ctx.timeClass), date, `coup ${ctx.moveNo}`].filter(Boolean).join(' · ')}</small>}
    </div>
  );
}
