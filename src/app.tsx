import { match, path } from './lib/router';
import { Shell } from './components/Shell';
import { Flash, Toasts } from './components/Fx';
import { InstallBanner } from './components/Install';
import { Home } from './screens/Home';
import { Themes } from './screens/Themes';
import { signal } from '@preact/signals';
import { Profile } from './screens/Profile';
import { Settings } from './screens/Settings';
import { About } from './screens/About';
import { CoordsHub } from './screens/CoordsHub';
import { DefenseHub } from './screens/DefenseHub';
import { useEffect } from 'preact/hooks';
import { APP_NAME } from './config';
import { getCategory } from './lib/categories';
import { openingName } from './lib/opening-names';

type GameMod = typeof import('./screens/game');
const gameMod = signal<GameMod | null>(null);
let gameP: Promise<GameMod> | null = null;
export const loadGame = () => (gameP ??= import('./screens/game').then((m) => (gameMod.value = m)));
// warm the game chunk once the home screen is idle
if (typeof window !== 'undefined') {
  const idle = (window as any).requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500));
  idle(() => { void loadGame().catch(() => { gameP = null; }); });
}
const Loading = () => <div class="game"><div class="board-wrap" style={{ marginTop: '64px' }}><div class="board" /><div class="board-loading"><div class="spinner" /></div></div></div>;

export function App() {
  const G = gameMod.value;
  const p = path.value;
  let view, game = false, title = APP_NAME;
  let m;
  if (match('/', p)) view = <Home />;
  else if (match('/streak', p)) { view = G ? <G.StreakScreen /> : <Loading />; game = true; title = `Streak · ${APP_NAME}`; }
  else if (match('/themes', p)) { view = <Themes />; title = `Tactiques · ${APP_NAME}`; }
  else if (match('/session', p)) { view = G ? <G.Trainer key="session" source={{ kind: 'session' }} /> : <Loading />; game = true; title = `Ma séance · ${APP_NAME}`; }
  else if ((m = match('/themes/:id', p))) {
    view = G ? <G.Trainer key={m.id} source={{ kind: 'theme', cat: m.id, learn: new URLSearchParams(location.search).has('learn') }} /> : <Loading />; game = true;
    title = `${getCategory(m.id)?.name ?? 'Thème'} · ${APP_NAME}`;
  }
  else if (match('/review', p)) { view = G ? <G.Trainer key="review" source={{ kind: 'review' }} /> : <Loading />; game = true; title = `Mes vieux démons · ${APP_NAME}`; }
  else if (match('/openings', p)) { view = G ? <G.OpeningsScreen /> : <Loading />; title = `Mes ouvertures · ${APP_NAME}`; }
  else if (match('/openings/train', p)) { view = G ? <G.LineTrainer key={location.search} kind="openings" /> : <Loading />; game = true; title = `Mes ouvertures · ${APP_NAME}`; }
  else if (match('/openings/quiz', p)) { view = G ? <G.OpeningQuiz key={location.search} /> : <Loading />; game = true; title = `Quiz d’ouvertures · ${APP_NAME}`; }
  else if ((m = match('/openings/puzzles/:family', p))) {
    const c = new URLSearchParams(location.search).get('c');
    const color = c === 'w' || c === 'b' ? c : undefined;
    view = G ? <G.Trainer key={'o' + m.family + (color ?? '')} source={{ kind: 'opening', family: m.family, color }} /> : <Loading />; game = true;
    title = `${openingName(m.family)} · ${APP_NAME}`;
  }
  else if (match('/games', p)) { view = G ? <G.GamesScreen /> : <Loading />; title = `Mes parties · ${APP_NAME}`; }
  else if (match('/games/train', p)) { view = G ? <G.Trainer key="games" source={{ kind: 'games' }} /> : <Loading />; game = true; title = `Mes parties · ${APP_NAME}`; }
  else if (match('/endgames', p)) { view = G ? <G.EndgamesScreen /> : <Loading />; title = `Finales théoriques · ${APP_NAME}`; }
  else if (match('/endgames/train', p)) { view = G ? <G.LineTrainer key={location.search} kind="endgames" /> : <Loading />; game = true; title = `Finales théoriques · ${APP_NAME}`; }
  else if (match('/coords', p)) { view = <CoordsHub />; title = `Coordonnées · ${APP_NAME}`; }
  else if (match('/coords/play', p)) { view = G ? <G.CoordsGame key={location.search} /> : <Loading />; game = true; title = `Coordonnées · ${APP_NAME}`; }
  else if (match('/notation', p)) { view = G ? <G.NotationGame /> : <Loading />; game = true; title = `Lis le coup · ${APP_NAME}`; }
  else if (match('/defense', p)) { view = <DefenseHub />; title = `Défense · ${APP_NAME}`; }
  else if (match('/defense/play', p)) { view = G ? <G.DefenseScreen key="play" /> : <Loading />; game = true; title = `Défends-toi · ${APP_NAME}`; }
  else if (match('/defense/survival', p)) { view = G ? <G.DefenseScreen key="survival" survival /> : <Loading />; game = true; title = `Survie · ${APP_NAME}`; }
  else if (match('/defense/threat', p)) { view = G ? <G.ThreatScreen /> : <Loading />; game = true; title = `Quelle est la menace ? · ${APP_NAME}`; }
  else if (match('/defense/candidates', p)) { view = G ? <G.CandidatesScreen /> : <Loading />; game = true; title = `Les trois candidats · ${APP_NAME}`; }
  else if (match('/profile', p)) { view = <Profile />; title = `Progression · ${APP_NAME}`; }
  else if (match('/settings', p)) { view = <Settings />; title = `Réglages · ${APP_NAME}`; }
  else if (match('/about', p)) { view = <About />; title = `À propos · ${APP_NAME}`; }
  else view = <div class="page"><div class="empty"><div class="big">♞</div><p>Page introuvable.</p><a class="btn btn-primary" href="/">Accueil</a></div></div>;

  useEffect(() => { document.title = title; }, [title]);
  useEffect(() => { if ((game || p.startsWith('/openings') || p.startsWith('/endgames') || p.startsWith('/games')) && !G) void loadGame().catch(() => { gameP = null; }); }, [game, G, p]);

  return (
    <>
      <Shell game={game}>{view}</Shell>
      {!game && <InstallBanner />}
      <Toasts inGame={game} />
      <Flash />
    </>
  );
}
