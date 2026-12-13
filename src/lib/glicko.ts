/** Glicko-2 single-game update (Glickman 2013). Ratings on the Glicko scale. */
const TAU = 0.5;
const SCALE = 173.7178;

export interface Glicko { rating: number; rd: number; vol: number }

export const DEFAULT_GLICKO: Glicko = { rating: 1200, rd: 200, vol: 0.06 };
/** Max rating change per puzzle once the rating is established (RD under 100), so one result never feels brutal. */
const MAX_STEP = 50;
const STEP_CAP_RD = 100;
/** RD growth per day without rated play (Glicko's c): from 50 back to 350 in about a year. */
export const RD_PER_DAY = Math.sqrt((350 * 350 - 50 * 50) / 365);

/** Uncertainty grows back with the days spent away from rated puzzles. */
export function inflateRd(p: Glicko, daysAway: number): Glicko {
  if (!(daysAway > 0)) return p;
  return { ...p, rd: Math.min(350, Math.sqrt(p.rd * p.rd + RD_PER_DAY * RD_PER_DAY * daysAway)) };
}

export function glickoUpdate(p: Glicko, oppRating: number, oppRd: number, score: 0 | 0.5 | 1): Glicko {
  const mu = (p.rating - 1500) / SCALE;
  const phi = p.rd / SCALE;
  const muJ = (oppRating - 1500) / SCALE;
  const phiJ = oppRd / SCALE;
  const g = 1 / Math.sqrt(1 + (3 * phiJ * phiJ) / (Math.PI * Math.PI));
  const E = 1 / (1 + Math.exp(-g * (mu - muJ)));
  const v = 1 / (g * g * E * (1 - E));
  const delta = v * g * (score - E);

  // volatility (Illinois algorithm)
  const a = Math.log(p.vol * p.vol);
  const f = (x: number) => {
    const ex = Math.exp(x);
    return (ex * (delta * delta - phi * phi - v - ex)) / (2 * (phi * phi + v + ex) ** 2) - (x - a) / (TAU * TAU);
  };
  let A = a;
  let B: number;
  if (delta * delta > phi * phi + v) B = Math.log(delta * delta - phi * phi - v);
  else {
    let k = 1;
    while (f(a - k * TAU) < 0) k++;
    B = a - k * TAU;
  }
  let fA = f(A), fB = f(B);
  for (let i = 0; i < 60 && Math.abs(B - A) > 1e-6; i++) {
    const C = A + ((A - B) * fA) / (fB - fA);
    const fC = f(C);
    if (fC * fB <= 0) { A = B; fA = fB; } else fA /= 2;
    B = C; fB = fC;
  }
  const vol = Math.exp(A / 2);
  const phiStar = Math.sqrt(phi * phi + vol * vol);
  const phiNew = 1 / Math.sqrt(1 / (phiStar * phiStar) + 1 / v);
  const muNew = mu + phiNew * phiNew * g * (score - E);
  const raw = muNew * SCALE + 1500;
  const stepped = p.rd < STEP_CAP_RD ? p.rating + Math.max(-MAX_STEP, Math.min(MAX_STEP, raw - p.rating)) : raw;
  return {
    rating: Math.round(Math.max(400, Math.min(3200, stepped)) * 10) / 10,
    rd: Math.max(50, Math.min(350, phiNew * SCALE)),
    vol,
  };
}
