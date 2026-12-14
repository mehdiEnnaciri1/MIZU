// Corrige, dans mizu-catalogue.js, UNIQUEMENT la coquille « remplissuer » -> « remplisseur » dans le champ nom (index 2) des lignes concernées.
// Contrôle : ré-sérialisation identique, 5 lignes attendues (les 5 autres occurrences sont des adresses jee-o.com du champ lien : non modifiées), aucun autre champ ni clé modifié (diff champ par champ avant écriture).
// Usage : node tools/patch-catalogue-remplisseur.js
const fs = require('fs');
const path = require('path');
const FILE = path.resolve(__dirname, '..', 'mizu-catalogue.js');
const PRE = 'window.MIZU_CATALOG=';
const raw = fs.readFileSync(FILE, 'utf8');
const k = raw.indexOf(PRE), tailAt = raw.lastIndexOf('};') + 1;
const json = raw.slice(k + PRE.length, tailAt), tail = raw.slice(tailAt);
const C = JSON.parse(json);
if (JSON.stringify(C) !== json) throw new Error('Ré-sérialisation non identique : abandon, rien écrit.');
const before = JSON.parse(json);
let n = 0;
for (const r of C.rows) if (typeof r[2] === 'string' && r[2].includes('remplissuer')) { r[2] = r[2].split('remplissuer').join('remplisseur'); n++; }
let nameChanges = 0, other = 0;
C.rows.forEach((r, i) => r.forEach((v, j) => { if (v !== before.rows[i][j]) { if (j === 2) nameChanges++; else other++; } }));
for (const key of Object.keys(C)) if (key !== 'rows' && JSON.stringify(C[key]) !== JSON.stringify(before[key])) other++;
const left = C.rows.filter((r) => typeof r[2] === 'string' && r[2].includes('remplissuer')).length; // dans les noms ; les URL (champ 5) gardent l'orthographe du site JEE-O
console.log({ lignesModifiees: n, champsNomModifies: nameChanges, autresChampsModifies: other, remplissuerRestants: left, lignesTotal: C.rows.length });
if (n !== 5 || nameChanges !== 5 || other || left) throw new Error('Anomalie : rien écrit.');
fs.writeFileSync(FILE, raw.slice(0, k + PRE.length) + JSON.stringify(C) + tail);
