# Le Juste Coup : documentation technique

Appli web (PWA) pour progresser en tactique aux échecs, construite sur les puzzles **Lichess (CC0)**.

- **Streak** : puzzles de plus en plus difficiles, 3 vies, pas de « passer », records et badges.
- **Tactiques** : 34 catégories (mats, fourchette, clouage, finales…) autour de ton rating (Glicko-2).
- **Mes vieux démons** : chaque puzzle raté devient un « vieux démon » qui revient en révision espacée (J+1, J+3, J+7, J+16).
- **Progression** : rating, courbe, forces et faiblesses, salle des trophées (badges par familles, barres de progression, échiquiers à débloquer), flamme quotidienne.
- Sans compte (données sur l'appareil), installable sur l'écran d'accueil, fonctionne hors ligne.

## Démarrer en local

Prérequis : Node.js 20 ou plus.

```bash
npm install
npm run dev        # http://localhost:5173
```

Autres commandes :

```bash
npm run build      # vérification TypeScript + build de production dans dist/
npm run preview    # sert dist/ (service worker actif, pour tester la PWA)
npm test           # tests du moteur de puzzle + rejeu de ~20 000 puzzles réels
```

## Déployer sur Vercel

1. Crée un dépôt GitHub et pousse ce dossier (`git init`, `git add .`, `git commit`, `git push`).
2. Sur vercel.com : **Add New → Project**, importe le dépôt. Vercel détecte Vite tout seul
   (`vercel.json` fixe déjà la commande de build, le dossier `dist`, la réécriture SPA et les en-têtes de cache).
3. Clique **Deploy**. Chaque push sur `main` redéploie la production.
4. Optionnel : active **Analytics** dans l'onglet du projet (pages vues ; les événements personnalisés demandent le plan Pro).

Sans GitHub : `npm i -g vercel` puis `vercel --prod` depuis ce dossier.

## Révision espacée et rappels

- Chaque puzzle raté devient une carte de révision : J+1, J+3, J+7, J+16. Réussi : étape suivante ;
  raté : retour à J+1 ; réussi à J+16 : la position est acquise et quitte la liste (`src/lib/srs.ts`).
- L'accueil affiche un bandeau « N positions à revoir aujourd'hui » et l'icône de l'appli installée porte un badge.
- **Flamme quotidienne** (`flameOf` dans `src/lib/store.ts`) : jours consécutifs avec au moins un puzzle **résolu**
  (ouvrir l'appli ne suffit pas). Une journée de l'appli va de 2 h à 2 h (`dayKeyOf` dans `src/lib/srs.ts`, même règle
  côté serveur avec `appDay`). Tant que la journée n'est pas finie, la flamme d'hier reste affichée « à garder ».
- Rappel push (`api/push.js`, `api/send.js`, `public/push-sw.js`) : **vers 18 h 30**, une fois par jour, seulement si aucun
  puzzle n'a été résolu dans la journée (« ta flamme s'éteint cette nuit » ou « ton puzzle du jour t'attend », plus le nombre
  de vieux démons à affronter). Jamais après 21 h 30 ; la notification expire à 2 h. Après 7 jours sans ouverture : un dernier message puis silence.
  `vercel.json` déclare 24 crons quotidiens (un par heure, à :30) : le plan Hobby déclenche chacun dans son heure, donc l'envoi
  part entre 18 h 30 et ~19 h 30 heure locale, quel que soit le fuseau. Pour 18 h 30 pile, il faut le plan Pro (cron à la minute)
  ou un cron externe qui appelle `/api/send` avec le `CRON_SECRET`.
  Le serveur ne connaît que l'abonnement push, le fuseau, les dates de révision, la longueur de la flamme et le dernier jour joué.

### Activer les rappels sur Vercel

1. Onglet **Storage** du projet → **Create Database** → **Upstash for Redis** (offre gratuite), relié au projet.
   Vercel ajoute seul `KV_REST_API_URL` et `KV_REST_API_TOKEN`.
2. **Settings → Environment Variables** : ajoute `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `CRON_SECRET`
   Les deux clés VAPID se génèrent avec `npx web-push generate-vapid-keys` ; `CRON_SECRET` est une longue chaîne aléatoire
   (par exemple `node -e "console.log(crypto.randomBytes(24).toString('base64url'))"`). Ne les commite pas.
   `VAPID_SUBJECT` est optionnel (par défaut l'URL de production).
3. Redéploie. Les réglages de l'appli proposent alors les rappels ; sur iPhone, seulement une fois l'appli ajoutée à l'écran d'accueil (iOS 16.4+).
4. Vérifier la config : `https://<ton-domaine>/api/push` doit renvoyer une `publicKey` (si `null`, une variable manque).
5. Test de bout en bout : **Réglages → Rappel quotidien → Tester → Envoyer**. Le serveur envoie tout de suite une vraie
   notification à cet appareil (une fois par minute au plus) ; ça ne compte pas comme le rappel du jour.
6. Test du cron : **Settings → Cron Jobs → Run** sur `/api/send`, ou
   `curl -H "Authorization: Bearer $CRON_SECRET" https://<ton-domaine>/api/send`. La réponse (`devices`, `sent`, `skipped`…)
   dit combien d'appareils sont inscrits ; hors 18 h 30–21 h 30, ou si le puzzle du jour est fait, tout est `skipped`.

## Compte Google et Chess.com

- **Connexion Google facultative** (Supabase Auth, flux PKCE) dans les Réglages : la progression, le rating, les badges,
  les erreurs à revoir et le pseudo Chess.com sont sauvegardés en ligne (`src/lib/cloud.ts`). Sans compte, tout reste local.
- À la connexion et à chaque retour dans l'appli, la copie en ligne et celle de l'appareil sont **fusionnées** sans rien perdre
  (`src/lib/merge.ts` : records max, badges et historiques réunis, rating le plus récent, révision la plus avancée).
- Le client Supabase (~57 Ko gzip) n'est chargé que si le joueur se connecte.
- Variables (`.env`, publiques par conception) : `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
  La sécurité repose sur les règles RLS de `supabase/schema.sql` (chacun ne lit et n'écrit que sa ligne).
- **Mise en place Supabase** : coller `supabase/schema.sql` dans SQL Editor ; Authentication → Providers → Google
  (Client ID / Secret d'un client OAuth « Web » Google Cloud dont l'URI de redirection est
  `https://kegilwqwvbvhaimicilh.supabase.co/auth/v1/callback`) ; Authentication → URL Configuration : Site URL = site de prod,
  Redirect URLs = `https://<site>/**` et `http://localhost:5173/**`.
- **Chess.com** : pseudo dans les Réglages, ratings (rapide, blitz, bullet, par jour), tactiques et Puzzle Rush dans « Ma progression ».
  Données publiques lues par `api/chesscom.js` (cache Vercel 10 min), avec repli direct sur l'API Chess.com en local.
  Pour un nouveau joueur, l'appli propose de partir du niveau tactique Chess.com.
- **Amis** (`src/lib/friends.ts`, `src/components/Friends.tsx`) : l'API publique Chess.com ne donne pas la liste d'amis,
  on les ajoute donc par pseudo Chess.com (30 au plus). Chaque joueur connecté qui a relié son pseudo publie une ligne
  dans la table `profiles` (flamme, jour de la flamme, fin de sa journée, records, avatar), sauf s'il coupe
  « Partager ma flamme ». Personne ne peut lister la table : les amis se lisent via la fonction `friends_lookup(names)`,
  qui ne renvoie que ces colonnes pour les pseudos demandés. Un pseudo ne peut être relié qu'à un seul compte
  (index unique) ; limite connue : la propriété du pseudo Chess.com n'est pas vérifiée, le premier qui le relie le garde.
- **Badges** (`src/lib/badges.ts`) : flamme (3 à 365 jours), streak, rating fiable (1400 à 2000), volume, révisions, défis
  (lève-tôt, oiseau de nuit, Chess.com relié…). Récompenses : échiquiers Néon (flamme 7 j), Brasier (flamme 30 j), Or (streak 30).

## Données des puzzles

Les fichiers sont déjà générés dans `public/puzzles/v1/` (~14 Mo bruts, ~5 Mo compressés) :

- `s/{tranche}-{k}.json` : 2 500 puzzles par tranche de 100 Elo (400 à 2800), découpés en paquets de 320 (~16 Ko gzip).
- `t/{thème}.json` : jusqu'à 100 puzzles par tranche et par thème, triés par difficulté.
- Chaque fichier contient son propre dictionnaire de thèmes. Tous les puzzles exportés sont rejoués et validés au build.

Pour régénérer (base mise à jour par Lichess) :

1. Télécharger `https://database.lichess.org/lichess_db_puzzle.csv.zst` et le décompresser (`zstd -d`).
2. Augmenter `VERSION` dans `scripts/build-puzzles.ts` **et** `BASE` dans `src/lib/puzzles.ts` (nouveau dossier `v2`, à cause du cache `immutable`), ainsi que le chemin de préchargement dans `index.html` et `vercel.json`.
3. `node scripts/build-puzzles.ts chemin/vers/lichess_db_puzzle.csv` (≈ 2 min, rapport dans `scripts/coverage-report.json`).

### Positions de défense

`public/data/defense-v1.json` alimente les modes Défense (Défends-toi, Survie, Quelle est la menace ?, Les trois candidats). Il part de la même base Lichess : puzzles `equality` ou `defensiveMove` (sans mat ni gain écrasant), populaires et bien notés. Chaque position est ensuite vérifiée par Stockfish :

- le coup du puzzle est le meilleur, il tient (évaluation ≥ −0,5) et tous les autres perdent au moins 2,5 pions ;
- la menace adverse (coup nul) n'est gardée que si elle est claire et unique ; sinon l'étape « Quelle est la menace ? » est sautée ;
- jusqu'à 5 coups tentants qui perdent (choix suivants du moteur, prises et échecs) sont gardés avec leur réfutation.

Format : `{ t: [thèmes], p: [[id, fen, "coups uci", rating, [thèmes], "menace uci…|code" ou "", ["leurre|réfutation uci…|code", …]]] }`, codes `M3` (mat en 3), `Q`, `R`, `B`, `P`, `L` (position perdue). Un coup raté absent du fichier est réfuté en direct par le Stockfish du navigateur.

Pour régénérer (≈ 1 h sur 4 cœurs, Stockfish installé) :

```
node --experimental-transform-types scripts/build-defense.ts chemin/vers/lichess_db_puzzle.csv [chemin/vers/stockfish]
```

Variables : `PER_BAND` (positions visées par tranche de 100 Elo, 110), `NODES` (nœuds par analyse, 800 000), `WORKERS` (4). Le fichier est servi depuis `/data/` : le service worker le garde pour le hors-ligne.

## Pièces et icônes

Les 12 pièces fournies sont dans `assets/pieces/*.png`. `npm run assets` les convertit en WebP (`public/pieces/`)
et génère les icônes de l'appli (`public/icons/`) à partir du cavalier.

## Nom de l'appli

Le nom est défini dans `src/config.ts`, `index.html` (titre, meta) et `vite.config.ts` (manifeste PWA).

## Technique

Vite 8 + Preact 11 + @preact/signals, chess.js pour les règles, échiquier maison (Pointer Events, animations GPU),
sons synthétisés en WebAudio, service worker Workbox (vite-plugin-pwa). JS initial ≈ 24 Ko gzip (l'échiquier et chess.js,
≈ 22 Ko, sont chargés à part). Validation des coups alignée sur Lichess : le premier coup est celui de l'adversaire,
tout mat est accepté, la pièce de promotion compte, le roque « roi sur tour » est accepté.

Crédits : puzzles [Lichess](https://database.lichess.org/#puzzles) (CC0), [chess.js](https://github.com/jhlywa/chess.js) (BSD-2).

## Mascottes

À chaque puzzle réussi, une mascotte (un petit pion dessiné en SVG) apparaît avec le thème du puzzle.
Il y en a une par thème, dessinées dans `src/components/Mascot.tsx`.

Pour remplacer une mascotte par ta propre illustration :
1. Dépose l'image dans `public/mascots/`, par exemple `public/mascots/fork.webp` (carrée, fond transparent ou rond, 256 px suffit).
2. Ajoute-la dans `src/lib/mascots.ts` : `export const MASCOT_IMAGES = { fork: '/mascots/fork.webp' };`

Les identifiants des thèmes sont ceux de `src/lib/categories.ts` (`mateIn2`, `skewer`, `fork`, `pin`…).
