const { tratarRequisicao } = require('../server/server');

module.exports = (req, res) => {
  return tratarRequisicao(req, res);
};
