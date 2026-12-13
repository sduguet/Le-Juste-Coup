import { APP_NAME } from '../config';
export function About() {
  return (
    <div class="page prose" style={{ maxWidth: '720px' }}>
      <div class="page-head"><h1>À propos</h1></div>
      <div class="card">
        <h3>{APP_NAME}</h3>
        <p>Une appli pour progresser en tactique aux échecs : une Streak de puzzles de plus en plus difficiles, et un entraînement par thème autour de ton niveau.</p>
        <p>Tout fonctionne sans compte : ta progression est enregistrée sur cet appareil. Installe l’appli sur ton écran d’accueil pour que le navigateur ne l’efface pas.</p>
        <h3 style={{ marginTop: '18px' }}>Crédits</h3>
        <p>Puzzles : <a href="https://database.lichess.org/#puzzles" target="_blank" rel="noopener">base de puzzles Lichess</a>, domaine public (CC0).</p>
        <p>Règles des coups : <a href="https://github.com/jhlywa/chess.js" target="_blank" rel="noopener">chess.js</a> (BSD-2). Interface : <a href="https://preactjs.com" target="_blank" rel="noopener">Preact</a> (MIT).</p>
        <p>Analyse de tes parties : <a href="https://stockfishchess.org" target="_blank" rel="noopener">Stockfish</a> 19 (<a href="/engine/Copying.txt" target="_blank" rel="noopener">GPL v3</a>), via <a href="https://github.com/nmrugg/stockfish.js" target="_blank" rel="noopener">stockfish.js</a>. Parties : <a href="https://www.chess.com/news/view/published-data-api" target="_blank" rel="noopener">API publique Chess.com</a>.</p>
        <h3 style={{ marginTop: '18px' }}>Raccourcis clavier</h3>
        <p><b>N</b> ou <b>Entrée</b> : puzzle suivant · <b>H</b> : indice (thèmes)</p>
      </div>
    </div>
  );
}
