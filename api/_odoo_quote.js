// Demandes de devis vers l'API Odoo (le préfixe _ évite que Vercel en fasse une route).
// La clé n'est lue que dans process.env.CATALOG_API_KEY : jamais renvoyée au navigateur, jamais journalisée.
// Interrupteur : sans ODOO_QUOTES_ENABLED=true, AUCUN appel n'est fait vers Odoo (ni options, ni articles, ni devis).
const BASE = () => (process.env.ODOO_API_URL || 'https://mizumaroc.ngrok.app').replace(/\/+$/, '') + '/api/v1/';
const enabled = () => process.env.ODOO_QUOTES_ENABLED === 'true' && !!process.env.CATALOG_API_KEY;

const TTL = 60 * 1000;
const cache = new Map(); // url -> { t, v }
const cget = (k) => { const h = cache.get(k); return h && Date.now() - h.t < TTL ? h.v : undefined; };
const cset = (k, v) => { if (cache.size > 300) cache.clear(); cache.set(k, { t: Date.now(), v }); };

const hdr = () => ({ Authorization: 'Bearer ' + process.env.CATALOG_API_KEY, Accept: 'application/json' });

// ---- Options du formulaire (activités modifiables côté Odoo) ----
async function options(lang) {
  if (!enabled()) return { activities: [] };
  const l = /^[a-z]{2}_[A-Z]{2}$/.test(lang || '') ? lang : 'fr_FR';
  const k = 'opt:' + l;
  const c = cget(k);
  if (c) return c;
  try {
    const r = await fetch(BASE() + 'quote-request-options?lang=' + l, { headers: hdr(), signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error('http ' + r.status);
    const j = await r.json();
    const v = { activities: (Array.isArray(j.activities) ? j.activities : []).filter((a) => a && Number.isInteger(a.id) && typeof a.name === 'string').map((a) => ({ id: a.id, name: a.name })) };
    cset(k, v);
    return v;
  } catch (e) {
    console.error('odoo options', e.message);
    return { activities: [] };
  }
}

// ---- Id Odoo d'un article, par référence exacte ----
// Équivalences : référence Odoo -> référence du catalogue local (le site affiche la référence locale).
const EQUIV = { BIDS15: 'B552E', DSS19: '701-0042', PDM37: '700-6902', PPP44: '701-0012', PS11: '701-0062' };
const REV = Object.keys(EQUIV).reduce((o, k) => { o[EQUIV[k].toLowerCase()] = k; return o; }, {});

async function findId(ref) {
  const cands = [ref]; if (REV[ref.toLowerCase()]) cands.push(REV[ref.toLowerCase()]);
  for (const c of cands) {
    const k = 'id:' + c.toLowerCase();
    let v = cget(k);
    if (v === undefined) {
      try {
        const r = await fetch(BASE() + 'products?limit=5&q=' + encodeURIComponent(c), { headers: hdr(), signal: AbortSignal.timeout(3000) });
        if (!r.ok) throw new Error('http ' + r.status);
        const j = await r.json();
        const hit = (j.items || []).find((o) => o && typeof o.reference === 'string' && o.reference.toLowerCase() === c.toLowerCase() && Number.isInteger(o.id));
        v = hit ? hit.id : null;
        cset(k, v);
      } catch (e) { return undefined; } // erreur réseau : non résolu, l'article ira dans la description
    }
    if (v) return v;
  }
  return null;
}

// items : [{ref, qty, odoo}] ; ne résout que les articles marqués odoo (100 max, 3 requêtes en parallèle).
async function resolveIds(items) {
  const out = new Array(items.length).fill(null);
  const todo = [];
  items.slice(0, 100).forEach((it, i) => { if (it.odoo && it.ref) todo.push(i); });
  let n = 0;
  const worker = async () => { while (n < todo.length) { const i = todo[n++]; const id = await findId(items[i].ref); out[i] = id || null; } };
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

// ---- Construction du corps Odoo ----
const DEADLINES = ['lt_3m', '3_6m', 'gt_6m'];

function buildPayload(q, ids, withLines) {
  const lines = [], extra = [];
  q.items.forEach((it, i) => {
    if (withLines && ids[i]) lines.push({ product_id: ids[i], quantity: it.qty });
    else extra.push('- ' + [it.ref, it.name, it.brand, it.finish].filter(Boolean).join(' · ') + ' × ' + it.qty);
  });
  let desc = q.notes || '';
  if (extra.length) desc = (desc ? desc + '\n\n' : '') + 'Articles sélectionnés (hors catalogue Odoo) :\n' + extra.join('\n');
  const pro = q.profile === 'pro';
  const p = { customer_type: pro ? 'professional' : 'individual', name: q.name, email: q.email, showroom: !!q.wants_visit, lines };
  if (q.phone) p.phone = q.phone;
  if (pro && q.company) p.company = q.company;
  if (pro && q.activity_id) p.activity_id = q.activity_id;
  if (q.city) p.project_city = q.city;
  if (DEADLINES.includes(q.delay)) p.works_deadline = q.delay;
  if (desc) p.description = desc.slice(0, 5000);
  return p;
}

// Retour : { kind: 'ok', id } | { kind: 'invalid', fields } | { kind: 'retry', status }
async function post(payload) {
  try {
    const r = await fetch(BASE() + 'quote-requests', { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, hdr()), body: JSON.stringify(payload), signal: AbortSignal.timeout(8000) });
    if (r.status === 201) { const j = await r.json().catch(() => ({})); return { kind: 'ok', id: Number.isInteger(j.id) ? j.id : null }; }
    if (r.status === 400) {
      const j = await r.json().catch(() => ({}));
      const f = j && j.error && j.error.fields;
      return { kind: 'invalid', fields: f && typeof f === 'object' ? f : {} };
    }
    return { kind: 'retry', status: r.status }; // 401/403 (clé, configuration), 5xx : demande gardée, à renvoyer
  } catch (e) {
    return { kind: 'retry', status: 0 };
  }
}

// Champ Odoo -> champ du formulaire du site.
const FIELD = { name: 'name', email: 'email', phone: 'phone', company: 'company', activity_id: 'activity', project_city: 'city', works_deadline: 'delay', description: 'notes', customer_type: 'profile', showroom: 'showroom' };
const formField = (k) => (/^lines\[/.test(k) ? 'lines' : (FIELD[k] || '_'));

module.exports = { enabled, options, resolveIds, buildPayload, post, formField };
