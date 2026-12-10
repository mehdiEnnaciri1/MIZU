// Convertit les bannières validées (JPG) en WebP dans img/bannieres/, avec les mêmes noms.
// Usage : node tools/convert-bannieres.js [dossier-source]
//   Dossier source par défaut : C:\Users\user\Downloads\bannieres\bannieres (hors dépôt, lecture seule).
// Les JPG ne sont jamais copiés dans le dépôt. Dépendance : sharp (tools/package.json).
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');

const SRC = path.resolve(process.argv[2] || 'C:/Users/user/Downloads/bannieres/bannieres');
const OUT = path.resolve(__dirname, '..', 'img', 'bannieres');
const QUALITY = 78;

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const files = fs.readdirSync(SRC).filter((f) => /\.jpe?g$/i.test(f)).sort();
  let before = 0, after = 0, biggest = { name: '', size: 0 };
  for (const f of files) {
    const out = path.join(OUT, f.replace(/\.jpe?g$/i, '.webp'));
    const b = fs.statSync(path.join(SRC, f)).size;
    await sharp(path.join(SRC, f)).webp({ quality: QUALITY, effort: 5 }).toFile(out);
    const a = fs.statSync(out).size;
    before += b; after += a;
    if (a > biggest.size) biggest = { name: path.basename(out), size: a };
    console.log(`${f.padEnd(52)} ${(b / 1024).toFixed(0).padStart(6)} Ko -> ${(a / 1024).toFixed(0).padStart(5)} Ko`);
  }
  console.log(`\n${files.length} fichiers : ${(before / 1e6).toFixed(2)} Mo (JPG) -> ${(after / 1e6).toFixed(2)} Mo (WebP)`);
  console.log(`Plus gros WebP : ${biggest.name} (${(biggest.size / 1024).toFixed(0)} Ko)`);
})().catch((e) => { console.error(e); process.exit(1); });
