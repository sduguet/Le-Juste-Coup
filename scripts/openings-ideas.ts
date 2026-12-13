/**
 * Handwritten ideas of the openings (conclave idea 21): 2–3 sentences per opening, and per branch.
 * A line takes the ideas of the first branch whose moves it starts with ('*' = any move).
 */
type Ideas = { opening: string[]; lines: { match: string[]; ideas: string[] }[] };
const M = (s: string) => s.split(' ');

export const IDEAS: Record<string, Ideas> = {
  italian: {
    opening: [
      'Le fou c4 vise f7, le point faible des Noirs tant que le roi n’a pas roqué.',
      'Les Blancs développent vite, roquent, puis préparent d4 avec c3 pour prendre le centre.',
    ],
    lines: [
      { match: M('e4 e5 Nf3 Nc6 Bc4 Nf6'), ideas: ['Défense des deux cavaliers : les Noirs attaquent e4 tout de suite.', 'Avec d3, tu protèges e4 calmement et tu gardes une partie riche, sans gambit à connaître.'] },
      { match: M('e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4'), ideas: ['Giuoco Piano : c3 puis d4 construit le centre idéal avec tempo sur le fou c5.', 'Après les échanges au centre, l’échec en b4 se pare par Nc3 : le développement passe avant le pion.'] },
      { match: M('e4 e5 Nf3 Nc6 Bc4 Bc5'), ideas: ['Giuoco Piano : les deux fous visent les rois. c3 prépare d4 et ouvre une case de repli au fou en c2.', 'Ne te précipite pas : roque, h3 pour empêcher Fg4, puis plan d4 ou jeu lent sur l’aile roi.'] },
      { match: M('e4 e5 Nf3 Nc6 Bc4 Be7'), ideas: ['Défense hongroise : les Noirs jouent solide et passif.', 'Prends l’espace avec c3 et d3 (ou d4), roque, et garde ton avantage de développement.'] },
      { match: M('e4 e5 Nf3 Nc6 Bc4 d6'), ideas: ['Défense Paris : les Noirs renforcent e5 mais enferment leur fou e7.', 'd4 tout de suite attaque le centre ; après dxe5, la dame noire peut devenir une cible.'] },
    ],
  },
  ruy: {
    opening: [
      'Le fou b5 attaque le cavalier qui défend e5 : une pression lente mais durable.',
      'Les Blancs roquent, jouent c3 et d4 (ou d3) et manœuvrent derrière leur centre.',
    ],
    lines: [
      { match: M('e4 e5 Nf3 Nc6 Bb5 a6'), ideas: ['Défense Morphy : a6 chasse le fou. Ba4 garde le clouage, Bb3 viendra après b5.', 'Avec d3 et c3, la structure est solide : le fou de b3 reste braqué sur f7.'] },
      { match: M('e4 e5 Nf3 Nc6 Bb5 d6'), ideas: ['Défense Steinitz : solide mais un peu passive, le fou noir f8 est enfermé.', 'Roque, c3 puis d4 : le centre blanc gagne de l’espace et les pièces noires manquent de cases.'] },
      { match: M('e4 e5 Nf3 Nc6 Bb5 Bc5'), ideas: ['Défense classique : le fou noir vise f2.', 'c3 prépare d4 avec gain de temps sur le fou : le centre blanc arrive avec tempo.'] },
      { match: M('e4 e5 Nf3 Nc6 Bb5 Nf6'), ideas: ['Défense berlinoise : les Noirs attaquent e4.', 'd3 protège tranquillement et garde toutes les pièces : une partie de manœuvres où tu as plus d’espace.'] },
    ],
  },
  scotch: {
    opening: [
      'd4 ouvre le centre tout de suite : les Blancs obtiennent un jeu de pièces libre.',
      'Après la prise en d4, le cavalier reprend au centre et les Blancs développent vite fou et roque.',
    ],
    lines: [
      { match: M('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4'), ideas: ['Après l’échange des cavaliers, ta dame centralisée en d4 domine, sans pouvoir être chassée facilement.', 'Développe vite (Nc3, Bg5 ou Be3) et roque souvent du grand côté pour attaquer.'] },
      { match: M('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nf6'), ideas: ['Variante Schmidt : les Noirs attaquent e4.', 'Nxc6 bxc6 puis Bd3 protège e4 ; les pions doublés noirs sont une cible pour plus tard.'] },
      { match: M('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Bc5'), ideas: ['Variante classique : le fou c5 attaque ton cavalier d4.', 'Échange en c6 ou défends avec Be3 : ne laisse pas les Noirs gagner un temps au centre.'] },
      { match: M('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Qf6'), ideas: ['Les Noirs sortent la dame tôt et menacent d4 et f2.', 'Be3 défend tout, c3 consolide : la dame noire va devoir bouger encore.'] },
      { match: M('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 d6'), ideas: ['Les Noirs jouent solide.', 'Échanger en c6 abîme leurs pions ; ensuite développe et roque.'] },
    ],
  },
  qg: {
    opening: [
      'c4 attaque le pion d5 pour lui disputer le centre : ce n’est pas un vrai gambit, le pion se récupère.',
      'Les Blancs développent cavaliers et fous (souvent Bg5 ou Bf4) puis jouent e3 et roquent.',
    ],
    lines: [
      { match: M('d4 d5 c4 e6'), ideas: ['Gambit dame refusé : les Noirs tiennent d5 avec e6.', 'Développe Nc3, Nf3 et un fou actif (Bg5 ou Bf4) avant e3 : le fou de cases noires sort avant d’être enfermé.'] },
      { match: M('d4 d5 c4 c6'), ideas: ['Défense slave : les Noirs gardent d5 sans enfermer leur fou c8.', 'Nc3 et Nf3, puis selon le fou noir, Bg5 ou e3 : un jeu de développement normal.'] },
      { match: M('d4 d5 c4 dxc4'), ideas: ['Gambit dame accepté : les Noirs prennent, mais ne pourront pas garder le pion.', 'e3 puis Bxc4 récupère le pion avec un beau centre.'] },
      { match: M('d4 d5 c4 Nf6'), ideas: ['Les Noirs développent mais laissent l’échange en d5.', 'cxd5 Nxd5 puis e4 : tu prends tout le centre avec gain de temps sur le cavalier.'] },
    ],
  },
  london: {
    opening: [
      'Le système de Londres : d4, Bf4, e3, Nf3, Bd3, c3. Le même schéma contre presque tout.',
      'Le fou sort avant e3 pour ne pas être enfermé ; ensuite les Blancs jouent souvent Ne5 et h3 pour garder le fou.',
    ],
    lines: [
      { match: M('d4 Nf6 Bf4 g6'), ideas: ['Contre le fianchetto, garde ton schéma : e3, Nf3, puis Be2 ou Bd3 et h3.', 'Le fou f4 reste utile : il surveille e5 et c7.'] },
      { match: M('d4 Nf6 Bf4 d5'), ideas: ['Position typique du Londres : e3, Nf3, Bd3 et c3.', 'Si les Noirs jouent c5, réponds c3 : le centre tient et ton fou f4 reste actif.'] },
      { match: M('d4 d5 Bf4'), ideas: ['Contre d5, le schéma est le même : e3, Nf3, Bd3, c3, Nbd2.', 'Si le fou noir vient en f5, échange-le en d3 ou garde la tension, mais pense toujours à h3 pour ton propre fou.'] },
      { match: M('d4 Nf6 Bf4 e6'), ideas: ['Contre e6, e3 et Nf3, puis Bd3.', 'Si Bd6 vient contester ton fou, Bg3 le garde sans abîmer tes pions.'] },
      { match: M('d4 Nf6 Bf4 d6'), ideas: ['Contre d6 et e5, garde le contrôle de e5 avec Nf3.', 'h3 donne une case de repli à ton fou f4.'] },
    ],
  },
  english: {
    opening: [
      'L’anglaise contrôle d5 depuis le côté, sans engager le pion e.',
      'Les Blancs jouent souvent Nc3, g3 et Bg2 : le fou en g2 balaie la grande diagonale.',
    ],
    lines: [
      { match: M('c4 Nf6'), ideas: ['Contre Nf6, le fianchetto g3 et Bg2 est le plus simple.', 'Le fou en g2 pèse sur b7 et d5 : roque et joue au centre ensuite (e3 ou d4).'] },
      { match: M('c4 c6'), ideas: ['Les Noirs préparent d5.', 'Après l’échange en d5, d4 transpose dans une structure de type Caro-Kann d’échange où tu développes librement.'] },
      { match: M('c4 e6'), ideas: ['Les Noirs préparent d5.', 'Après l’échange, d4 puis Nf3 : une structure saine où les Blancs ont le jeu le plus facile.'] },
      { match: M('c4 d5'), ideas: ['Les Noirs sortent la dame après la prise.', 'Nc3 gagne un temps sur la dame, puis g3 et Bg2 développent avec pression.'] },
    ],
  },
  sicilian: {
    opening: [
      'c5 conteste d4 sans laisser de cible : les Noirs jouent pour gagner, avec un jeu déséquilibré.',
      'Après l’échange en d4, les Noirs ont un pion central de plus et jouent souvent sur la colonne c.',
    ],
    lines: [
      { match: M('e4 c5 Nf3 Nc6 d4 cxd4 Nxd4 e5'), ideas: ['e5 chasse le cavalier d4 et prend de l’espace, au prix d’une case d5 affaiblie.', 'Contre Nb5, d6 et a6 renvoient le cavalier blanc loin du jeu.'] },
      { match: M('e4 c5 Nf3 Nc6 c3'), ideas: ['Les Blancs veulent d4 avec un pion c3 pour reprendre.', 'e6 puis d5 frappe au centre avant que les Blancs ne s’installent.'] },
      { match: M('e4 c5 c3'), ideas: ['Alapin : les Blancs préparent d4.', 'Après l’échange en d4, e6 et d5 : tu luttes contre le centre et tes pièces sortent naturellement.'] },
      { match: M('e4 c5 d4'), ideas: ['Gambit Smith-Morra : prends le pion, puis développe sans gourmandise.', 'e6, a6 et Nc6 : les cases d6 et la colonne d sont les points à surveiller.'] },
      { match: M('e4 c5 Nf3 Nc6 Bb5'), ideas: ['Rossolimo : le fou b5 menace de doubler tes pions.', 'g6 et Bg7 : le fianchetto donne un fou puissant sur la grande diagonale.'] },
    ],
  },
  caro: {
    opening: [
      'c6 prépare d5 avec un soutien solide : les Noirs veulent un centre sans faiblesse.',
      'Le fou de cases blanches sort avant e6 (souvent en f5 ou g4) : c’est la clé de la Caro-Kann.',
    ],
    lines: [
      { match: M('e4 c6 d4 d5 e5'), ideas: ['Variante d’avance : les Blancs gagnent de l’espace.', 'Frappe la chaîne de pions à sa base avec c5 et développe Nc6 : d4 devient la cible.'] },
      { match: M('e4 c6 d4 d5 exd5 cxd5 c4'), ideas: ['Attaque Panov : les Blancs auront un pion isolé.', 'Développe vite (Nf6, e6, Bb4) et vise les cases devant le pion isolé.'] },
      { match: M('e4 c6 d4 d5 exd5'), ideas: ['Variante d’échange : la structure est symétrique.', 'Nc6, Nf6 et le fou en f5 ou g4 : un développement simple et harmonieux.'] },
      { match: M('e4 c6 d4 d5 Nc3'), ideas: ['Prends en e4 et développe ton cavalier en f6.', 'Attention aux sauts de cavalier blanc (Ng5) : le point f7 doit rester protégé.'] },
      { match: M('e4 c6 Nf3'), ideas: ['Contre Nf3, d5 tout de suite.', 'Si e5, sors le fou en f5 avant de jouer e6 : il ne sera pas enfermé.'] },
      { match: M('e4 c6 Nc3'), ideas: ['Après d5 et Nf3, le fou noir vient en g4 clouer le cavalier.', 'Contre h3, recule en h5 ou échange en f3 selon la position.'] },
    ],
  },
  french: {
    opening: [
      'e6 prépare d5 : les Noirs acceptent un fou c8 un peu enfermé contre un centre solide.',
      'Le plan type : frapper la chaîne blanche avec c5 (et parfois f6), et mettre la dame en b6 contre d4.',
    ],
    lines: [
      { match: M('e4 e6 d4 d5 e5'), ideas: ['Variante d’avance : la chaîne blanche d4-e5 bloque.', 'c5, Nc6 et Qb6 attaquent d4 trois fois : la base de la chaîne est la cible.'] },
      { match: M('e4 e6 d4 d5 Nc3'), ideas: ['Après Nf6 et e5, le cavalier recule en d7 pour préparer c5.', 'Contre f4, tu as c5 et Nc6 : le centre blanc est grand mais il se défend mal.'] },
      { match: M('e4 e6 d4 d5 Nd2'), ideas: ['Tarrasch : le cavalier d2 ne bloque pas c3.', 'Nf6, recul en d7 après e5, puis c5 et Nc6 : même plan, même cible en d4.'] },
      { match: M('e4 e6 Nf3'), ideas: ['Contre Nf3, d5 quand même.', 'Si exd5 exd5, développe simplement : la structure symétrique libère ton fou c8.'] },
    ],
  },
  scandi: {
    opening: [
      'd5 attaque e4 tout de suite : après la reprise de la dame, les Noirs ont un jeu simple et sans théorie lourde.',
      'La dame se replie en d8 (ou a5) puis les Noirs développent Nf6, e6 et souvent le fou en g4 ou f5.',
    ],
    lines: [
      { match: M('e4 d5 exd5 Qxd5 Nc3 Qd8'), ideas: ['La dame rentre en d8 : pas de cible pour les pièces blanches.', 'Nf6, e6 ou Bg4 : un développement solide, comme dans une Caro-Kann.'] },
      { match: M('e4 d5 exd5 Qxd5'), ideas: ['Sans Nc3, la dame peut rentrer en d8 tranquillement.', 'Nf6 ensuite : les Noirs récupèrent le contrôle du centre.'] },
    ],
  },
  qgd: {
    opening: [
      'e6 tient d5 solidement : les Noirs acceptent un fou c8 passif pour un centre imprenable.',
      'Le plan : Nf6, Be7, roquer, puis libérer le jeu avec c5 ou e5.',
    ],
    lines: [
      { match: M('d4 d5 c4 e6 Nc3 Nf6 Bg5'), ideas: ['Contre Bg5, Be7 casse le clouage.', 'h6 demande au fou de choisir, puis roque : position classique et très solide.'] },
      { match: M('d4 d5 c4 e6 Nc3 Nf6 cxd5'), ideas: ['Variante d’échange : reprends en d5 avec le pion.', 'c6 et Be7 : ton fou c8 retrouve la diagonale f5 plus tard.'] },
      { match: M('d4 d5 c4 e6 Nf3 Nf6 g3'), ideas: ['Catalane : le fou g2 va peser sur d5 et b7.', 'Be7, roque, puis c6 : ne te précipite pas pour prendre en c4.'] },
      { match: M('d4 d5 c4 e6 *'), ideas: ['Nf6, Be7 et le roque d’abord.', 'Ensuite Nbd7 et c5 ou dxc4 suivi de c5 pour libérer ton jeu.'] },
    ],
  },
  kid: {
    opening: [
      'Les Noirs laissent le centre aux Blancs puis le frappent : fianchetto g6-Bg7, roque, puis d6 et e5 (ou c5).',
      'Le fou g7 est la pièce clé : garde-le, il fera mal quand le centre s’ouvrira.',
    ],
    lines: [
      { match: M('d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f4'), ideas: ['Attaque des quatre pions : le centre blanc est immense mais fragile.', 'c5 frappe tout de suite : après d5, e6 ouvre des lignes pour tes pièces.'] },
      { match: M('d4 Nf6 c4 g6 Nc3 Bg7 e4 d6 f3'), ideas: ['Sämisch : les Blancs préparent Be3 et une attaque sur l’aile roi.', 'Roque puis e5 : contre-attaque le centre avant que l’attaque ne démarre.'] },
      { match: M('d4 Nf6 c4 g6 Nc3 Bg7 e4'), ideas: ['Après d6 et le roque, e5 est le coup thématique.', 'Si d5, ton jeu est sur l’aile roi avec f5 ; les Blancs joueront à l’aile dame.'] },
      { match: M('d4 Nf6 Nf3 g6'), ideas: ['Sans c4, les Blancs jouent calmement.', 'Bg7, roque et d6 (ou d5) : ton schéma est le même contre presque tout.'] },
      { match: M('d4 Nf6 c4 g6 *'), ideas: ['Bg7, roque et d6 d’abord.', 'Ensuite e5 ou c5 selon le centre blanc.'] },
    ],
  },
};
