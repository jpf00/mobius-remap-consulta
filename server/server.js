const https = require('node:https');
const fs = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

const { obterCertificadoTLS } = require('./tls');
const {
  gerarTokenSessao,
  validarTokenSessao,
  verificarRateLimit,
  aplicarHeadersSeguranca,
  sanitizarTexto,
} = require('./security');

const PORT = Number(process.env.PORT) || 3443;
const HOST = process.env.HOST || '127.0.0.1';
const CLIENT_DIR = path.resolve(__dirname, '..', 'client');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

const catalogo = require('../data/catalogo.json');
const iniciadoEm = Date.now();

function enviarJson(res, statusCode, dados) {
  const corpo = JSON.stringify(dados, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(corpo);
}

function enriquecerVeiculo(veiculo) {
  const stagesComGanhos = veiculo.stages.map((st) => {
    const ganhoCv = st.potencia_cv - veiculo.potencia_original_cv;
    const ganhoPercentualCv =
      veiculo.potencia_original_cv > 0
        ? Math.round((ganhoCv / veiculo.potencia_original_cv) * 100)
        : 0;
    const ganhoTorque = Number(
      (st.torque_kgfm - veiculo.torque_original_kgfm).toFixed(1)
    );

    return {
      ...st,
      ganho_cv: ganhoCv,
      ganho_percentual_cv: ganhoPercentualCv,
      ganho_torque_kgfm: ganhoTorque,
    };
  });

  return {
    ...veiculo,
    stages: stagesComGanhos,
  };
}

function servirArquivoEstatico(reqPath, res) {
  const relativo = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
  const caminhoResolvido = path.resolve(CLIENT_DIR, relativo);

  // Proteção contra Path Traversal (garante que o arquivo está dentro de client/)
  if (!caminhoResolvido.startsWith(CLIENT_DIR)) {
    enviarJson(res, 403, { erro: 'Acesso negado.' });
    return 403;
  }

  if (!fs.existsSync(caminhoResolvido) || fs.statSync(caminhoResolvido).isDirectory()) {
    enviarJson(res, 404, { erro: 'Recurso não encontrado.' });
    return 404;
  }

  const ext = path.extname(caminhoResolvido).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': contentType });
  fs.createReadStream(caminhoResolvido).pipe(res);
  return 200;
}

function registrarLog(req, statusCode, infoExtra = '') {
  const hora = new Date().toLocaleTimeString('pt-BR');
  const tlsProto =
    req.socket && typeof req.socket.getProtocol === 'function'
      ? req.socket.getProtocol()
      : 'HTTPS';
  const detalhe = infoExtra ? ` | ${infoExtra}` : '';
  console.log(`[${hora}] ${tlsProto} ${req.method} ${req.url} -> ${statusCode}${detalhe}`);
}

function tratarRequisicao(req, res) {
  aplicarHeadersSeguranca(res);

  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    (typeof forwarded === 'string' && forwarded.split(',')[0].trim()) ||
    (req.socket && req.socket.remoteAddress) ||
    'desconhecido';
  const rate = verificarRateLimit(ip);
  res.setHeader('X-RateLimit-Remaining', String(rate.restante));

  if (!rate.permitido) {
    enviarJson(res, 429, {
      erro: 'Limite de requisições excedido. Tente novamente em instantes.',
    });
    registrarLog(req, 429, 'RATE LIMIT');
    return;
  }

  const url = new URL(req.url, `https://${HOST}:${PORT}`);
  const rota = url.pathname;

  // Endpoint público para emissão de token de sessão assinado (HMAC-SHA256)
  if (rota === '/api/auth/token' && req.method === 'POST') {
    const sessao = gerarTokenSessao();
    enviarJson(res, 200, {
      mensagem: 'Sessão segura estabelecida via HTTPS/TLS + HMAC-SHA256.',
      ...sessao,
    });
    registrarLog(req, 200, 'TOKEN EMITIDO');
    return;
  }

  // Rotas de API protegidas por token HMAC-SHA256
  if (rota.startsWith('/api/')) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const validacao = validarTokenSessao(token);

    if (!validacao.valido) {
      enviarJson(res, 401, {
        erro: 'Não autorizado.',
        detalhe: validacao.motivo,
      });
      registrarLog(req, 401, `AUTH FALHOU: ${validacao.motivo}`);
      return;
    }

    if (rota === '/api/status' && req.method === 'GET') {
      const cipher =
        req.socket && typeof req.socket.getCipher === 'function'
          ? req.socket.getCipher()
          : null;
      const tlsProtocolo =
        req.socket && typeof req.socket.getProtocol === 'function'
          ? req.socket.getProtocol()
          : 'TLSv1.3 (Vercel Edge)';
      enviarJson(res, 200, {
        servidor: 'Mobius Remap Consulta API',
        status: 'online',
        seguranca: {
          protocolo: tlsProtocolo,
          cifra: cipher ? cipher.name : 'TLS',
          autenticacao: 'Token HMAC-SHA256 (Bearer)',
          dados_sensiveis_expostos: false,
        },
        resumo: {
          total_veiculos: catalogo.veiculos.length,
          total_servicos: catalogo.servicos.length,
          marcas: [...new Set(catalogo.veiculos.map((v) => v.marca))].sort(),
        },
        uptime_segundos: Math.floor((Date.now() - iniciadoEm) / 1000),
      });
      registrarLog(req, 200, 'AUTH OK');
      return;
    }

    if (rota === '/api/instituicao' && req.method === 'GET') {
      const marcas = [...new Set(catalogo.veiculos.map((v) => v.marca))].sort();
      enviarJson(res, 200, {
        instituicao: catalogo.instituicao,
        marcas,
      });
      registrarLog(req, 200, 'AUTH OK');
      return;
    }

    if (rota === '/api/servicos' && req.method === 'GET') {
      enviarJson(res, 200, {
        total: catalogo.servicos.length,
        servicos: catalogo.servicos,
      });
      registrarLog(req, 200, 'AUTH OK');
      return;
    }

    if (rota === '/api/checklist' && req.method === 'GET') {
      enviarJson(res, 200, {
        total: catalogo.checklist_pre_remap.length,
        checklist: catalogo.checklist_pre_remap,
      });
      registrarLog(req, 200, 'AUTH OK');
      return;
    }

    if (rota === '/api/veiculos' && req.method === 'GET') {
      const busca = sanitizarTexto(url.searchParams.get('busca') || '').toLowerCase();
      const marca = sanitizarTexto(url.searchParams.get('marca') || '').toLowerCase();
      const servico = sanitizarTexto(url.searchParams.get('servico') || '').toLowerCase();

      const filtrados = catalogo.veiculos
        .filter((v) => {
          if (marca && v.marca.toLowerCase() !== marca) return false;
          if (servico) {
            const temServico = v.stages.some((st) =>
              st.servico.toLowerCase().includes(servico)
            );
            if (!temServico) return false;
          }
          if (busca) {
            const alvo = `${v.marca} ${v.modelo} ${v.motor} ${v.central} ${v.anos}`.toLowerCase();
            if (!alvo.includes(busca)) return false;
          }
          return true;
        })
        .map(enriquecerVeiculo);

      enviarJson(res, 200, {
        total: filtrados.length,
        veiculos: filtrados,
      });
      registrarLog(req, 200, `AUTH OK (${filtrados.length} veículos)`);
      return;
    }

    const matchDetalhe = rota.match(/^\/api\/veiculos\/([a-z0-9-]+)$/i);
    if (matchDetalhe && req.method === 'GET') {
      const id = matchDetalhe[1].toLowerCase();
      const veiculo = catalogo.veiculos.find((v) => v.id === id);

      if (!veiculo) {
        enviarJson(res, 404, { erro: 'Veículo não encontrado no catálogo.' });
        registrarLog(req, 404, 'AUTH OK');
        return;
      }

      enviarJson(res, 200, { veiculo: enriquecerVeiculo(veiculo) });
      registrarLog(req, 200, `AUTH OK (${veiculo.id})`);
      return;
    }

    enviarJson(res, 404, { erro: 'Endpoint de API não encontrado.' });
    registrarLog(req, 404);
    return;
  }

  // Arquivos estáticos do cliente Web
  if (req.method === 'GET') {
    const status = servirArquivoEstatico(rota, res);
    registrarLog(req, status);
    return;
  }

  enviarJson(res, 405, { erro: 'Método não permitido.' });
  registrarLog(req, 405);
}

if (require.main === module) {
  const { key, cert, geradoAgora } = obterCertificadoTLS();

  const server = https.createServer(
    {
      key,
      cert,
      minVersion: 'TLSv1.2',
    },
    tratarRequisicao
  );

  server.listen(PORT, HOST, () => {
    console.log('==============================================================');
    console.log('  MOBIUS MOTORSPORTS — Servidor de Consulta Técnica (HTTPS)');
    console.log('==============================================================');
    console.log(`  URL do Cliente Web : https://${HOST}:${PORT}`);
    console.log(`  Protocolo          : HTTPS (TLS >= 1.2)`);
    console.log(`  Autenticação API   : Token assinado HMAC-SHA256`);
    console.log(
      `  Certificado X.509  : ${geradoAgora ? 'Gerado automaticamente em certs/' : 'Carregado de certs/'}`
    );
    console.log(`  Veículos no catálogo: ${catalogo.veiculos.length}`);
    console.log('--------------------------------------------------------------');
    console.log('  Obs.: Como o certificado é autoassinado para ambiente local,');
    console.log('  o navegador exibirá um aviso — clique em Avançado > Prosseguir.');
    console.log('==============================================================');
  });
}

module.exports = { tratarRequisicao };
