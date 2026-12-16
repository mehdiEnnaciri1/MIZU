// Tests de api/quotes.js contre le faux serveur (tools/fake-odoo.js). Aucun appel réel : l'URL Odoo/Supabase est forcée sur 127.0.0.1.
// Usage : node tools/test-quotes.js   (lance lui-même le faux serveur sur le port 4011)
const { spawn } = require('child_process');
const path = require('path');
const PORT = 4011, URL0 = 'http://127.0.0.1:' + PORT;
process.env.ODOO_API_URL = URL0; process.env.SUPABASE_URL = URL0;
process.env.CATALOG_API_KEY = 'cle-de-test'; process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb-test';
process.env.QUOTE_IP_SALT = 'sel-de-test'; delete process.env.TURNSTILE_SECRET;

const fake = spawn(process.execPath, [path.join(__dirname, 'fake-odoo.js'), String(PORT)], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const J = (p) => fetch(URL0 + p).then((r) => r.json());
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console._log('  ÉCHEC :', m); } };
const logs = [];
['log', 'error'].forEach((k) => { const o = console[k]; console[k] = (...a) => { logs.push(a.join(' ')); }; console['_' + k] = o; });

const mkRes = () => { const r = { code: 200, body: null, headers: {} }; r.status = (c) => { r.code = c; return r; }; r.json = (o) => { r.body = o; return r; }; r.setHeader = (k, v) => { r.headers[k] = v; }; return r; };
const call = async (mod, body, extra) => { const res = mkRes(); await mod(Object.assign({ method: 'POST', body, headers: { 'x-forwarded-for': '203.0.113.7' }, query: {} }, extra || {}), res); return res; };
const base = (o) => Object.assign({ name: 'Salma Bennani', email: 'salma@example.test', phone: '+212 600 000 000', city: 'Rabat', notes: 'Hôtel de 12 chambres', profile: 'pro', company: 'Atelier BK', activity_id: 1, job: 'Architecte', delay: '3_6m', wants_visit: true, elapsed_ms: 9000, website: '', items: [{ ref: 'AQE-ECO-I302', name: 'Mitigeur lavabo', brand: 'BAGNODESIGN', finish: 'Chromé', qty: 2, odoo: true }, { ref: '00-0900-CR', name: 'Colonne', brand: 'CARIMALI', finish: '', qty: 1, odoo: false }, { ref: 'B552E', name: 'Bidet', brand: 'TOTO', finish: '', qty: 1, odoo: true }, { ref: 'INCONNU-1', name: 'Article X', brand: 'TOTO', finish: '', qty: 3, odoo: true }] }, o || {});
const appt = (o) => Object.assign({ appointment: true, kind: 'Au showroom', slot_label: 'Au showroom · Mer 17 déc. à 10:00', slot_date: '2026-12-17', slot_time: '10:00', brands: ['TOTO', 'JEE-O'], name: 'Karim Alaoui', email: 'karim@example.test', phone: '+212 600 111 222', city: 'Casablanca', project: 'Salle de bain de 8 m²', website: '', elapsed_ms: 9000 }, o || {});
const mode = (m) => J('/__mode?m=' + m);
const state = () => J('/__state');

(async () => {
  await sleep(600);
  const quotes = require('../api/quotes');
  const t = async (name, fn) => { await J('/__reset'); try { await fn(); } catch (e) { fail++; console._error('  EXCEPTION', name, e.message); } console._log((fail ? '' : '') + 'cas : ' + name); };

  process.env.ODOO_QUOTES_ENABLED = 'true';
  await t('201 : opportunité créée, id stocké, articles Odoo en lignes, autres en description', async () => {
    const r = await call(quotes, base());
    ok(r.code === 200 && r.body.ok && r.body.odoo === 'sent', 'réponse sent ' + JSON.stringify(r.body));
    const s = await state(); const p = s.odooPosts[0];
    ok(s.rows[0].odoo_status === 'sent' && s.rows[0].odoo_id === 500, 'ligne sent + id 500');
    ok(p.customer_type === 'professional' && p.company === 'Atelier BK' && p.activity_id === 1 && p.works_deadline === '3_6m' && p.project_city === 'Rabat' && p.showroom === true, 'mapping des champs');
    ok(p.lines.length === 2 && p.lines[0].product_id === 127 && p.lines[0].quantity === 2 && p.lines[1].product_id === 130, 'lignes : 127 et équivalence B552E -> BIDS15 = 130 ' + JSON.stringify(p.lines));
    ok(/00-0900-CR/.test(p.description) && /INCONNU-1/.test(p.description) && !/AQE-ECO/.test(p.description) && /Hôtel de 12/.test(p.description), 'description : articles hors Odoo + notes');
    ok(s.rows[0].ip_hash && !/203\.0\.113/.test(JSON.stringify(s.rows[0])), 'IP hachée, jamais en clair');
  });
  await t('particulier : société et activité ignorées', async () => {
    await call(quotes, base({ profile: 'particulier' }));
    const p = (await state()).odooPosts[0];
    ok(p.customer_type === 'individual' && !('company' in p) && !('activity_id' in p), 'pas de company/activity_id');
  });
  await t('400 Odoo : fields renvoyés au formulaire, ligne rejected', async () => {
    await mode('bad');
    const r = await call(quotes, base());
    ok(r.code === 400 && r.body.fields.name && r.body.fields.email && r.body.fields.city === 'Valeur invalide.', 'fields ' + JSON.stringify(r.body));
    ok((await state()).rows[0].odoo_status === 'rejected', 'rejected');
  });
  await t('400 sur les lignes seulement : renvoi avec articles en description', async () => {
    await mode('lines');
    const r = await call(quotes, base());
    const s = await state();
    ok(r.code === 200 && s.odooPosts.length === 2 && s.odooPosts[1].lines.length === 0 && /AQE-ECO-I302/.test(s.odooPosts[1].description), 'deuxième POST sans lignes');
  });
  await t('401 Odoo : accepté, à renvoyer', async () => {
    await mode('401');
    const r = await call(quotes, base());
    ok(r.code === 200 && r.body.odoo === 'queued' && (await state()).rows[0].odoo_status === 'to_resend', '401 -> to_resend');
  });
  await t('503 Odoo : accepté, à renvoyer', async () => {
    await mode('503');
    const r = await call(quotes, base());
    ok(r.code === 200 && r.body.odoo === 'queued' && (await state()).rows[0].odoo_status === 'to_resend', '503 -> to_resend');
  });
  await t('erreur réseau : accepté, à renvoyer', async () => {
    await mode('drop');
    const r = await call(quotes, base());
    ok(r.code === 200 && r.body.ok && (await state()).rows[0].odoo_status === 'to_resend', 'réseau -> to_resend');
  });
  await t('validation locale : nom et e-mail', async () => {
    const r = await call(quotes, base({ name: '', email: 'x' }));
    ok(r.code === 400 && r.body.fields.name && r.body.fields.email, 'fields locaux');
    ok((await state()).rows.length === 0, 'rien enregistré');
  });
  await t('anti-spam : piège, délai, e-mail 3/h, IP 5/h', async () => {
    let r = await call(quotes, base({ website: 'http://spam' })); ok(r.code === 200 && (await state()).rows.length === 0, 'piège : faux succès sans rien enregistrer');
    r = await call(quotes, base({ elapsed_ms: 1500 })); ok(r.code === 200 && (await state()).rows.length === 0, 'trop rapide : faux succès sans rien enregistrer');
    r = await call(quotes, base({ elapsed_ms: undefined })); ok((await state()).rows.length === 0, 'délai absent : rien enregistré');
    for (let i = 0; i < 3; i++) await call(quotes, base());
    r = await call(quotes, base()); ok(r.code === 429, '4e envoi même e-mail : 429 (' + r.code + ')');
    await J('/__reset');
    for (let i = 0; i < 5; i++) await call(quotes, base({ email: 'u' + i + '@example.test' }));
    r = await call(quotes, base({ email: 'autre@example.test' })); ok(r.code === 429, '6e envoi même IP : 429 (' + r.code + ')');
    r = await call(quotes, base({ email: 'autre2@example.test' }), { headers: { 'x-forwarded-for': '198.51.100.9' } }); ok(r.code === 200, 'autre IP : passe');
  });
  await t('interrupteur éteint : sauvegarde to_resend, AUCUN appel Odoo', async () => {
    process.env.ODOO_QUOTES_ENABLED = 'false';
    const g0 = (await state()).odooGets;
    const r = await call(quotes, base());
    const s = await state();
    const o = await call(quotes, null, { method: 'GET', query: { lang: 'fr_FR' } });
    process.env.ODOO_QUOTES_ENABLED = 'true';
    ok(r.body.odoo === 'queued' && s.rows[0].odoo_status === 'to_resend' && s.odooPosts.length === 0 && (await state()).odooGets === g0, 'aucun appel Odoo');
    ok(o.body.activities.length === 0, 'options vides');
  });
  await t('options : activités lues côté serveur, [] si Odoo en panne', async () => {
    const o = await call(quotes, null, { method: 'GET', query: { lang: 'en_US' } });
    ok(o.body.activities.length === 4 && o.body.activities[0].name === 'Architecte', 'activités');
    await mode('503'); // cache 60 s : encore servi
    const o2 = await call(quotes, null, { method: 'GET', query: { lang: 'en_US' } });
    ok(o2.body.activities.length === 4, 'cache 60 s');
    const o3 = await call(quotes, null, { method: 'GET', query: { lang: 'fr_FR' } });
    ok(o3.body.activities.length === 0, 'panne : liste vide, pas d’erreur');
  });
  await t('articles non résolus', async () => {
    const odooq = require('../api/_odoo_quote');
    const items = [{ ref: 'AQE-ECO-I302', odoo: true }, { ref: 'BIDS15', odoo: true }, { ref: 'B552E', odoo: true }, { ref: 'INCONNU-2', odoo: true }, { ref: 'X', odoo: false }];
    const ids = await odooq.resolveIds(items);
    console._log('   ids résolus :', JSON.stringify(ids), '— non résolus (articles marqués odoo) :', items.filter((it, i) => it.odoo && !ids[i]).length + '/4');
    ok(ids[0] === 127 && ids[1] === 130 && ids[2] === 130 && ids[3] === null && ids[4] === null, 'résolution exacte + équivalence');
  });
  // ---- Rendez-vous showroom (même route /api/quotes, appointment:true) ----
  await t('rendez-vous 201 : POST Odoo showroom=true sans lignes, description balisée, copie dans appointments', async () => {
    const r = await call(quotes, appt());
    ok(r.code === 200 && r.body.ok && r.body.odoo === 'sent', 'réponse sent ' + JSON.stringify(r.body));
    const s = await state(); const p = s.odooPosts[0];
    ok(s.odooPosts.length === 1 && p.showroom === true && Array.isArray(p.lines) && p.lines.length === 0, 'showroom=true, lines vide ' + JSON.stringify(p));
    ok(p.customer_type === 'individual' && !('company' in p) && p.project_city === 'Casablanca' && p.name === 'Karim Alaoui' && p.phone === '+212 600 111 222', 'particulier sans société');
    ok(p.description.startsWith('[Rendez-vous showroom]') && /Date et heure souhaitées : 2026-12-17 à 10:00/.test(p.description) && /Type de rendez-vous : Au showroom/.test(p.description) && /Ville : Casablanca/.test(p.description) && /Message : Salle de bain/.test(p.description), 'description ' + JSON.stringify(p.description));
    ok(s.rows.length === 1 && s.rows[0].odoo_status === 'sent' && Number.isInteger(s.rows[0].odoo_id) && s.rows[0].items.length === 0 && s.rows[0].wants_visit === true, 'ligne quotes sent ' + JSON.stringify(s.rows[0]));
    ok(s.appts.length === 1 && s.appts[0].kind === 'Au showroom' && s.appts[0].slot_label.startsWith('Au showroom') && s.appts[0].brands.join() === 'TOTO,JEE-O' && s.appts[0].email === 'karim@example.test' && s.appts[0].project === 'Salle de bain de 8 m²', 'ligne appointments (Admin) : ' + JSON.stringify(s.appts[0]));
  });
  await t('rendez-vous : société renseignée -> professional', async () => {
    await call(quotes, appt({ company: 'Hôtel Atlas' }));
    const p = (await state()).odooPosts[0];
    ok(p.customer_type === 'professional' && p.company === 'Hôtel Atlas', 'professional + company');
  });
  await t('rendez-vous 400 local : nom, e-mail, téléphone, créneau', async () => {
    const r = await call(quotes, appt({ name: '', email: 'x', phone: '12', slot_label: '' }));
    ok(r.code === 400 && r.body.fields.name && r.body.fields.email && r.body.fields.phone && r.body.fields.slot, 'fields ' + JSON.stringify(r.body));
    const s = await state(); ok(s.rows.length === 0 && s.appts.length === 0 && s.odooPosts.length === 0, 'rien enregistré ni envoyé');
  });
  await t('rendez-vous 400 Odoo : champs renvoyés (notes -> project), rejected, copie appointments gardée', async () => {
    await mode('bad');
    const r = await call(quotes, appt());
    ok(r.code === 400 && r.body.fields.name && r.body.fields.email && r.body.fields.city === 'Valeur invalide.', 'fields ' + JSON.stringify(r.body));
    const s = await state(); ok(s.rows[0].odoo_status === 'rejected' && s.appts.length === 1, 'rejected, rendez-vous conservé');
  });
  await t('rendez-vous : Odoo refuse « lines » vide -> rejected, AUCUN contournement (un seul POST)', async () => {
    await mode('nolines');
    const r = await call(quotes, appt());
    const s = await state();
    ok(r.code === 400 && r.body.error === 'invalid' && r.body.fields._ && s.odooPosts.length === 1 && s.rows[0].odoo_status === 'rejected' && /lines/.test(s.rows[0].odoo_error), 'refus signalé ' + JSON.stringify(r.body));
  });
  await t('rendez-vous 503 / 401 / réseau : accepté, to_resend', async () => {
    for (const m of ['503', '401', 'drop']) {
      await J('/__reset'); await mode(m);
      const r = await call(quotes, appt());
      ok(r.code === 200 && r.body.odoo === 'queued' && (await state()).rows[0].odoo_status === 'to_resend' && (await state()).appts.length === 1, m + ' -> to_resend');
    }
  });
  await t('rendez-vous : interrupteur éteint -> to_resend, AUCUN appel Odoo, copie appointments faite', async () => {
    process.env.ODOO_QUOTES_ENABLED = 'false';
    const g0 = (await state()).odooGets;
    const r = await call(quotes, appt());
    process.env.ODOO_QUOTES_ENABLED = 'true';
    const s = await state();
    ok(r.body.odoo === 'queued' && s.rows[0].odoo_status === 'to_resend' && s.odooPosts.length === 0 && s.odooGets === g0 && s.appts.length === 1, 'aucun appel Odoo');
  });
  await t('rendez-vous : échec de la copie appointments -> la demande reste acceptée (quotes sauvegardée)', async () => {
    await J('/__apptfail?on=1');
    const r = await call(quotes, appt());
    const s = await state();
    ok(r.code === 200 && r.body.ok && s.rows.length === 1 && s.appts.length === 0 && s.odooPosts.length === 1, 'quotes + Odoo ok, appointments en échec journalisé');
  });
  await t('rendez-vous : anti-spam (piège, délai, e-mail 3/h, IP 5/h) et 503 si Supabase en panne', async () => {
    let r = await call(quotes, appt({ website: 'http://spam' })); ok(r.code === 200 && (await state()).rows.length === 0 && (await state()).appts.length === 0, 'piège : rien enregistré');
    r = await call(quotes, appt({ elapsed_ms: 1500 })); ok(r.code === 200 && (await state()).rows.length === 0, 'trop rapide : rien enregistré');
    for (let i = 0; i < 3; i++) await call(quotes, appt());
    r = await call(quotes, appt()); ok(r.code === 429, '4e rendez-vous même e-mail : 429 (' + r.code + ')');
    await J('/__reset');
    for (let i = 0; i < 5; i++) await call(quotes, appt({ email: 'v' + i + '@example.test' }));
    r = await call(quotes, appt({ email: 'autre@example.test' })); ok(r.code === 429, '6e même IP : 429 (' + r.code + ')');
    await J('/__reset');
    const keep = process.env.SUPABASE_SERVICE_ROLE_KEY; delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    r = await call(quotes, appt({ email: 'panne@example.test' })); process.env.SUPABASE_SERVICE_ROLE_KEY = keep;
    ok(r.code === 500 && (await state()).odooPosts.length === 0, 'Supabase indisponible : erreur, rien envoyé à Odoo (' + r.code + ')');
  });
  ok(!logs.join('\n').includes('cle-de-test') && !logs.join('\n').includes('salma@example') && !logs.join('\n').includes('Salma') && !logs.join('\n').includes('karim@example') && !logs.join('\n').includes('Karim'), 'journaux sans clé ni donnée personnelle');
  console._log('\n' + pass + ' contrôles réussis, ' + fail + ' échecs');
  fake.kill(); process.exit(fail ? 1 : 0);
})();
