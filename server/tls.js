const fs = require('node:fs');
const path = require('node:path');
const selfsigned = require('selfsigned');

const CERTS_DIR = path.join(__dirname, '..', 'certs');
const KEY_PATH = path.join(CERTS_DIR, 'server.key');
const CERT_PATH = path.join(CERTS_DIR, 'server.cert');

/**
 * Carrega o certificado TLS/SSL existente ou gera um novo certificado
 * X.509 autoassinado (RSA 2048 bits) para comunicação HTTPS local.
 */
function obterCertificadoTLS() {
  if (fs.existsSync(KEY_PATH) && fs.existsSync(CERT_PATH)) {
    return {
      key: fs.readFileSync(KEY_PATH, 'utf8'),
      cert: fs.readFileSync(CERT_PATH, 'utf8'),
      geradoAgora: false,
    };
  }

  fs.mkdirSync(CERTS_DIR, { recursive: true });

  const attrs = [
    { name: 'commonName', value: 'localhost' },
    { name: 'organizationName', value: 'Mobius Motorsports - PI III-A' },
    { name: 'localityName', value: 'Goiania' },
    { name: 'countryName', value: 'BR' },
  ];

  const pems = selfsigned.generate(attrs, {
    keySize: 2048,
    days: 365,
    algorithm: 'sha256',
    extensions: [
      {
        name: 'subjectAltName',
        altNames: [
          { type: 2, value: 'localhost' },
          { type: 7, ip: '127.0.0.1' },
        ],
      },
    ],
  });

  fs.writeFileSync(KEY_PATH, pems.private, { mode: 0o600 });
  fs.writeFileSync(CERT_PATH, pems.cert);

  return {
    key: pems.private,
    cert: pems.cert,
    geradoAgora: true,
  };
}

module.exports = { obterCertificadoTLS };
