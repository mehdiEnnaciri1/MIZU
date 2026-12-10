// Convertit les images produits BAGNODESIGN (JPG livrés par DÔ FACTORY) en WebP dans img/bagno/<REF>.webp.
// Usage : node tools/convert-bagno.js [dossier-source]
//   Source par défaut : C:\Users\user\Downloads\LIVRABLE_PRODUITS\BAGNODESIGN\images (hors dépôt, lecture seule).
// Qualité 78, côté long plafonné à 1200 px, jamais d'agrandissement. Dépendance : sharp (tools/package.json).
// Les 4 JPG déjà présents dans img/bagno/ ne sont ni modifiés ni supprimés.
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SRC = path.resolve(process.argv[2] || 'C:/Users/user/Downloads/LIVRABLE_PRODUITS/BAGNODESIGN/images');
const OUT = path.resolve(__dirname, '..', 'img', 'bagno');
const QUALITY = 78, MAX = 1200;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const files = fs.readdirSync(SRC).filter((f) => /\.jpe?g$/i.test(f)).sort();
  let before = 0, after = 0, biggest = { name: '', size: 0 }, done = 0;
  const queue = files.slice();
  async function worker() {
    for (let f; (f = queue.shift());) {
      const out = path.join(OUT, f.replace(/\.jpe?g$/i, '.webp'));
      await sharp(path.join(SRC, f)).resize({ width: MAX, height: MAX, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: QUALITY, effort: 4 }).toFile(out);
      const a = fs.statSync(out).size;
      before += fs.statSync(path.join(SRC, f)).size; after += a; done++;
      if (a > biggest.size) biggest = { name: path.basename(out), size: a };
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  console.log(`${done} fichiers : ${(before / 1e6).toFixed(1)} Mo (JPG) -> ${(after / 1e6).toFixed(1)} Mo (WebP)`);
  console.log(`Plus gros WebP : ${biggest.name} (${(biggest.size / 1024).toFixed(0)} Ko)`);
})().catch((e) => { console.error(e); process.exit(1); });
