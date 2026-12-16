// Faux serveur local : imite l'API Odoo (/api/v1/...) ET l'API REST Supabase (/rest/v1/quotes). Aucun accès réseau externe.
// Usage : node tools/fake-odoo.js [port]   (puis ODOO_API_URL=http://127.0.0.1:<port> SUPABASE_URL=http://127.0.0.1:<port>)
// Mode d'Odoo changé à chaud : GET /__mode?m=ok|bad|401|503|drop|lines|nolines (nolines : Odoo refuse une demande SANS ligne)   — état : GET /__state
const http = require('http');
const port = +process.argv[2] || 4010;
const st = { mode: 'ok', rows: [], appts: [], apptFail: false, odooPosts: [], odooGets: 0, nextId: 1, oppId: 500 };
const PRODUCTS = [
  { id: 127, reference: 'AQE-ECO-I302', name: 'Mitigeur lavabo', brand: 'BAGNODESIGN', category: 'Robinetterie', in_stock: true, updated_at: '2026-12-01' },
  { id: 130, reference: 'BIDS15', name: 'Bidet suspendu', brand: 'TOTO', category: 'Bidets', in_stock: true, updated_at: '2026-12-02' },
  { id: 131, reference: 'TCF801EG', name: 'WASHLET RW', brand: 'TOTO', category: 'WC', in_stock: true, updated_at: '2026-12-03' }
];
const send = (res, code, o, h) => { res.writeHead(code, Object.assign({ 'Content-Type': 'application/json' }, h || {})); res.end(JSON.stringify(o)); };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let raw = ''; req.on('data', (c) => { raw += c; });
  req.on('end', () => {
    const p = u.pathname;
    if (p === '/__mode') { st.mode = u.searchParams.get('m') || 'ok'; return send(res, 200, { mode: st.mode }); }
    if (p === '/__state') return send(res, 200, { mode: st.mode, rows: st.rows, appts: st.appts, odooPosts: st.odooPosts, odooGets: st.odooGets });
    if (p === '/__apptfail') { st.apptFail = u.searchParams.get('on') === '1'; return send(res, 200, {}); }
    if (p === '/__reset') { st.rows = []; st.appts = []; st.apptFail = false; st.odooPosts = []; st.odooGets = 0; st.mode = 'ok'; return send(res, 200, {}); }

    // ---- Supabase ----
    if (p === '/rest/v1/appointments' && req.method === 'POST') { if (st.apptFail) return send(res, 500, {}); st.appts.push(JSON.parse(raw)); res.writeHead(201); return res.end(); }
    if (p === '/rest/v1/quotes') {
      const q = u.searchParams;
      if (req.method === 'POST') { const r = Object.assign({ id: 'row-' + st.nextId++, created_at: new Date().toISOString() }, JSON.parse(raw)); st.rows.push(r); return send(res, 201, [r]); }
      if (req.method === 'PATCH') { const id = (q.get('id') || '').replace('eq.', ''); const r = st.rows.find((x) => x.id === id); if (r) Object.assign(r, JSON.parse(raw)); res.writeHead(204); return res.end(); }
      if (req.method === 'GET') {
        let rows = st.rows;
        for (const [k, v] of q.entries()) {
          if (k === 'created_at' && v.startsWith('gte.')) rows = rows.filter((r) => r.created_at >= v.slice(4));
          else if (k === 'odoo_status' && v.startsWith('neq.')) rows = rows.filter((r) => r.odoo_status !== v.slice(4));
          else if (v.startsWith('eq.')) rows = rows.filter((r) => String(r[k]) === v.slice(3));
        }
        return send(res, 206, rows.slice(0, 1).map((r) => ({ id: r.id })), { 'Content-Range': '0-0/' + rows.length });
      }
    }

    // ---- Odoo ----
    if (!p.startsWith('/api/v1/')) return send(res, 404, {});
    st.odooGets += req.method === 'GET' ? 1 : 0;
    if (!/^Bearer .+/.test(req.headers.authorization || '')) return send(res, 401, { error: { code: 'unauthorized', message: 'Clé invalide.' } });
    if (st.mode === 'drop') return req.socket.destroy();
    if (st.mode === '503') return send(res, 503, { error: { code: 'unavailable', message: 'Indisponible.' } });
    if (st.mode === '401') return send(res, 401, { error: { code: 'unauthorized', message: 'Clé invalide.' } });
    const r = p.slice('/api/v1/'.length);
    if (r === 'quote-request-options') return send(res, 200, { customer_types: [], activities: [{ id: 1, name: 'Architecte' }, { id: 2, name: 'Promoteur' }, { id: 3, name: 'Hôtellerie' }, { id: 4, name: 'Installateur' }], works_deadlines: [] });
    if (r === 'products') {
      const qq = (u.searchParams.get('q') || '').toLowerCase();
      const items = PRODUCTS.filter((o) => !qq || o.reference.toLowerCase().includes(qq) || o.name.toLowerCase().includes(qq));
      return send(res, 200, { items, total: items.length, limit: 100, offset: 0 });
    }
    if (r === 'categories' || r === 'brands' || r === 'finishes') return send(res, 200, { items: [] });
    if (r === 'quote-requests' && req.method === 'POST') {
      const b = JSON.parse(raw); st.odooPosts.push(b);
      const f = {};
      if (st.mode === 'bad') { f.name = 'Champ obligatoire.'; f.email = 'Adresse e-mail invalide.'; f.project_city = 'Texte trop long.'; }
      if (st.mode === 'nolines' && !(b.lines || []).length) f['lines'] = 'Au moins une ligne est requise.';
      if (st.mode === 'lines' && (b.lines || []).length) f['lines[0].product_id'] = 'Article 1 introuvable ou non disponible sur le site.';
      if (Object.keys(f).length) return send(res, 400, { error: { code: 'invalid_request', message: 'Demande invalide.', fields: f } });
      return send(res, 201, { id: st.oppId++ });
    }
    return send(res, 404, {});
  });
}).listen(port, '127.0.0.1', () => console.log('Faux Odoo/Supabase : http://127.0.0.1:' + port));
