import { useState } from 'preact/hooks';
import { settings, stats, dayKey } from '../lib/store';
import { Mascot } from '../components/Mascot';
import { IconBack, IconChevron } from '../components/Icons';
import { navigate } from '../lib/router';
import {
  AID_LABEL, clock, configLabel, dailyKey, loadPrefs, recordKey, savePrefs, SIDE_LABEL,
  type Aid, type CoordPrefs, type SideSetting,
} from '../lib/coords';
import { LEVEL_NAMES, LEVELS, levelsLabel, readKey, type Level } from '../lib/notation-levels';

/** Segmented control (one choice among a few). */
export function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div class="setting">
      <div class="s-text"><b>{label}</b></div>
      <div class="seg" role="group" aria-label={label}>
        {options.map(([v, l]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{l}</button>)}
      </div>
    </div>
  );
}
export function Toggle({ label, sub, value, onChange }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div class="setting">
      <div class="s-text"><b>{label}</b>{sub && <small>{sub}</small>}</div>
      <button type="button" class="switch" role="switch" aria-checked={value} aria-label={label} onClick={() => onChange(!value)} />
    </div>
  );
}

const OPEN_KEY = 'ljc:coords-open';
type Panel = 'hunt' | 'read';

export function CoordsHub() {
  const [p, setP] = useState<CoordPrefs>(loadPrefs);
  const [open, setOpen] = useState<Record<Panel, boolean>>(() => { try { return JSON.parse(localStorage.getItem(OPEN_KEY) ?? '{}'); } catch { return {} as Record<Panel, boolean>; } });
  const set = (patch: Partial<CoordPrefs>) => { savePrefs(patch); setP((x) => ({ ...x, ...patch })); };
  const c = stats.value.coords;
  const n = stats.value.notation;
  const huntMode = p.mode === 'name' ? 'name' : 'find';
  const cfg = { ...p, mode: huntMode } as const;
  const best = c.best[recordKey(cfg)];
  const series = c.series[recordKey(cfg)];
  const daily = c.best[dailyKey(dayKey())];
  const beginner = c.runs.length < 3;
  const warm = { ...p, sudden: false, noTimer: false };
  const lineBest = c.best[recordKey({ ...warm, mode: 'line' })];
  const colorBest = c.best[recordKey({ ...warm, mode: 'color' })];
  const readBest = n.best[readKey(p.levels, p.lang, p.readNoCoords || !settings.value.coords)];
  const toggleLevel = (l: Level) => {
    const on = p.levels.includes(l);
    // at least one level stays ticked
    if (on && p.levels.length === 1) return;
    set({ levels: LEVELS.filter((x) => (x === l ? !on : p.levels.includes(x))) });
  };
  /** Settings stay folded (three things at most before playing); each panel remembers whether it was open. */
  const toggleOpen = (k: Panel) => (e: Event) => {
    const next = { ...open, [k]: (e.currentTarget as HTMLDetailsElement).open };
    if (next[k] === !!open[k]) return;
    setOpen(next);
    try { localStorage.setItem(OPEN_KEY, JSON.stringify(next)); } catch { /* */ }
  };

  const warmups = (
    <section class="family" data-family="basics" key="warm">
      <h2>Échauffements</h2>
      {beginner && <p class="muted co-hub-lead">Nouveau ? Commence par ces deux exercices de 30 secondes.</p>}
      <div class="home-grid co-grid">
        <a class="cren cren-sm link-card deal" style={{ '--i': 1 } as any} href="/coords/play?mode=line">
          <div class="ico"><Mascot theme="coords" size={54} disc={false} /></div>
          <div><h3>Colonne ou rangée</h3><p>Touche n’importe quelle case de la colonne f.{lineBest !== undefined ? ` Record ${lineBest}` : ''}</p></div>
          <IconChevron />
        </a>
        <a class="cren cren-sm link-card deal" style={{ '--i': 2 } as any} href="/coords/play?mode=color">
          <div class="ico"><Mascot theme="quietMove" size={54} disc={false} /></div>
          <div><h3>Clair ou sombre ?</h3><p>Sans plateau, 30 s, deux boutons.{colorBest !== undefined ? ` Record ${colorBest}` : ''}</p></div>
          <IconChevron />
        </a>
      </div>
    </section>
  );

  const modes = (
    <section class="family" data-family="basics" key="modes">
      <h2>Les modes</h2>
      <div class="co-hub-cards">
        <div class="cren co-mode-card deal" style={{ '--i': 1 } as any}>
          <div class="co-mode-head">
            <div class="tc-ico"><Mascot theme="coords" size={76} /></div>
            <div>
              <h3 class="ribbon">Chasse aux cases</h3>
              <p>{huntMode === 'find' ? 'Une case s’affiche, touche-la.' : 'Une case s’allume, donne son nom.'} 60 s, une erreur coûte 3 s.</p>
            </div>
          </div>
          <div class="kpi co-kpi">
            <small>Record · {configLabel(cfg)}</small>
            <b class="num">{best === undefined ? '—' : p.noTimer ? clock(best) : best}</b>
            {series ? <span>Meilleure série : {series}</span> : null}
          </div>
          <a class="btn btn-primary btn-lg btn-block" href={`/coords/play?mode=${huntMode}`}>Jouer</a>
          <details class="co-settings" open={!!open.hunt} onToggle={toggleOpen('hunt')}>
            <summary class="opt-toggle">Réglages · {SIDE_LABEL[p.side]} · {AID_LABEL[p.aid]}{p.sudden ? ' · mort subite' : ''}{p.noTimer ? ' · sans chrono' : ''}</summary>
            <Seg label="Sens" value={huntMode} options={[['find', 'Trouve la case'], ['name', 'Nomme la case']]} onChange={(v) => set({ mode: v })} />
            <Seg<SideSetting> label="Côté" value={p.side} options={[['w', 'Blancs'], ['b', 'Noirs'], ['alt', 'Alterné']]} onChange={(v) => set({ side: v })} />
            {huntMode === 'find' && <Seg<Aid> label="Coordonnées" value={p.aid} options={[['edges', 'Bords'], ['faded', 'Estompées'], ['none', 'Aucune']]} onChange={(v) => set({ aid: v })} />}
            {huntMode === 'name' && <Seg label="Réponse" value={p.answer} options={[['choices', '4 choix'], ['pad', 'Pavé']]} onChange={(v) => set({ answer: v })} />}
            <Toggle label="Mort subite" sub="Une seule erreur et la partie s’arrête" value={p.sudden} onChange={(v) => set({ sudden: v })} />
            <Toggle label="Sans chrono" sub={`${30} cases à ton rythme, le record est ton temps`} value={p.noTimer} onChange={(v) => set({ noTimer: v })} />
            <Toggle label="Gaucher" sub="Boutons et panneau du côté gauche" value={p.lefty} onChange={(v) => set({ lefty: v })} />
          </details>
        </div>

        <div class="cren co-mode-card deal" style={{ '--i': 2 } as any}>
          <div class="co-mode-head">
            <div class="tc-ico"><Mascot theme="promotion" size={76} /></div>
            <div>
              <h3 class="ribbon">Lis le coup</h3>
              <p>La notation s’affiche (Cf3, exd5, <span style={{ whiteSpace: 'nowrap' }}>O-O</span>…) : joue le coup sur l’échiquier. 60 s.</p>
            </div>
          </div>
          <div class="kpi co-kpi">
            <small>Record · {levelsLabel(p.levels)} · {p.lang === 'fr' ? 'français' : 'anglais'}{p.readNoCoords ? ' · sans coordonnées' : ''}</small>
            <b class="num">{readBest ?? '—'}</b>
          </div>
          <a class="btn btn-primary btn-lg btn-block" href="/notation">Jouer</a>
          <details class="co-settings" open={!!open.read} onToggle={toggleOpen('read')}>
            <summary class="opt-toggle">Réglages · {p.levels.length === 1 ? LEVEL_NAMES[p.levels[0]] : `${p.levels.length} niveaux`} · {p.lang === 'fr' ? 'FR' : 'EN'}{p.readNoCoords ? ' · sans coordonnées' : ''}</summary>
            <fieldset class="setting co-levels">
              <legend class="s-text"><b>Niveaux</b><small>Coche ceux que tu veux : les coups sont tirés au hasard parmi eux.</small></legend>
              <div class="co-checks">
                {LEVELS.map((l) => {
                  const on = p.levels.includes(l);
                  const last = on && p.levels.length === 1;
                  return (
                    <label key={l} class={`co-check${on ? ' on' : ''}`} title={last ? 'Garde au moins un niveau' : undefined}>
                      <input type="checkbox" checked={on} disabled={last} onChange={() => toggleLevel(l)} />
                      <span class="co-check-box" aria-hidden="true" />
                      {LEVEL_NAMES[l]}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <Seg label="Notation" value={p.lang} options={[['fr', 'Française (C, F, T, D, R)'], ['en', 'Anglaise (N, B, R, Q, K)']]} onChange={(v) => set({ lang: v })} />
            <Toggle label="Masquer les coordonnées" sub="Plus de lettres ni de chiffres autour de l’échiquier : à toi de les connaître" value={p.readNoCoords} onChange={(v) => set({ readNoCoords: v })} />
          </details>
        </div>

        <a class="cren cren-sm link-card co-daily deal" style={{ '--i': 3 } as any} href="/coords/play?daily">
          <div class="ico"><span aria-hidden="true" class="co-daily-ico">★</span></div>
          <div>
            <h3>Défi du jour</h3>
            <p>{daily !== undefined ? `Ton score du jour : ${daily}. Défie tes amis avec le même tirage.` : 'Les mêmes cases pour tout le monde aujourd’hui. Une tentative classée.'}</p>
          </div>
          <IconChevron />
        </a>
      </div>
    </section>
  );

  return (
    <div class="page co-hub">
      <div class="page-head">
        <button class="icon-btn" aria-label="Retour" onClick={() => navigate('/')}><IconBack /></button>
        <div>
          <h1>Coordonnées</h1>
          <p class="muted" style={{ margin: '6px 0 0' }}>Lis l’échiquier sans réfléchir, des deux côtés.</p>
        </div>
      </div>
      {beginner ? [warmups, modes] : [modes, warmups]}
    </div>
  );
}
