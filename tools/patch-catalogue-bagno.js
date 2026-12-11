// Remplace, dans mizu-catalogue.js, UNIQUEMENT le champ image (index 6) des références BAGNODESIGN : "s:N" -> "img/bagno/<REF>.webp".
// Une référence sans fichier propre pointe vers le fichier de sa référence sœur (même emplacement de sprite "s:N").
// Aucun autre champ n'est modifié (contrôle : ré-sérialisation identique + diff champ par champ avant écriture).
// Usage : node tools/patch-catalogue-bagno.js
const fs = require('fs');
const path = require('path');

const FILE = path.resolve(__dirname, '..', 'mizu-catalogue.js');
const IMG = path.resolve(__dirname, '..', 'img', 'bagno');
const PRE = 'window.MIZU_CATALOG=';
const raw = fs.readFileSync(FILE, 'utf8');
const k = raw.indexOf(PRE), tailAt = raw.lastIndexOf('};') + 1;
const json = raw.slice(k + PRE.length, tailAt), tail = raw.slice(tailAt);
const C = JSON.parse(json);
if (JSON.stringify(C) !== json) throw new Error('Ré-sérialisation non identique : abandon, rien écrit.');
const BR = C.brands.indexOf('BAGNODESIGN');
const has = (ref) => fs.existsSync(path.join(IMG, ref + '.webp'));
const rows = C.rows.filter((r) => r[1] === BR && typeof r[6] === 'string' && r[6].startsWith('s:'));
const bySlot = {};
for (const r of rows) if (has(r[0]) && !bySlot[r[6]]) bySlot[r[6]] = r[0];
let own = 0, sibling = 0, missing = [];
const before = JSON.parse(json);
for (const r of rows) {
  if (has(r[0])) { r[6] = 'img/bagno/' + r[0] + '.webp'; own++; }
  else if (bySlot[r[6]]) { r[6] = 'img/bagno/' + bySlot[r[6]] + '.webp'; sibling++; }
  else missing.push(r[0]);
}
// contrôle : seul r[6] des lignes ciblées a changé
let changedRows = 0, otherChanges = 0;
C.rows.forEach((r, i) => r.forEach((v, j) => { if (v !== before.rows[i][j]) { if (j === 6) { if (i >= 0) changedRows++; } else otherChanges++; } }));
for (const key of Object.keys(C)) if (key !== 'rows' && JSON.stringify(C[key]) !== JSON.stringify(before[key])) otherChanges++;
console.log({ lignesModifiees: changedRows, fichierPropre: own, fichierDeLaSoeur: sibling, sansFichier: missing.length, autresChampsModifies: otherChanges });
if (missing.length || otherChanges) throw new Error('Anomalie : rien écrit. ' + missing.slice(0, 5));
fs.writeFileSync(FILE, raw.slice(0, k + PRE.length) + JSON.stringify(C) + tail);
