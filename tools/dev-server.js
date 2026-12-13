// Serveur local : fichiers statiques + fonctions /api/catalog/* et /api/quotes (lit .env.local). Usage : node tools/dev-server.js [port]
// Les autres routes /api (Supabase) répondent 404 en local : le site les ignore.
const fs = require('fs'), path = require('path'), http = require('http');
const root = path.resolve(__dirname, '..');
try {
  fs.readFileSync(path.join(root, '.env.local'), 'utf8').split(/\r?\n/).forEach((l) => {
    const m = l.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
  });
} catch (e) { /* pas de .env.local : l'API répondra 503 « non configuré » */ }

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.woff2': 'font/woff2' };
const port = +process.argv[2] || 3000;

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  let p = decodeURIComponent(u.pathname);
  if (p.startsWith('/api/')) {
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify(o)); };
    req.query = Object.fromEntries(u.searchParams);
    // /api/catalog/<type> est servi par api/catalog.js (comme la réécriture de vercel.json)
    const f = /^\/api\/catalog\/(products|categories|brands|finishes)$/.test(p) ? path.join(root, 'api', 'catalog.js') : path.join(root, p + '.js');
    if (!f.startsWith(path.join(root, 'api')) || path.basename(f).startsWith('_') || !fs.existsSync(f) || !(p.startsWith('/api/catalog') || p === '/api/quotes')) { res.statusCode = 404; return res.end('{}'); }
    const run = () => Promise.resolve(require(f)(req, res)).catch(() => { res.statusCode = 500; res.end('{}'); });
    if (req.method !== 'POST') return run();
    let raw = ''; req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
    return req.on('end', () => { try { req.body = raw ? JSON.parse(raw) : {}; } catch (e) { req.body = {}; } run(); });
  }
  if (p === '/') p = '/MIZU Accueil Desktop v2.dc.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', TYPES[path.extname(f).toLowerCase()] || 'application/octet-stream');
  fs.createReadStream(f).pipe(res);
}).listen(port, () => console.log('MIZU local : http://localhost:' + port));
