// /api/quotes
//   GET  ?lang=fr_FR : activités du formulaire (lues côté serveur dans Odoo, cache 60 s ; [] si Odoo indisponible ou interrupteur éteint)
//   POST             : demande de devis. Ordre : anti-spam -> validation -> sauvegarde Supabase -> envoi Odoo (si ODOO_QUOTES_ENABLED=true).
//   POST {appointment:true} : demande de rendez-vous showroom (formulaire « Showroom & rendez-vous »), MÊME chemin et mêmes protections :
//     sans lignes de produits, showroom=true, description « [Rendez-vous showroom] … ». Sauvegardée dans `quotes` (statuts odoo_status, limites)
//     ET dans la table `appointments` (c'est elle que l'Admin lit pour la liste des rendez-vous : rien à changer côté Admin).
// Réponses POST : 200 {ok:true, odoo:'sent'|'queued'} | 400 {ok:false, error:'invalid', fields:{champ:message}} | 429 {ok:false, error:'rate'} | 500 {ok:false}
// Journaux : statuts et identifiants uniquement, jamais la clé ni de données personnelles.
const crypto = require('crypto');
const { clean, okEmail, sb } = require('./_lib');
const odoo = require('./_odoo_quote');

const MIN_FILL_MS = 4000;
const LIMITS = { ipHour: 5, ipDay: 20, mailHour: 3, mailDay: 6 };
const DELAYS = ['lt_3m', '3_6m', 'gt_6m'];
const KNOWN_MSG = ['Champ obligatoire.', 'Adresse e-mail invalide.'];

const parse = (req) => (typeof req.body === 'string' ? (() => { try { return JSON.parse(req.body); } catch (e) { return {}; } })() : (req.body || {}));

// Validation : renvoie { q } ou { fields }.
function validate(b) {
  const fields = {};
  const name = clean(b.name, 128);
  if (!name || name.length < 2) fields.name = 'Champ obligatoire.';
  if (!okEmail(b.email)) fields.email = 'Adresse e-mail invalide.';
  const pro = b.profile === 'pro';
  const items = (Array.isArray(b.items) ? b.items : []).slice(0, 100).map((i) => ({
    ref: clean(i && i.ref, 120) || '', name: clean(i && i.name, 200) || '', brand: clean(i && i.brand, 60) || '', finish: clean(i && i.finish, 80) || '',
    qty: Math.max(1, Math.min(999, parseInt(i && i.qty, 10) || 1)), odoo: !!(i && i.odoo)
  }));
  if (Object.keys(fields).length) return { fields };
  const aid = parseInt(b.activity_id, 10);
  return {
    q: {
      name, email: b.email.trim().toLowerCase(), phone: clean(b.phone, 64) || '', company: pro ? (clean(b.company, 128) || '') : '', city: clean(b.city, 128) || '',
      profile: pro ? 'pro' : 'particulier', job: pro ? (clean(b.job, 60) || '') : '', activity_id: pro && aid > 0 ? aid : null,
      delay: DELAYS.includes(b.delay) ? b.delay : '', wants_visit: !!b.wants_visit, notes: clean(b.notes, 3000) || '', items
    }
  };
}

// Rendez-vous showroom : validation, puis { q } (même forme qu'un devis, sans articles) + { appt } (ligne de la table appointments).
const APPT_TAG = '[Rendez-vous showroom]';
function validateAppt(b) {
  const fields = {};
  const name = clean(b.name, 128);
  if (!name || name.length < 2) fields.name = 'Champ obligatoire.';
  if (!okEmail(b.email)) fields.email = 'Adresse e-mail invalide.';
  const phone = clean(b.phone, 64) || '';
  if (phone.length < 6) fields.phone = 'Champ obligatoire.';
  const slot = clean(b.slot_label, 120);
  if (!slot) fields.slot = 'Champ obligatoire.';
  if (Object.keys(fields).length) return { fields };
  const company = clean(b.company, 128) || '', city = clean(b.city, 128) || '', project = clean(b.project, 3000) || '', kind = clean(b.kind, 60) || '';
  const brands = (Array.isArray(b.brands) ? b.brands : []).slice(0, 5).map((x) => clean(x, 40)).filter(Boolean);
  const day = /^\d{4}-\d{2}-\d{2}$/.test(b.slot_date || '') ? b.slot_date : '', hour = /^\d{2}:\d{2}$/.test(b.slot_time || '') ? b.slot_time : '';
  const when = day ? day + (hour ? ' à ' + hour : '') : slot;
  const notes = [APPT_TAG, 'Date et heure souhaitées : ' + when, kind && 'Type de rendez-vous : ' + kind, city && 'Ville : ' + city, brands.length && 'Maisons : ' + brands.join(', '), project && 'Message : ' + project].filter(Boolean).join('\n');
  return {
    q: { name, email: b.email.trim().toLowerCase(), phone, company, city, profile: company ? 'pro' : 'particulier', job: '', activity_id: null, delay: '', wants_visit: true, notes, items: [] },
    appt: { kind: kind || null, slot_label: slot, brands, name, email: b.email.trim().toLowerCase(), phone, city: city || null, project: project || null }
  };
}

const clientIp = (req) => String((req.headers && (req.headers['x-forwarded-for'] || req.headers['x-real-ip'])) || (req.socket && req.socket.remoteAddress) || '').split(',')[0].trim();
const ipHash = (req) => { const salt = process.env.QUOTE_IP_SALT; const ip = clientIp(req); return salt && ip ? crypto.createHash('sha256').update(salt + '|' + ip).digest('hex') : null; };

async function count(filter, sinceMs) {
  const since = new Date(Date.now() - sinceMs).toISOString();
  const r = await sb('GET', 'quotes?select=id&odoo_status=neq.rejected&created_at=gte.' + encodeURIComponent(since) + '&' + filter, undefined, { Prefer: 'count=exact', Range: '0-0' });
  if (!r.ok) throw new Error('count ' + r.status);
  const m = /\/(\d+)$/.exec(r.headers.get('content-range') || '');
  return m ? +m[1] : 0;
}

// true si une limite est dépassée. Une erreur de comptage laisse passer (la sauvegarde échouerait de toute façon si Supabase est en panne).
async function limited(hash, email) {
  const H = 3600 * 1000, D = 24 * H;
  try {
    const mail = 'email=eq.' + encodeURIComponent(email);
    const [mh, md] = await Promise.all([count(mail, H), count(mail, D)]);
    if (mh >= LIMITS.mailHour || md >= LIMITS.mailDay) return true;
    if (hash) {
      const ip = 'ip_hash=eq.' + hash;
      const [ih, id] = await Promise.all([count(ip, H), count(ip, D)]);
      if (ih >= LIMITS.ipHour || id >= LIMITS.ipDay) return true;
    }
  } catch (e) { console.error('quotes limit', e.message); }
  return false;
}

// Point d'accroche Turnstile : inactif tant que TURNSTILE_SECRET n'est pas défini (le formulaire n'envoie pas encore de jeton).
async function captchaOk(token, req) {
  const secret = process.env.TURNSTILE_SECRET;
  if (!secret) return true;
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: new URLSearchParams({ secret, response: String(token || ''), remoteip: clientIp(req) }), signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    return !!j.success;
  } catch (e) { return false; }
}

async function patch(id, body) {
  try { const r = await sb('PATCH', 'quotes?id=eq.' + encodeURIComponent(id), body, { Prefer: 'return=minimal' }); if (!r.ok) console.error('quotes patch', r.status); }
  catch (e) { console.error('quotes patch', e.message); }
}

async function handlePost(req, res) {
  const b = parse(req);
  if (b.website) return res.status(200).json({ ok: true }); // champ piège : faux succès
  if (!(typeof b.elapsed_ms === 'number' && b.elapsed_ms >= MIN_FILL_MS)) return res.status(200).json({ ok: true }); // rempli trop vite : faux succès
  const isAppt = b.appointment === true;
  const v = isAppt ? validateAppt(b) : validate(b);
  if (v.fields) return res.status(400).json({ ok: false, error: 'invalid', fields: v.fields });
  const q = v.q;
  if (!(await captchaOk(b.cf_token, req))) return res.status(400).json({ ok: false, error: 'captcha' });
  const hash = ipHash(req);
  if (await limited(hash, q.email)) return res.status(429).json({ ok: false, error: 'rate' });

  const on = odoo.enabled();
  let id = null;
  try {
    const row = { name: q.name, email: q.email, phone: q.phone, company: q.company, city: q.city, profile: q.profile, job: q.job, delay: q.delay, wants_visit: q.wants_visit, notes: q.notes,
      items: q.items.map((i) => ({ ref: i.ref, name: i.name, brand: i.brand, finish: i.finish, qty: i.qty, odoo: i.odoo })), odoo_status: on ? 'pending' : 'to_resend', ip_hash: hash };
    const r = await sb('POST', 'quotes', row, { Prefer: 'return=representation' });
    if (!r.ok) throw new Error('Supabase ' + r.status);
    const j = await r.json();
    id = j && j[0] && j[0].id;
  } catch (e) { console.error('quotes save', e.message); return res.status(500).json({ ok: false }); }

  // Rendez-vous : copie dans la table actuelle des rendez-vous (lue par l'Admin). Échec journalisé seulement : la ligne `quotes` est déjà sauvegardée.
  if (isAppt) {
    try { const r = await sb('POST', 'appointments', v.appt, { Prefer: 'return=minimal' }); if (!r.ok) console.error('appointments save', r.status); }
    catch (e) { console.error('appointments save', e.message); }
  }

  if (!on) return res.status(200).json({ ok: true, odoo: 'queued' });

  const ids = isAppt ? [] : await odoo.resolveIds(q.items);
  let out = await odoo.post(odoo.buildPayload(q, ids, true));
  // Seules les lignes d'articles sont refusées : on renvoie la demande avec les articles dans la description.
  // (Rendez-vous : pas d'articles, donc pas de second essai — un refus des lignes vides est signalé tel quel, statut rejected.)
  if (!isAppt && out.kind === 'invalid' && Object.keys(out.fields).length && Object.keys(out.fields).every((k) => odoo.formField(k) === 'lines')) out = await odoo.post(odoo.buildPayload(q, ids, false));

  if (out.kind === 'ok') {
    if (id) await patch(id, { odoo_status: 'sent', odoo_id: out.id });
    console.log('quotes odoo ok', id, out.id);
    return res.status(200).json({ ok: true, odoo: 'sent' });
  }
  if (out.kind === 'invalid') {
    const fields = {};
    Object.keys(out.fields).forEach((k) => { let f = odoo.formField(k); if (isAppt && f === 'notes') f = 'project'; const m = String(out.fields[k]); fields[f] = KNOWN_MSG.includes(m) ? m : 'Valeur invalide.'; });
    if (id) await patch(id, { odoo_status: 'rejected', odoo_error: Object.keys(out.fields).join(',').slice(0, 200) });
    return res.status(400).json({ ok: false, error: 'invalid', fields });
  }
  if (id) await patch(id, { odoo_status: 'to_resend', odoo_error: 'http ' + out.status });
  console.error('quotes odoo to_resend', id, out.status);
  return res.status(200).json({ ok: true, odoo: 'queued' });
}

module.exports = async (req, res) => {
  if (req.method === 'GET') {
    const l = Array.isArray(req.query && req.query.lang) ? req.query.lang[0] : req.query && req.query.lang;
    const o = await odoo.options(l);
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).json(o);
  }
  if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ ok: false }); }
  try { return await handlePost(req, res); }
  catch (e) { console.error('quotes', e.message); return res.status(500).json({ ok: false }); }
};
