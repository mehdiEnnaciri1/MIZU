// GET /api/catalog/products?limit&offset&sort&category_id&brand_id&finish_id&q&lang
const { relay } = require('../_catalog');
module.exports = relay('products', ['limit', 'offset', 'sort', 'category_id', 'brand_id', 'finish_id', 'q', 'lang']);
