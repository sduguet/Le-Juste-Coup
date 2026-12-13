/**
 * Theoretical endgames to know by heart (conclave idea 22). Handwritten: position, goal, the reference
 * moves of the method ('*' = Stockfish's best move) and 2–3 sentences of ideas. Checked by endgames-build.ts.
 */
export interface EndgameSrc {
  id: string;
  name: string;
  group: 'pawns' | 'rooks' | 'mates' | 'queen';
  goal: 'win' | 'draw';
  fen: string;
  /** Side to train (default: the side to move). */
  side?: 'w' | 'b';
  /** My moves, in order (SAN, or '*' for the engine's best move). */
  mine: string[];
  /** The defender's moves to use instead of Stockfish's, by ply index (0 = first move of the line). */
  theirs?: Record<number, string>;
  ideas: string[];
}

export const ENDGAMES: EndgameSrc[] = [
  {
    id: 'square', name: 'La règle du carré', group: 'pawns', goal: 'draw',
    fen: '8/8/8/1P3k2/8/8/8/7K b - - 0 1',
    mine: ['Ke6', 'Kd7', 'Kc7', 'Kxb8'], theirs: { 1: 'b6', 3: 'b7', 5: 'b8=Q+' },
    ideas: [
      'Trace le carré du pion : de sa case jusqu’à la case de promotion, puis autant de colonnes vers ton roi.',
      'Si ton roi peut entrer dans le carré, il rattrape le pion. Sinon, le pion passe.',
    ],
  },
  {
    id: 'king-front', name: 'Roi devant son pion', group: 'pawns', goal: 'win',
    fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1',
    mine: ['Kd6', 'e6', 'e7', 'Kd7'], theirs: { 1: 'Kd8', 3: 'Ke8', 5: 'Kf7' },
    ideas: [
      'Roi sur la 6e rangée devant son pion : c’est gagné, quel que soit le trait.',
      'Le roi se place à côté, le pion avance sous sa protection, et le roi adverse finit écarté de la case de promotion.',
    ],
  },


  {
    id: 'breakthrough', name: 'La percée', group: 'pawns', goal: 'win',
    fen: '7k/ppp5/8/PPP5/8/8/8/7K w - - 0 1',
    mine: ['b6', 'a6', 'c6'], theirs: { 1: 'cxb6', 3: 'bxa6' },
    ideas: [
      'Trois pions contre trois, face à face sur la 5e : le pion du milieu se sacrifie et un pion passe.',
      'Après 1.b6, chaque prise ouvre la route à un autre pion : compte bien que le roi adverse est trop loin.',
    ],
  },
  {
    id: 'outside-passer', name: 'Le pion passé éloigné', group: 'pawns', goal: 'win',
    fen: '8/5kp1/8/8/8/5KP1/P7/8 w - - 0 1',
    mine: ['a4', 'a5', 'a6', '*', '*', '*'],
    ideas: [
      'Un pion passé loin des rois est une arme : il attire le roi adverse à l’autre bout de l’échiquier.',
      'Pendant que son roi court après le pion, le tien va manger les pions de l’autre aile.',
    ],
  },



  {
    id: 'opposition-defense', name: 'Défendre par l’opposition', group: 'pawns', goal: 'draw',
    fen: '8/4k3/8/4K3/4P3/8/8/8 w - - 0 1', side: 'b',
    mine: ['*', '*', '*', '*'],
    ideas: [
      'Face à roi + pion, reste devant le pion et prends l’opposition : les rois face à face, une case entre eux, et c’est à l’autre de jouer.',
      'Quand le roi adverse passe sur le côté, va en face de lui. Quand le pion arrive sur la 7e avec échec, recule droit derrière lui : pat ou prise du pion.',
    ],
  },
  {
    id: 'lucena', name: 'La position de Lucena', group: 'rooks', goal: 'win',
    fen: '1K1k4/1P6/8/8/8/8/r7/2R5 w - - 0 1',
    mine: ['Rd1+', 'Rd4', 'Kc7', 'Kb6', 'Kc6', 'Kb5', 'Rb4'],
    theirs: { 1: 'Ke7', 3: 'Ra1', 5: 'Rc1+', 7: 'Rb1+', 9: 'Rc1+', 11: 'Rb1+' },
    ideas: [
      'Tour + pion sur la 7e contre tour : ton roi doit sortir de devant son pion, mais les échecs le poursuivent.',
      'D’abord, un échec repousse le roi adverse d’une colonne. Puis la méthode du pont : ta tour sur la 4e rangée viendra couper les échecs.',
    ],
  },
  {
    id: 'philidor', name: 'La défense Philidor', group: 'rooks', goal: 'draw',
    fen: '4k3/R7/1r6/3KP3/8/8/8/8 b - - 0 1',
    mine: ['Rg6', 'Rg1', '*', '*', '*'], theirs: { 1: 'e6' },
    ideas: [
      'Ta tour tient la 6e rangée (la 3e pour toi) : le roi adverse ne peut pas avancer devant son pion.',
      'Dès que le pion avance sur cette rangée, la tour file sur la 1re et donne des échecs par derrière : le roi n’a plus d’abri.',
    ],
  },
  {
    id: 'tempo', name: 'Le coup de pion d’attente', group: 'pawns', goal: 'win',
    fen: '8/8/3k4/8/3K4/8/3P4/8 w - - 0 1',
    mine: ['d3', '*', '*', '*', '*'],
    ideas: [
      'Les rois sont face à face et c’est à toi de jouer : un petit pas de pion rend le trait à l’adversaire.',
      'Son roi doit céder le passage : le tien avance vers les cases clés devant le pion.',
    ],
  },


  {
    id: 'reti', name: 'L’étude de Réti', group: 'pawns', goal: 'draw',
    fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1',
    mine: ['Kg7', 'Kf6', 'Ke7', 'c7', 'Kd7', 'c8=Q+'], theirs: { 1: 'h4', 3: 'h3', 5: 'h2', 7: 'Kb7', 9: 'h1=Q' },
    ideas: [
      'Un roi peut poursuivre deux buts à la fois : en diagonale, il se rapproche du pion adverse ET de son propre pion.',
      'Le roi noir doit choisir entre arrêter ton pion ou laisser filer le sien : dans les deux cas, c’est nul.',
    ],
  },
  {
    id: 'queen-mate', name: 'Mat dame et roi', group: 'mates', goal: 'win',
    fen: '8/8/8/3k4/8/8/8/Q3K3 w - - 0 1',
    mine: ['*', '*', '*', '*', '*', '*', '*', '*', '*', '*'],
    ideas: [
      'La dame enferme le roi dans une boîte de plus en plus petite, en restant à un saut de cavalier du roi adverse.',
      'Quand il est sur le bord, attention au pat : rapproche ton roi avant de donner le mat.',
    ],
  },
  {
    id: 'rook-mate', name: 'Mat tour et roi', group: 'mates', goal: 'win',
    fen: '8/8/3k4/8/8/8/8/R3K3 w - - 0 1',
    mine: ['*', '*', '*', '*', '*', '*', '*', '*', '*', '*', '*', '*'],
    ideas: [
      'La tour coupe le roi adverse sur une rangée ; ton roi vient en face (opposition) et la tour pousse d’un cran.',
      'Si le roi adverse n’est pas en face, fais un coup d’attente avec la tour, loin de lui.',
    ],
  },
  {
    id: 'ladder', name: 'Le mat de l’escalier', group: 'mates', goal: 'win',
    fen: '8/8/8/3k4/8/8/R7/1R4K1 w - - 0 1',
    mine: ['*', '*', '*', '*', '*'],
    ideas: [
      'Deux tours poussent le roi rangée après rangée : l’une coupe, l’autre donne échec un cran plus loin.',
      'Si le roi s’approche d’une tour, éloigne-la sur l’autre bord de l’échiquier.',
    ],
  },
  {
    id: 'queen-vs-pawn', name: 'Dame contre pion', group: 'queen', goal: 'win',
    fen: '8/8/8/8/8/8/3pk3/K6Q w - - 0 1',
    mine: ['*', '*', '*', '*', '*', '*'],
    ideas: [
      'Contre un pion central ou de cavalier sur la 7e, la dame force le roi à se placer devant le pion par des échecs ou des clouages.',
      'Chaque fois que le roi bloque son pion, ton roi gagne un temps pour se rapprocher.',
    ],
  },


  {
    id: 'wrong-bishop', name: 'Le fou de la mauvaise couleur', group: 'pawns', goal: 'draw',
    fen: '8/8/1k6/8/P7/8/1K6/2B5 b - - 0 1',
    mine: ['*', '*', '*', '*'],
    ideas: [
      'Fou + pion tour contre roi : si le fou ne contrôle pas la case de promotion, le roi défenseur dans le coin fait nulle.',
      'File vers le coin : une fois dedans, personne ne peut t’en chasser.',
    ],
  },
];
