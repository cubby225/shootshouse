for (const f of ['codes', 'sheet', 'vision', 'scoring', 'pdf']) { try { require('../web/js/' + f + '.js'); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; } }
module.exports = globalThis.SH;
