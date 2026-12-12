// /api/chesscom?u=<username> — public Chess.com profile + stats, fetched server-side
// (avoids browser CORS surprises and lets Vercel cache the answer for a few minutes).
const UA = 'LeJusteCoup/1.0 (chess puzzle trainer)';
const NAME = /^[A-Za-z0-9_-]{2,30}$/;

const json = (data, status = 200, cache = 'no-store') =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': cache } });

async function get(url) {
  const r = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' } });
  if (r.status === 404 || r.status === 410) return null;
  if (!r.ok) throw new Error(`chess.com ${r.status}`);
  return r.json();
}

export async function GET(req) {
  const u = new URL(req.url).searchParams.get('u')?.trim() ?? '';
  if (!NAME.test(u)) return json({ error: 'invalid' }, 400);
  const base = `https://api.chess.com/pub/player/${encodeURIComponent(u.toLowerCase())}`;
  try {
    const [profile, stats] = await Promise.all([get(base), get(`${base}/stats`)]);
    if (!profile) return json({ error: 'not_found' }, 404, 'public, s-maxage=300');
    return json({ profile, stats: stats ?? {} }, 200, 'public, s-maxage=600, stale-while-revalidate=3600');
  } catch {
    return json({ error: 'upstream' }, 502);
  }
}
