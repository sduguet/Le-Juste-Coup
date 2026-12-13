// /api/chesscom?u=<username> — public Chess.com profile + stats, fetched server-side
// (avoids browser CORS surprises and lets Vercel cache the answer for a few minutes).
// /api/chesscom?u=<username>&archives=1 — list of the monthly game archives
// /api/chesscom?u=<username>&month=YYYY/MM — games of one month (PGN included)
const UA = 'LeJusteCoup/1.0 (chess puzzle trainer)';
const NAME = /^[A-Za-z0-9_-]{2,30}$/;
const MONTH = /^\d{4}\/\d{2}$/;

const json = (data, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Error(`chess.com ${r.status}`);
  return r.json();
}

export async function GET(req) {
  const q = new URL(req.url).searchParams;
  const u = q.get('u')?.trim() ?? '';
  if (!NAME.test(u)) return json({ error: 'invalid' }, 400);
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}`;
  const month = q.get('month');
  if (q.has('archives') || month != null) {
    if (month != null && !MONTH.test(month)) return json({ error: 'invalid' }, 400);
    try {
      const data = await get(month ? `${base}/games/${month}` : `${base}/games/archives`);
      if (!data) return json({ error: 'not_found' }, 404, 'public, s-maxage=300');
      const now = new Date();
      const current = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
      // a past month never changes; the archive list and the current month move with every game
      const cache = month && month < current ? 'public, s-maxage=86400, stale-while-revalidate=604800' : 'public, s-maxage=120, stale-while-revalidate=600';
      return json(data, 200, cache);
    } catch {
      return json({ error: 'upstream' }, 502);
    }
  }
  try {
    const [profile, stats] = await Promise.all([get(base), get(`${base}/stats`)]);
    if (!profile) return json({ error: 'not_found' }, 404, 'public, s-maxage=300');
    return json({ profile, stats: stats ?? {} }, 200, 'public, s-maxage=600, stale-while-revalidate=3600');
  } catch {
    return json({ error: 'upstream' }, 502);
  }
}
