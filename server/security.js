const crypto = require('node:crypto');

// Chave secreta de 256 bits (use MOBIUS_SECRET em produção/Vercel)
const SESSION_SECRET =
  process.env.MOBIUS_SECRET ||
  (process.env.VERCEL
    ? 'mobius-vercel-default-secret-configure-mobius-secret-env'
    : crypto.randomBytes(32).toString('hex'));

const TOKEN_TTL_MS = 30 * 60 * 1000; // 30 minutos
const RATE_LIMIT_WINDOW_MS = 60 * 1000; // 1 minuto
const RATE_LIMIT_MAX = 120; // requisições por minuto por IP

const requisicoesPorIp = new Map();

/**
 * Gera um token de sessão assinado com HMAC-SHA256 (formato payloadB64.assinaturaB64).
 */
function gerarTokenSessao() {
  const agora = Date.now();
  const payload = {
    iss: 'mobius-remap-server',
    scope: 'consulta-publica',
    iat: agora,
    exp: agora + TOKEN_TTL_MS,
    nonce: crypto.randomBytes(8).toString('hex'),
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const assinatura = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  return {
    token: `${payloadB64}.${assinatura}`,
    expiraEm: new Date(payload.exp).toISOString(),
    algoritmo: 'HMAC-SHA256',
  };
}

/**
 * Valida a assinatura HMAC-SHA256 (com comparação em tempo constante) e a expiração do token.
 */
function validarTokenSessao(token) {
  if (!token || typeof token !== 'string') {
    return { valido: false, motivo: 'Token de acesso ausente.' };
  }

  const partes = token.split('.');
  if (partes.length !== 2) {
    return { valido: false, motivo: 'Formato de token inválido.' };
  }

  const [payloadB64, assinaturaRecebida] = partes;
  const assinaturaEsperada = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');

  const bufRecebida = Buffer.from(assinaturaRecebida);
  const bufEsperada = Buffer.from(assinaturaEsperada);

  if (
    bufRecebida.length !== bufEsperada.length ||
    !crypto.timingSafeEqual(bufRecebida, bufEsperada)
  ) {
    return { valido: false, motivo: 'Assinatura HMAC inválida.' };
  }

  try {
    const payload = JSON.parse(
      Buffer.from(payloadB64, 'base64url').toString('utf8')
    );

    if (!payload.exp || Date.now() > payload.exp) {
      return { valido: false, motivo: 'Token expirado.' };
    }

    return { valido: true, payload };
  } catch {
    return { valido: false, motivo: 'Payload do token corrompido.' };
  }
}

/**
 * Controle simples de taxa de requisições por IP para evitar abuso/flood.
 */
function verificarRateLimit(ip) {
  const agora = Date.now();
  const registro = requisicoesPorIp.get(ip);

  if (!registro || agora - registro.inicio > RATE_LIMIT_WINDOW_MS) {
    requisicoesPorIp.set(ip, { inicio: agora, contagem: 1 });
    return { permitido: true, restante: RATE_LIMIT_MAX - 1 };
  }

  registro.contagem += 1;
  const restante = Math.max(0, RATE_LIMIT_MAX - registro.contagem);

  return {
    permitido: registro.contagem <= RATE_LIMIT_MAX,
    restante,
  };
}

/**
 * Aplica cabeçalhos HTTP de segurança recomendados pela OWASP.
 */
function aplicarHeadersSeguranca(res) {
  res.setHeader(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains'
  );
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self'; img-src 'self' data:;"
  );
}

/**
 * Sanitiza parâmetros de busca para evitar entradas excessivas ou caracteres de controle.
 */
function sanitizarTexto(valor, maxLen = 60) {
  if (typeof valor !== 'string') return '';
  return valor
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLen);
}

module.exports = {
  gerarTokenSessao,
  validarTokenSessao,
  verificarRateLimit,
  aplicarHeadersSeguranca,
  sanitizarTexto,
};
