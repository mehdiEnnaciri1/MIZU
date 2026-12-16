// Intègre les visuels d'ambiance validés (lot 45 : 40 lignes « Préparer en préproduction ») dans la galerie des fiches produit.
// Usage : node tools/import-galeries-45.js <tableau.csv> <dossier-source>
//   - SHA-256 de chaque fichier source vérifié AVANT usage (écart : fichier non utilisé, arrêt, rien écrit) ;
//   - copie octet pour octet (pas de reconversion) dans img/produits-ambiance/<nom> puis re-vérification du SHA ;
//   - génère mizu-ambiances.js (table id de la fiche -> fichier + texte alternatif).
// Seules les lignes « Préparer … » sont lues ; les lignes « Ne pas intégrer » et les fichiers hors tableau sont ignorés.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const [csvPath, srcRoot] = process.argv.slice(2);
if (!csvPath || !srcRoot) { console.error('Usage : node tools/import-galeries-45.js <tableau.csv> <dossier-source>'); process.exit(1); }
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const rows = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).slice(1).map((l) => l.split(';'));
const todo = rows.filter((r) => /^Pr/.test(r[9]));
const dirs = fs.readdirSync(srcRoot).filter((d) => fs.statSync(path.join(srcRoot, d)).isDirectory());
const out = path.resolve(__dirname, '..', 'img', 'produits-ambiance');
const table = {}, errors = [], plan = [];
for (const r of todo) {
  const [sub, file, brand, , , , product, finish, link, , pos, , want] = r;
  const dir = dirs.find((d) => d.slice(0, 2) === sub.slice(0, 2) && !d.startsWith('03'));
  const src = dir && path.join(srcRoot, dir, file);
  const id = decodeURIComponent((/[?&]id=([^&]+)/.exec(link) || [])[1] || '');
  if (!src || !fs.existsSync(src)) { errors.push('absent : ' + file); continue; }
  if (!id) { errors.push('lien sans id : ' + file); continue; }
  if (pos !== '2') { errors.push('position ≠ 2 : ' + file); continue; }
  if (sha(src) !== want.trim().toLowerCase()) { errors.push('SHA-256 différent, fichier non utilisé : ' + file); continue; }
  if (table[id]) { errors.push('id en double : ' + id); continue; }
  table[id] = { f: file, alt: [product, finish, brand, 'ambiance'].filter(Boolean).join(', ') };
  plan.push([src, path.join(out, file), want.trim().toLowerCase()]);
}
console.log({ lignesAPreparer: todo.length, pretes: plan.length, erreurs: errors.length });
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
let bytes = 0;
for (const [src, dst, want] of plan) { fs.copyFileSync(src, dst); if (sha(dst) !== want) throw new Error('SHA différent après copie : ' + dst); bytes += fs.statSync(dst).size; }
const body = Object.keys(table).sort().map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(table[k])).join(',\n');
fs.writeFileSync(path.resolve(__dirname, '..', 'mizu-ambiances.js'),
  '// Ambiances produit (lot 45) : id de la fiche -> visuel placé en 2e position de SA galerie (après la photo technique).\n// Généré par tools/import-galeries-45.js. Fichiers : img/produits-ambiance/ (WebP 1024×1024, copiés tels quels).\nwindow.MIZU_AMB = {\n' + body + '\n};\n');
console.log({ fichiersCopies: plan.length, octets: bytes, ko: Math.round(bytes / 1024) });
