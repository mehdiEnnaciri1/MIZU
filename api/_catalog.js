// Relais lecture seule vers l'API catalogue Odoo (le préfixe _ évite que Vercel en fasse une route).
// La clé n'est lue que dans process.env.CATALOG_API_KEY : jamais renvoyée au navigateur, jamais loguée.
const BASE = () => (process.env.ODOO_API_URL || 'https://mizumaroc.ngrok.app').replace(/\/+$/, '');
const TTL = 60 * 1000; // cache mémoire 60 s (en plus du cache CDN Vercel)
const mem = new Map();

const INT = /^\d{1,9}$/;
const RULES = {
  limit: (v) => INT.test(v) && +v >= 1 && +v <= 200,
  offset: (v) => INT.test(v),
  sort: (v) => /^-?(name|reference|category|updated_at|id)$/.test(v),
  category_id: (v) => INT.test(v),
  brand_id: (v) => INT.test(v),
  finish_id: (v) => INT.test(v),
  q: (v) => v.length >= 1 && v.length <= 100,
  lang: (v) => /^[a-z]{2}_[A-Z]{2}$/.test(v)
};
const MSG = {
  400: 'Paramètre invalide.',
  401: 'Accès au catalogue refusé.',
  403: 'Accès au catalogue refusé.',
  503: 'Catalogue non configuré.'
};

const fail = (res, status, code) => res.status(status).json({ error: { code, message: MSG[status] || 'Catalogue momentanément indisponible.' } });

// resource : products | categories | brands | finishes ; allowed : paramètres relayés.
const relay = (resource, allowed) => async (req, res) => {
  if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); return res.status(405).json({ error: { code: 'method', message: 'Méthode non autorisée.' } }); }
  const key = process.env.CATALOG_API_KEY;
  if (!key) return fail(res, 503, 'not_configured');

  const qs = new URLSearchParams();
  const src = req.query || {};
  for (const k of allowed) {
    const v = Array.isArray(src[k]) ? src[k][0] : src[k];
    if (v === undefined || v === '') continue;
    if (!RULES[k](String(v))) return fail(res, 400, 'invalid_param');
    qs.set(k, String(v));
  }
  const url = BASE() + '/api/catalog/v1/' + resource + (qs.toString() ? '?' + qs : '');

  const hit = mem.get(url);
  if (hit && Date.now() - hit.t < TTL) {
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).json(hit.body);
  }
  try {
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + key, Accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
    if (r.status === 400 || r.status === 401 || r.status === 403) { console.error('catalog', resource, r.status); return fail(res, r.status, 'upstream_' + r.status); }
    if (!r.ok) throw new Error('upstream ' + r.status);
    const body = await r.json();
    if (mem.size > 200) mem.clear();
    mem.set(url, { t: Date.now(), body });
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).json(body);
  } catch (e) {
    console.error('catalog', resource, e.message); // jamais d'en-têtes ni de clé dans les logs
    return fail(res, 502, 'unavailable');
  }
};

module.exports = { relay };
