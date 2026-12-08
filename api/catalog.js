// Une seule fonction Vercel pour les 4 routes catalogue (limite de 12 fonctions du plan Hobby).
// URLs publiques inchangées grâce à la réécriture de vercel.json :
//   /api/catalog/products|categories|brands|finishes  ->  /api/catalog?type=...
const { relay } = require('./_catalog');

const TYPES = {
  products: relay('products', ['limit', 'offset', 'sort', 'category_id', 'brand_id', 'finish_id', 'q', 'lang']),
  categories: relay('categories', ['lang']),
  brands: relay('brands', ['lang']),
  finishes: relay('finishes', ['lang'])
};

module.exports = (req, res) => {
  // Le type vient du chemin d'origine (/api/catalog/<type>), sinon du paramètre ?type= (appel direct /api/catalog?type=...).
  const m = /^\/api\/catalog\/([a-z]+)\/?(?:\?|$)/.exec(req.url || '');
  const q = req.query && req.query.type;
  const type = m ? m[1] : (Array.isArray(q) ? q[0] : q);
  const h = Object.prototype.hasOwnProperty.call(TYPES, type) ? TYPES[type] : null;
  if (!h) return res.status(404).json({ error: { code: 'not_found', message: 'Ressource inconnue.' } });
  return h(req, res);
};
