// GET /api/catalog/finishes?lang
const { relay } = require('../_catalog');
module.exports = relay('finishes', ['lang']);
