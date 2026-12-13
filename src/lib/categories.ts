/** Training categories shown in the Themes screen. `tags` are Lichess theme tags (any match). */
export interface Category {
  id: string;
  name: string;
  family: 'mates' | 'tactics' | 'endgames';
  tags: string[];
  icon: string; // piece glyph used on the card
  desc: string;
  /** Mixed motifs: the puzzle's motif stays hidden until it's over (like in a game). */
  hidden?: boolean;
}

export const FAMILIES: { id: Category['family']; name: string }[] = [
  { id: 'mates', name: 'Mats' },
  { id: 'tactics', name: 'Tactiques' },
  { id: 'endgames', name: 'Pions et finales' },
];

export const CATEGORIES: Category[] = [
  { id: 'mateIn1', name: 'Mat en 1', family: 'mates', tags: ['mateIn1'], icon: 'wQ', desc: 'Trouve le coup qui mate.' },
  { id: 'mateIn2', name: 'Mat en 2', family: 'mates', tags: ['mateIn2'], icon: 'wQ', desc: 'Deux coups pour mater.' },
  { id: 'mateIn3', name: 'Mat en 3', family: 'mates', tags: ['mateIn3'], icon: 'wQ', desc: 'Trois coups précis.' },
  { id: 'mateIn4', name: 'Mat en 4 et +', family: 'mates', tags: ['mateIn4', 'mateIn5'], icon: 'wQ', desc: 'Les longues combinaisons.' },
  { id: 'backRankMate', name: 'Mat du couloir', family: 'mates', tags: ['backRankMate'], icon: 'wR', desc: 'Le roi prisonnier de sa dernière rangée.' },
  { id: 'smotheredMate', name: 'Mat étouffé', family: 'mates', tags: ['smotheredMate'], icon: 'wN', desc: 'Le cavalier mate un roi entouré des siens.' },
  { id: 'famousMates', name: 'Mats célèbres', family: 'mates', tags: ['anastasiaMate', 'arabianMate', 'bodenMate', 'hookMate', 'epauletteMate', 'doubleBishopMate', 'dovetailMate', 'killBoxMate', 'vukovicMate', 'balestraMate', 'blindSwineMate', 'triangleMate', 'cornerMate', 'morphysMate', 'operaMate', 'pillsburysMate', 'swallowstailMate', 'lolliMate', 'grecoMate', 'retiMate'], icon: 'wB', desc: 'Anastasia, Boden, arabe, épaulettes…' },

  { id: 'fork', name: 'Fourchette', family: 'tactics', tags: ['fork'], icon: 'wN', desc: 'Une pièce attaque deux cibles.' },
  { id: 'pin', name: 'Clouage', family: 'tactics', tags: ['pin'], icon: 'wB', desc: 'Immobilise une pièce devant une plus grosse.' },
  { id: 'skewer', name: 'Enfilade', family: 'tactics', tags: ['skewer'], icon: 'wR', desc: 'La grosse pièce bouge, la suivante tombe.' },
  { id: 'discoveredAttack', name: 'Attaque à la découverte', family: 'tactics', tags: ['discoveredAttack'], icon: 'wB', desc: 'Une pièce bouge et en démasque une autre.' },
  { id: 'discoveredCheck', name: 'Échec à la découverte', family: 'tactics', tags: ['discoveredCheck'], icon: 'wR', desc: "Démasquer un échec au roi." },
  { id: 'doubleCheck', name: 'Échec double', family: 'tactics', tags: ['doubleCheck'], icon: 'wQ', desc: 'Deux pièces donnent échec à la fois.' },
  { id: 'hangingPiece', name: 'Pièce en prise', family: 'tactics', tags: ['hangingPiece'], icon: 'wP', desc: 'Une pièce non défendue à saisir.' },
  { id: 'trappedPiece', name: 'Pièce enfermée', family: 'tactics', tags: ['trappedPiece'], icon: 'wB', desc: "Une pièce n'a plus de case de fuite." },
  { id: 'capturingDefender', name: 'Élimination du défenseur', family: 'tactics', tags: ['capturingDefender'], icon: 'wN', desc: 'Prendre la pièce qui protège.' },
  { id: 'deflection', name: 'Déviation', family: 'tactics', tags: ['deflection'], icon: 'wR', desc: 'Détourner un défenseur de son poste.' },
  { id: 'attraction', name: 'Attraction', family: 'tactics', tags: ['attraction'], icon: 'wK', desc: 'Attirer une pièce sur une case fatale.' },
  { id: 'sacrifice', name: 'Sacrifice', family: 'tactics', tags: ['sacrifice'], icon: 'wQ', desc: 'Donner du matériel pour mieux frapper.' },
  { id: 'xRayAttack', name: 'Rayons X', family: 'tactics', tags: ['xRayAttack'], icon: 'wR', desc: 'Attaquer à travers une pièce.' },
  { id: 'intermezzo', name: 'Coup intermédiaire', family: 'tactics', tags: ['intermezzo'], icon: 'wN', desc: 'Le coup inattendu avant de reprendre.' },
  { id: 'interference', name: 'Interception', family: 'tactics', tags: ['interference'], icon: 'wB', desc: 'Couper la ligne entre deux pièces.' },
  { id: 'clearance', name: 'Dégagement', family: 'tactics', tags: ['clearance'], icon: 'wR', desc: 'Libérer une case ou une ligne.' },
  { id: 'quietMove', name: 'Coup tranquille', family: 'tactics', tags: ['quietMove'], icon: 'wK', desc: 'Ni échec ni prise, mais décisif.' },
  { id: 'zugzwang', name: 'Zugzwang', family: 'tactics', tags: ['zugzwang'], icon: 'wK', desc: "L'adversaire doit jouer… et perdre." },
  { id: 'defense', name: 'Défense', family: 'tactics', tags: ['defensiveMove', 'quietMove', 'intermezzo'], icon: 'wK', desc: 'Que menace-t-il ? Parer avant d’attaquer.', hidden: true },
  { id: 'calc', name: 'Calcul (4 coups et +)', family: 'tactics', tags: ['veryLong'], icon: 'wQ', desc: 'Visualise toute la ligne avant de jouer.', hidden: true },
  { id: 'defensiveMove', name: 'Coup défensif', family: 'tactics', tags: ['defensiveMove'], icon: 'wK', desc: 'Parer la menace avec précision.' },

  { id: 'promotion', name: 'Promotion', family: 'endgames', tags: ['promotion'], icon: 'wP', desc: 'Mener un pion à dame.' },
  { id: 'underPromotion', name: 'Sous-promotion', family: 'endgames', tags: ['underPromotion'], icon: 'wN', desc: 'Parfois, un cavalier vaut mieux.' },
  { id: 'advancedPawn', name: 'Pion avancé', family: 'endgames', tags: ['advancedPawn'], icon: 'wP', desc: 'Un pion tout proche de la promotion.' },
  { id: 'pawnEndgame', name: 'Finales de pions', family: 'endgames', tags: ['pawnEndgame'], icon: 'wP', desc: 'Opposition, course de pions.' },
  { id: 'rookEndgame', name: 'Finales de tours', family: 'endgames', tags: ['rookEndgame'], icon: 'wR', desc: 'Les finales les plus fréquentes.' },
  { id: 'bishopEndgame', name: 'Finales de fous', family: 'endgames', tags: ['bishopEndgame'], icon: 'wB', desc: 'Couleurs de cases et pions.' },
  { id: 'knightEndgame', name: 'Finales de cavaliers', family: 'endgames', tags: ['knightEndgame'], icon: 'wN', desc: 'Les sauts qui décident.' },
  { id: 'queenEndgame', name: 'Finales de dames', family: 'endgames', tags: ['queenEndgame', 'queenRookEndgame'], icon: 'wQ', desc: 'Précision et échecs perpétuels.' },
];

/** French labels for Lichess tags (used for "missed themes" and puzzle info). */
export const TAG_LABELS: Record<string, string> = {
  mateIn1: 'Mat en 1', mateIn2: 'Mat en 2', mateIn3: 'Mat en 3', mateIn4: 'Mat en 4', mateIn5: 'Mat en 5+', mate: 'Mat',
  backRankMate: 'Mat du couloir', smotheredMate: 'Mat étouffé', anastasiaMate: "Mat d'Anastasia", arabianMate: 'Mat arabe',
  bodenMate: 'Mat de Boden', hookMate: 'Mat du crochet', epauletteMate: 'Mat des épaulettes', doubleBishopMate: 'Mat des deux fous',
  dovetailMate: 'Mat en queue d’aronde', fork: 'Fourchette', pin: 'Clouage', skewer: 'Enfilade', discoveredAttack: 'Attaque à la découverte',
  discoveredCheck: 'Échec à la découverte', doubleCheck: 'Échec double', hangingPiece: 'Pièce en prise', trappedPiece: 'Pièce enfermée',
  capturingDefender: 'Élimination du défenseur', deflection: 'Déviation', attraction: 'Attraction', sacrifice: 'Sacrifice',
  xRayAttack: 'Rayons X', intermezzo: 'Coup intermédiaire', interference: 'Interception', clearance: 'Dégagement',
  quietMove: 'Coup tranquille', zugzwang: 'Zugzwang', defensiveMove: 'Coup défensif', promotion: 'Promotion',
  underPromotion: 'Sous-promotion', advancedPawn: 'Pion avancé', pawnEndgame: 'Finale de pions', rookEndgame: 'Finale de tours',
  bishopEndgame: 'Finale de fous', knightEndgame: 'Finale de cavaliers', queenEndgame: 'Finale de dames', queenRookEndgame: 'Finale dame et tour',
  exposedKing: 'Roi exposé', kingsideAttack: 'Attaque à l’aile roi', queensideAttack: 'Attaque à l’aile dame', crushing: 'Écrasant',
  advantage: 'Avantage', equality: 'Égalité', endgame: 'Finale', middlegame: 'Milieu de partie', opening: 'Ouverture',
  short: 'Court', long: 'Long', veryLong: 'Très long', oneMove: 'Un coup', master: 'Partie de maître', masterVsMaster: 'Maître contre maître',
  superGM: 'Super GM', enPassant: 'Prise en passant', castling: 'Roque', attackingF2F7: 'Attaque sur f2/f7', collinearMove: 'Coup colinéaire',
};

/** Tags that describe a tactical motif (used to pick a puzzle's "main theme" and avoid repeats). */
export const MOTIF_PRIORITY = [
  'mateIn1', 'mateIn2', 'mateIn3', 'mateIn4', 'mateIn5', 'backRankMate', 'smotheredMate',
  'fork', 'pin', 'skewer', 'discoveredAttack', 'discoveredCheck', 'doubleCheck', 'hangingPiece', 'trappedPiece',
  'capturingDefender', 'deflection', 'attraction', 'xRayAttack', 'intermezzo', 'interference', 'clearance',
  'quietMove', 'zugzwang', 'defensiveMove', 'promotion', 'underPromotion', 'advancedPawn', 'sacrifice',
  'exposedKing', 'kingsideAttack', 'queensideAttack', 'pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame',
];

export function mainTheme(themes: string[]): string {
  for (const t of MOTIF_PRIORITY) if (themes.includes(t)) return t;
  return themes[0] ?? 'other';
}

export const getCategory = (id: string) => CATEGORIES.find((c) => c.id === id);

/** Category whose tags contain this motif (for twins, mix and the end-of-streak button). */
export function categoryOfMotif(motif: string): string | undefined {
  return CATEGORIES.find((c) => !c.hidden && c.tags.includes(motif))?.id;
}
