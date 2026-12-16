// Intègre les visuels d'ambiance validés dans la galerie des fiches produit (lot 45, puis lots suivants).
// Usage : node tools/import-galeries-45.js <tableau.csv> <dossier-source> [--dry-run]
// Relançable avec un autre tableau (ex. MIZU_Correspondance_52.csv) :
//   - lit seulement les lignes « Préparer … » ; les lignes « Ne pas intégrer » sont toujours ignorées ;
//   - les entrées déjà dans mizu-ambiances.js sont conservées (même si le tableau ne les contient pas) ;
//   - une ligne déjà présente (même id, même fichier) n'est pas recopiée : son fichier doit avoir le SHA-256 du tableau, sinon arrêt ;
//   - une ligne qui change le fichier d'un id déjà intégré est un conflit : arrêt, rien écrit (pas de remplacement silencieux) ;
//   - SHA-256 de chaque nouveau fichier source vérifié AVANT usage (écart : arrêt, rien écrit), puis après copie ;
//   - copie octet pour octet (pas de reconversion) dans img/produits-ambiance/<nom>.
// --dry-run : affiche ce qui serait fait, n'écrit ni ne copie rien.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const args = process.argv.slice(2), dry = args.includes('--dry-run');
const [csvPath, srcRoot] = args.filter((a) => !a.startsWith('--'));
if (!csvPath || !srcRoot) { console.error('Usage : node tools/import-galeries-45.js <tableau.csv> <dossier-source> [--dry-run]'); process.exit(1); }
const ROOT = path.resolve(__dirname, '..');
const out = path.join(ROOT, 'img', 'produits-ambiance');
const tableFile = path.join(ROOT, 'mizu-ambiances.js');
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');

const existing = fs.existsSync(tableFile) ? new Function('window', fs.readFileSync(tableFile, 'utf8') + '; return window.MIZU_AMB;')({}) : {};
const rows = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean).slice(1).map((l) => l.split(';'));
const todo = rows.filter((r) => /^Pr/.test(r[9]));
const skipped = rows.length - todo.length;
const dirs = fs.readdirSync(srcRoot).filter((d) => fs.statSync(path.join(srcRoot, d)).isDirectory());
const table = Object.assign({}, existing), errors = [], plan = [], unchanged = [], added = [];
const seen = new Set();
let enriched = 0;
for (const r of todo) {
  const [sub, file, brand, odooCode, , mfrRef, product, finish, link, , pos, , want] = r;
  const id = decodeURIComponent((/[?&]id=([^&]+)/.exec(link) || [])[1] || '');
  const w = (want || '').trim().toLowerCase();
  if (!id) { errors.push('lien sans id : ' + file); continue; }
  if (pos !== '2') { errors.push('position ≠ 2 : ' + file); continue; }
  if (seen.has(id)) { errors.push('id en double dans le tableau : ' + id); continue; }
  seen.add(id);
  // Métadonnées pour construire les cartes sans attendre Odoo : n nom, m réf. fabricant, o code Odoo, b marque, v finition.
  const meta = { n: product, m: mfrRef, o: odooCode, b: brand, v: finish };
  const ex = existing[id];
  if (ex) {
    const dst = path.join(out, ex.f);
    if (ex.f !== file) errors.push('conflit : ' + id + ' a déjà ' + ex.f + ', le tableau donne ' + file + ' (aucun remplacement automatique)');
    else if (!fs.existsSync(dst) || sha(dst) !== w) errors.push('fichier déjà intégré absent ou différent du tableau : ' + file);
    else { unchanged.push(id); const merged = Object.assign({}, ex, meta); if (JSON.stringify(merged) !== JSON.stringify(ex)) { table[id] = merged; enriched++; } }
    continue;
  }
  const dir = dirs.find((d) => d.slice(0, 2) === sub.slice(0, 2) && !d.startsWith('03'));
  const src = dir && path.join(srcRoot, dir, file);
  if (!src || !fs.existsSync(src)) { errors.push('absent : ' + file); continue; }
  if (sha(src) !== w) { errors.push('SHA-256 différent, fichier non utilisé : ' + file); continue; }
  if (fs.existsSync(path.join(out, file))) { errors.push('le fichier existe déjà pour une autre fiche : ' + file); continue; }
  table[id] = Object.assign({ f: file, alt: [product, finish, brand, 'ambiance'].filter(Boolean).join(', ') }, meta);
  plan.push([src, path.join(out, file), w]); added.push(id);
}
console.log({ lignesAPreparer: todo.length, ligneIgnoreesNePasIntegrer: skipped, dejaPresentes: unchanged.length, metadonneesAjoutees: enriched, nouvelles: added.length, entreesConservees: Object.keys(existing).filter((k) => !seen.has(k)).length, erreurs: errors.length });
if (added.length) console.log('nouvelles fiches :', added.join(', '));
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
if (dry) { console.log('--dry-run : rien copié, rien écrit.'); process.exit(0); }
if (!plan.length && !enriched) { console.log('Rien à ajouter.'); process.exit(0); }
fs.mkdirSync(out, { recursive: true });
let bytes = 0;
for (const [src, dst, w] of plan) { fs.copyFileSync(src, dst); if (sha(dst) !== w) throw new Error('SHA différent après copie : ' + dst); bytes += fs.statSync(dst).size; }
const body = Object.keys(table).sort().map((k) => '  ' + JSON.stringify(k) + ': ' + JSON.stringify(table[k])).join(',\n');
fs.writeFileSync(tableFile, '// Ambiances produit : id de la fiche -> visuel placé en 2e position de SA galerie (après la photo technique).\n// Généré par tools/import-galeries-45.js (relançable : les entrées existantes sont conservées). n nom, m réf. fabricant, o code Odoo, b marque, v finition : les cartes Nouveautés de l Accueil en sont construites. Fichiers : img/produits-ambiance/ (WebP 1024×1024, copiés tels quels).\nwindow.MIZU_AMB = {\n' + body + '\n};\n');
console.log({ fichiersCopies: plan.length, octets: bytes, ko: Math.round(bytes / 1024) });
