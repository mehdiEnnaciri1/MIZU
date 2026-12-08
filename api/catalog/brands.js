// GET /api/catalog/brands?lang
const { relay } = require('../_catalog');
module.exports = relay('brands', ['lang']);
