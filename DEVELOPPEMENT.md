# Le Juste Coup : documentation technique

Appli web (PWA) pour progresser en tactique aux échecs, construite sur les puzzles **Lichess (CC0)**.

- **Streak** : puzzles de plus en plus difficiles, 3 vies, un « passer » par partie, records et badges.
- **Tactiques** : 34 catégories (mats, fourchette, clouage, finales…) autour de ton rating (Glicko-2).
- **Revoir mes erreurs** : chaque puzzle raté revient en révision espacée (J+1, J+3, J+7, J+16, J+35).
- **Progression** : rating, courbe, forces et faiblesses, badges, flamme quotidienne (objectif 10 puzzles).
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

- Chaque puzzle raté devient une carte de révision : J+1, J+3, J+7, J+16, J+35. Réussi : étape suivante ;
  raté : retour à J+1 ; réussi à J+35 : la position est acquise et quitte la liste (`src/lib/srs.ts`).
- L'accueil affiche un bandeau « N positions à revoir aujourd'hui » et l'icône de l'appli installée porte un badge.
- Rappels push (`api/push.ts`, `api/send.ts`, `public/push-sw.js`) : une notification par jour au maximum,
  seulement s'il y a des erreurs à revoir ou une flamme à protéger, 5 par semaine au plus, jamais entre 21 h 30 et 8 h,
  ralentissement après 3 rappels ignorés, un dernier message après 7 jours sans ouverture puis silence.
  Envoi groupé une fois par jour vers 18 h (heure de Paris) par Vercel Cron (`vercel.json`, compatible plan Hobby).
  Le serveur ne connaît que l'abonnement push, le fuseau, les dates de révision, la longueur de la flamme et le dernier jour joué.

### Activer les rappels sur Vercel

1. Onglet **Storage** du projet → **Create Database** → **Upstash for Redis** (offre gratuite), relié au projet.
   Vercel ajoute seul `KV_REST_API_URL` et `KV_REST_API_TOKEN`.
2. **Settings → Environment Variables** : ajoute `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` et `CRON_SECRET`
   Les deux clés VAPID se génèrent avec `npx web-push generate-vapid-keys` ; `CRON_SECRET` est une longue chaîne aléatoire
   (par exemple `node -e "console.log(crypto.randomBytes(24).toString('base64url'))"`). Ne les commite pas.
   `VAPID_SUBJECT` est optionnel (par défaut l'URL de production).
3. Redéploie. Les réglages de l'appli proposent alors les rappels ; sur iPhone, seulement une fois l'appli ajoutée à l'écran d'accueil (iOS 16.4+).
4. Test manuel de l'envoi : `curl -H "Authorization: Bearer $CRON_SECRET" https://<ton-domaine>/api/send`.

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

## Données des puzzles

Les fichiers sont déjà générés dans `public/puzzles/v1/` (~14 Mo bruts, ~5 Mo compressés) :

- `s/{tranche}-{k}.json` : 2 500 puzzles par tranche de 100 Elo (400 à 2800), découpés en paquets de 320 (~16 Ko gzip).
- `t/{thème}.json` : jusqu'à 100 puzzles par tranche et par thème, triés par difficulté.
- Chaque fichier contient son propre dictionnaire de thèmes. Tous les puzzles exportés sont rejoués et validés au build.

Pour régénérer (base mise à jour par Lichess) :

1. Télécharger `https://database.lichess.org/lichess_db_puzzle.csv.zst` et le décompresser (`zstd -d`).
2. Augmenter `VERSION` dans `scripts/build-puzzles.ts` **et** `BASE` dans `src/lib/puzzles.ts` (nouveau dossier `v2`, à cause du cache `immutable`), ainsi que le chemin de préchargement dans `index.html` et `vercel.json`.
3. `node scripts/build-puzzles.ts chemin/vers/lichess_db_puzzle.csv` (≈ 2 min, rapport dans `scripts/coverage-report.json`).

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
