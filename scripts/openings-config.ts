/** The openings of the "Mes ouvertures" mode (conclave idea 21): 6 with White, 6 with Black. */
export interface OpeningDef {
  id: string;
  name: string;
  color: 'w' | 'b';
  /** Move sequences (SAN, from the start) that define the opening. */
  roots: string[];
  /** Lichess family of the "puzzles of my opening" (idea 20). */
  family: string;
  /** Moves to prefer for me at given positions (prefix → my move), to stay in the opening's spirit. */
  prefer?: Record<string, string>;
}

export const OPENINGS: OpeningDef[] = [
  { id: 'italian', name: 'Partie italienne', color: 'w', roots: ['e4 e5 Nf3 Nc6 Bc4'], family: 'Italian_Game' },
  { id: 'ruy', name: 'Partie espagnole', color: 'w', roots: ['e4 e5 Nf3 Nc6 Bb5'], family: 'Ruy_Lopez' },
  { id: 'scotch', name: 'Partie écossaise', color: 'w', roots: ['e4 e5 Nf3 Nc6 d4'], family: 'Scotch_Game' },
  { id: 'qg', name: 'Gambit dame', color: 'w', roots: ['d4 d5 c4'], family: 'Queens_Gambit_Declined' },
  { id: 'london', name: 'Système de Londres', color: 'w', roots: ['d4 d5 Bf4', 'd4 Nf6 Bf4'], family: 'Queens_Pawn_Game' },
  { id: 'english', name: 'Ouverture anglaise', color: 'w', roots: ['c4'], family: 'English_Opening' },
  { id: 'sicilian', name: 'Défense sicilienne', color: 'b', roots: ['e4 c5'], family: 'Sicilian_Defense' },
  { id: 'caro', name: 'Défense Caro-Kann', color: 'b', roots: ['e4 c6'], family: 'Caro-Kann_Defense' },
  { id: 'french', name: 'Défense française', color: 'b', roots: ['e4 e6'], family: 'French_Defense' },
  { id: 'scandi', name: 'Défense scandinave', color: 'b', roots: ['e4 d5'], family: 'Scandinavian_Defense' },
  { id: 'qgd', name: 'Gambit dame refusé', color: 'b', roots: ['d4 d5 c4 e6'], family: 'Queens_Gambit_Declined' },
  { id: 'kid', name: 'Défense est-indienne', color: 'b', roots: ['d4 Nf6 c4 g6', 'd4 Nf6 Nf3 g6'], family: 'Kings_Indian_Defense' },
];

export const ROOTS = [...new Set(OPENINGS.flatMap((o) => o.roots))];
