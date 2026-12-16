# MIZU — Architecture (version courte)

Site 100 % statique (FR/EN), sans build ni back-end. Chaque page est un `*.dc.html` interprété dans le navigateur par `support.js` (React 18 + Babel chargés depuis unpkg.com). `<dc-import name="X">` fait un `fetch("./X.dc.html")` : les composants restent à la racine.

## Pages et navigation

| Page | Paramètre d'URL |
|---|---|
| `MIZU Accueil Desktop v2` (header intégré) | — |
| `MIZU Catalogue` | `?m=toto\|bagnodesign\|jeeo` |
| `MIZU Produit` | `?id=<réf encodée>` (ex. `neorest`, `PJY1724HPWEE%23MW`) |
| `MIZU Maison` | `?m=<maison>` |
| `MIZU Recherche` | `?q=<texte>` |
| `MIZU Selection`, `Projets`, `Showroom`, `Technologie`, `Contact` | — |

Composants : `MIZU-Header` (badge sélection, FR/EN), `MIZU-Footer` (newsletter), `MIZU-Carte` (→ `Produit?id=`). Header et Footer lient toutes les pages. Produit mène à Selection via « Demander un devis ». Liens factices : `#whatsapp`, `#instagram`, `#linkedin`, `#facebook`.

## Données

Ordre dans `<helmet>` : `support.js` → `mizu-data.js` (`window.MIZU`, 13 produits démo + 3 maisons, événement `mizu-ready`) → `mizu-catalogue.js` (1,45 Mo, 5 530 produits : BAGNODESIGN 4 769, JEE-O 661, TOTO 100) → `mizu-docs.js` (Produit) → `mizu-i18n.js`.

`window.MIZU` : `all()`, `byId`, `variants`, `docsFor`, `param`, `getSel/setSel/addSel/count`. Images du catalogue : 2 989 sprites locaux, 757 URLs distantes (toto.com, jee-o.com), 1 784 sans image.

## localStorage

| Clé | Contenu |
|---|---|
| `mizu-sel` | sélection `[{id, qty}]` (Selection y met 3 produits de démo si vide) |
| `mizu-lang` | `fr` / `en` |
| `mizu-lead` | dernier lead (préremplit le formulaire) |
| `mizu-leads` | journal des leads, jamais lu |

## Formulaires

| Formulaire | Destination actuelle |
|---|---|
| Produit : modale avant téléchargement d'un document (nom*, e-mail*, tél*, société, ville, consentement*) | localStorage uniquement, puis le fichier est servi. Les fichiers restent publics. |
| Contact, Selection (devis), Showroom (rendez-vous), Newsletter | **Rien n'est envoyé** (affiche « envoyé » seulement). Aucune validation. |

Aucune donnée client n'est donc collectée aujourd'hui.

## Dépendances externes

unpkg.com (React, ReactDOM, Babel : sans lui le site ne s'affiche pas), Google Fonts (Jost, Cormorant Garamond, Noto Sans JP), images distantes TOTO / JEE-O.

## Taille et risques

À déployer : environ 42 Mo (`img/` 20 Mo, `docs/` 20,5 Mo, catalogue 1,45 Mo). Documents : seulement BAGNODESIGN (8 PDF + 7 DWG).
Risques : noms de fichiers avec espaces ; pas de SEO (HTML initial vide) ; catalogue de 1,45 Mo téléchargé à chaque page ; images en hotlink ; desktop uniquement (min 1440 px) ; `data/` et `uploads/` à ne pas publier.

## Mobile (≤ 899 px)

Un seul fichier, `mizu-mobile.css`, chargé par un `<link>` dans le `<helmet>` de chaque page et de chaque composant (En-tête, Pied de page, Carte). Toutes les règles sont sous `@media (max-width:899px)` : le desktop (≥ 900 px) n'est pas modifié. Les styles de pages sont inline, donc les règles mobile utilisent `!important` et des classes d'accroche `m-*` ajoutées aux éléments (`m-header`, `m-drawer`, `m-card-*`, `m-fgrid`, `m-chips`, etc.). Pas d'état `isMobile` en JavaScript, sauf l'accordéon Technologie TOTO de l'accueil (pas de rotation automatique sous 900 px).

## Lancer en local

`file://` ne marche pas (fetch). Utiliser `npx serve .` puis ouvrir `http://localhost:3000/MIZU%20Accueil%20Desktop%20v2.dc.html`. Régénérer `mizu-docs.js` : `node tools/build-docs.js`.

## Bannières (img/bannieres/)

Bannières validées, converties en WebP par `node tools/convert-bannieres.js [dossier-source]` (sharp, qualité 78 ; les JPG restent hors dépôt). Un fichier par emplacement : les anciennes images (`img/web/*`, `img/amb/*`) ne sont plus référencées par ces emplacements mais restent en place (Catalogue, Produit). Les heroes utilisent `<picture>` (source mobile sous 767 px). Les images des maisons (hero + ambiances) sont remplacées dans `MIZU Maison.dc.html` seulement si `mizu-data.js` porte encore le chemin par défaut. Projets : les 7 cartes sont masquées par `SHOW_PROJECTS = false` (aucune image fournie).

## API Odoo (/api/v1) et demandes de devis
- Catalogue : `api/_catalog.js` relaie `ODOO_API_URL` + `/api/v1/<ressource>` avec `CATALOG_API_KEY` (Vercel). Nos routes publiques `/api/catalog/*` et la réécriture de `vercel.json` sont inchangées.
- Devis : `api/quotes.js` (+ helper `api/_odoo_quote.js`, pas de nouvelle fonction). `GET /api/quotes?lang=fr_FR` renvoie les activités (lues dans `/quote-request-options`, cache 60 s ; liste vide si Odoo est indisponible : le champ est masqué). `POST` : piège `website`, délai minimum 4 s, limites (IP hachée 5/h et 20/j, e-mail 3/h et 6/j), validation, sauvegarde Supabase, puis `POST /quote-requests` côté serveur.
- Statuts `quotes.odoo_status` : `pending`, `sent` (`odoo_id` = opportunité), `to_resend` (Odoo en 5xx/401/403/réseau, ou interrupteur éteint), `rejected` (400), `legacy` (devis antérieurs, jamais renvoyés). SQL : `tools/sql/quotes-odoo.sql`. Pas de renvoi automatique.
- Interrupteur `ODOO_QUOTES_ENABLED` : tant qu'il ne vaut pas `true`, aucun appel vers Odoo (ni options, ni id d'article, ni devis) ; les demandes sont gardées en `to_resend`.
- Id d'article Odoo : retrouvé côté serveur par référence exacte (`/products?q=`, équivalences BIDS15/B552E, DSS19, PDM37, PPP44, PS11) pour les seuls articles marqués `odoo` ; les autres vont dans `description`.
- Variables : `QUOTE_IP_SALT` (sel du hachage IP), `TURNSTILE_SECRET` (facultative : active la vérification côté serveur, le formulaire n'envoie pas encore de jeton).
- Tests sans réseau externe : `node tools/test-quotes.js` (faux serveur `tools/fake-odoo.js`).

## Ambiances produit (img/produits-ambiance/, mizu-ambiances.js)
Visuels d'ambiance validés (lot 45 : 40 fiches TOTO et JEE-O), WebP 1024×1024 copiés tels quels (jamais reconvertis ni recadrés). `mizu-ambiances.js` : `window.MIZU_AMB = { "<id de la fiche>": { f, alt } }` (clé = l'id de l'adresse de la fiche, par exemple `B552E`, `701-0042`). `MIZU Produit.dc.html` place l'image en 2e position de la galerie de SA fiche (après la photo technique, avant les ambiances de la marque), en `contain`. Générés par `node tools/import-galeries-45.js <tableau.csv> <dossier-source>` : SHA-256 vérifié avant usage et après copie.
