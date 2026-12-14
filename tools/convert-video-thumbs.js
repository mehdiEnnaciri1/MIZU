// Vignettes des vidéos YouTube TOTO -> img/video/<slug>.webp (sharp, qualité 80, largeur max 1280, jamais d'agrandissement).
// Usage : node tools/convert-video-thumbs.js <dossier-de-jpg>            (fichiers <ID>.jpg déjà présents)
//         node tools/convert-video-thumbs.js <dossier> --download       (télécharge d'abord maxresdefault, hqdefault en secours : une seule fois)
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const VIDEOS = { '0RlPubkqVlE': 'actilight', '_TSVQLYfEDs': 'hybrid-ecology', NzzWXmZAgH4: 'fit-for-royalty', '1WzuANpb_Pk': 'self-cleaning-wand' };
const src = path.resolve(process.argv[2] || '.');
const out = path.resolve(__dirname, '..', 'img', 'video');
fs.mkdirSync(out, { recursive: true });
(async () => {
  for (const [id, slug] of Object.entries(VIDEOS)) {
    const f = path.join(src, id + '.jpg');
    if (process.argv.includes('--download') && !fs.existsSync(f)) {
      let used = '';
      for (const q of ['maxresdefault', 'hqdefault']) {
        const r = await fetch('https://img.youtube.com/vi/' + id + '/' + q + '.jpg');
        if (r.ok) { fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); used = q; break; }
      }
      console.log(id, 'téléchargé :', used || 'ÉCHEC');
    }
    const m = await sharp(f).metadata();
    const dst = path.join(out, slug + '.webp');
    await sharp(f).resize({ width: 1280, withoutEnlargement: true }).webp({ quality: 80, effort: 5 }).toFile(dst);
    console.log(slug + '.webp', m.width + 'x' + m.height, '->', (fs.statSync(dst).size / 1024).toFixed(0) + ' Ko');
  }
})();
