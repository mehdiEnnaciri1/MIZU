// GET /api/catalog/categories?lang
const { relay } = require('../_catalog');
module.exports = relay('categories', ['lang']);
