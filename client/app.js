const estado = {
  token: null,
  expiraEm: null,
};

const elStatus = document.getElementById('badge-status');
const elTls = document.getElementById('badge-tls');
const elAuth = document.getElementById('badge-auth');
const elLatency = document.getElementById('badge-latency');
const elGridVeiculos = document.getElementById('grid-veiculos');
const elContador = document.getElementById('contador-resultados');
const elSelectMarca = document.getElementById('select-marca');
const elSelectServico = document.getElementById('select-servico');
const elInputBusca = document.getElementById('input-busca');
const elGridServicos = document.getElementById('grid-servicos');
const elListaChecklist = document.getElementById('lista-checklist');
const elInstituicaoInfo = document.getElementById('instituicao-info');

const elModalOverlay = document.getElementById('modal-overlay');
const elModalMarca = document.getElementById('modal-marca');
const elModalTitulo = document.getElementById('modal-titulo');
const elModalCorpo = document.getElementById('modal-corpo');

function criarEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

async function autenticarSessao() {
  const resp = await fetch('/api/auth/token', { method: 'POST' });
  if (!resp.ok) {
    throw new Error('Falha ao obter token de sessão.');
  }
  const dados = await resp.json();
  estado.token = dados.token;
  estado.expiraEm = dados.expiraEm;
  elAuth.textContent = `Autenticação: ${dados.algoritmo}`;
}

async function apiGet(caminho) {
  if (!estado.token) {
    await autenticarSessao();
  }

  const inicio = performance.now();
  const resp = await fetch(caminho, {
    headers: {
      Authorization: `Bearer ${estado.token}`,
    },
  });
  const ms = Math.max(1, Math.round(performance.now() - inicio));
  elLatency.textContent = `Latência: ${ms} ms`;

  if (resp.status === 401) {
    await autenticarSessao();
    return apiGet(caminho);
  }

  if (!resp.ok) {
    const err = await resp.json().catch(() => ({ erro: 'Erro na requisição' }));
    throw new Error(err.erro || 'Erro ao consultar o servidor.');
  }

  return resp.json();
}

async function carregarStatusEInstituicao() {
  const [status, inst] = await Promise.all([
    apiGet('/api/status'),
    apiGet('/api/instituicao'),
  ]);

  elStatus.textContent = `Servidor Online (${status.resumo.total_veiculos} veículos)`;
  elStatus.classList.add('badge-ok');
  elTls.textContent = `Protocolo: HTTPS (${status.seguranca.protocolo})`;

  elInstituicaoInfo.textContent = `${inst.instituicao.especialidade} • ${inst.instituicao.cidade} • ${inst.instituicao.horario_atendimento}`;

  inst.marcas.forEach((marca) => {
    const opt = document.createElement('option');
    opt.value = marca;
    opt.textContent = marca;
    elSelectMarca.appendChild(opt);
  });
}

function renderizarVeiculos(veiculos) {
  elGridVeiculos.innerHTML = '';

  if (veiculos.length === 0) {
    elContador.textContent = 'Nenhum veículo encontrado para os filtros selecionados.';
    elGridVeiculos.appendChild(
      criarEl('div', 'empty-state', 'Nenhum veículo encontrado. Tente outro termo ou limpe os filtros.')
    );
    return;
  }

  elContador.textContent = `Exibindo ${veiculos.length} ${veiculos.length === 1 ? 'veículo compatível' : 'veículos compatíveis'}`;

  veiculos.forEach((v) => {
    const card = criarEl('article', 'card');

    const top = criarEl('div', 'card-top');
    const titleBox = criarEl('div');
    titleBox.appendChild(criarEl('span', 'card-marca', v.marca));
    titleBox.appendChild(criarEl('h3', 'card-title', v.modelo));
    titleBox.appendChild(criarEl('p', 'card-meta', `${v.motor} • ${v.anos}`));
    top.appendChild(titleBox);

    if (v.suporta_tcu) {
      top.appendChild(criarEl('span', 'pill', 'ECU + TCU'));
    } else {
      top.appendChild(criarEl('span', 'pill', 'ECU'));
    }
    card.appendChild(top);

    const maiorStageEcu = v.stages.reduce(
      (melhor, atual) => (atual.potencia_cv > melhor.potencia_cv ? atual : melhor),
      v.stages[0]
    );

    const metrics = criarEl('div', 'metrics-row');

    const boxCv = criarEl('div');
    boxCv.appendChild(criarEl('span', 'metric-label', 'Potência (Original → Máx.)'));
    boxCv.appendChild(
      criarEl('div', 'metric-value', `${v.potencia_original_cv} → ${maiorStageEcu.potencia_cv} cv`)
    );
    boxCv.appendChild(
      criarEl(
        'span',
        'metric-gain',
        `+${maiorStageEcu.ganho_cv} cv (+${maiorStageEcu.ganho_percentual_cv}%)`
      )
    );

    const boxTorque = criarEl('div');
    boxTorque.appendChild(criarEl('span', 'metric-label', 'Torque (Original → Máx.)'));
    boxTorque.appendChild(
      criarEl(
        'div',
        'metric-value',
        `${v.torque_original_kgfm} → ${maiorStageEcu.torque_kgfm} kgfm`
      )
    );
    boxTorque.appendChild(
      criarEl('span', 'metric-gain', `+${maiorStageEcu.ganho_torque_kgfm} kgfm`)
    );

    metrics.appendChild(boxCv);
    metrics.appendChild(boxTorque);
    card.appendChild(metrics);

    const stagesRow = criarEl('div', 'card-stages');
    v.stages.forEach((st) => {
      stagesRow.appendChild(criarEl('span', 'stage-tag', st.stage));
    });
    card.appendChild(stagesRow);

    const btn = criarEl('button', 'btn-primary card-btn', 'Ver ficha técnica completa');
    btn.type = 'button';
    btn.addEventListener('click', () => abrirFichaTecnica(v.id));
    card.appendChild(btn);

    elGridVeiculos.appendChild(card);
  });
}

function renderizarEstadoInicial() {
  elGridVeiculos.innerHTML = '';
  elContador.textContent =
    'Digite o modelo do seu veículo ou escolha uma marca/serviço acima para iniciar a consulta.';

  const box = criarEl('div', 'empty-state');
  box.appendChild(criarEl('h3', '', 'Pesquise seu veículo para consultar os ganhos de remap'));
  box.appendChild(
    criarEl(
      'p',
      '',
      'As consultas são enviadas em tempo real ao servidor seguro da Mobius Motorsports. Experimente buscar ou escolher um modelo popular abaixo:'
    )
  );

  const sugestoes = ['Jetta', 'Up!', 'HB20', 'Golf GTI', 'BMW 320i', 'Civic', 'Pulse Abarth', 'Hilux'];
  const chips = criarEl('div', 'quick-chips');
  sugestoes.forEach((termo) => {
    const btn = criarEl('button', 'chip-btn', termo);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      elInputBusca.value = termo;
      elSelectMarca.value = '';
      elSelectServico.value = '';
      consultarVeiculos();
    });
    chips.appendChild(btn);
  });

  box.appendChild(chips);
  elGridVeiculos.appendChild(box);
}

async function consultarVeiculos() {
  const busca = elInputBusca.value.trim();
  const marca = elSelectMarca.value;
  const servico = elSelectServico.value;

  if (!busca && !marca && !servico) {
    renderizarEstadoInicial();
    return;
  }

  const params = new URLSearchParams();
  if (busca) params.set('busca', busca);
  if (marca) params.set('marca', marca);
  if (servico) params.set('servico', servico);

  const dados = await apiGet(`/api/veiculos?${params.toString()}`);
  renderizarVeiculos(dados.veiculos);
}

async function abrirFichaTecnica(id) {
  const { veiculo } = await apiGet(`/api/veiculos/${encodeURIComponent(id)}`);
  elModalMarca.textContent = `${veiculo.marca} • ${veiculo.anos}`;
  elModalTitulo.textContent = veiculo.modelo;
  elModalCorpo.innerHTML = '';

  const specGrid = criarEl('div', 'spec-grid');
  const specs = [
    ['Motorização', veiculo.motor],
    ['Combustível', veiculo.combustivel],
    ['Central (ECU)', veiculo.central],
    ['Original', `${veiculo.potencia_original_cv} cv / ${veiculo.torque_original_kgfm} kgfm`],
  ];

  specs.forEach(([label, valor]) => {
    const box = criarEl('div', 'spec-box');
    box.appendChild(criarEl('span', 'metric-label', label));
    box.appendChild(criarEl('strong', '', valor));
    specGrid.appendChild(box);
  });
  elModalCorpo.appendChild(specGrid);

  veiculo.stages.forEach((st) => {
    const bloco = criarEl('div', 'stage-detail');

    const header = criarEl('div', 'stage-detail-header');
    header.appendChild(criarEl('strong', '', `${st.stage} (${st.servico})`));
    header.appendChild(criarEl('span', 'pill', `${st.faixa_valor} • ${st.tempo_estimado}`));
    bloco.appendChild(header);

    const ganhoTexto =
      st.ganho_cv > 0
        ? `Potência: ${st.potencia_cv} cv (+${st.ganho_cv} cv / +${st.ganho_percentual_cv}%) • Torque: ${st.torque_kgfm} kgfm (+${st.ganho_torque_kgfm} kgfm)`
        : 'Calibração focada em velocidade de troca, pressão de embreagem e eliminação de delays da transmissão.';

    bloco.appendChild(criarEl('p', '', ganhoTexto));
    bloco.appendChild(criarEl('p', '', `Pré-requisitos: ${st.requisitos}`));
    elModalCorpo.appendChild(bloco);
  });

  elModalOverlay.classList.remove('hidden');
}

async function carregarServicos() {
  const { servicos } = await apiGet('/api/servicos');
  elGridServicos.innerHTML = '';

  servicos.forEach((s) => {
    const card = criarEl('article', 'card');
    card.appendChild(criarEl('span', 'card-marca', `Tempo médio: ${s.tempo_medio}`));
    card.appendChild(criarEl('h3', 'card-title', s.nome));
    card.appendChild(criarEl('p', 'card-meta', s.resumo));

    const ul = criarEl('ul', 'benefits-list');
    s.beneficios.forEach((b) => ul.appendChild(criarEl('li', '', b)));
    card.appendChild(ul);

    elGridServicos.appendChild(card);
  });
}

async function carregarChecklist() {
  const { checklist } = await apiGet('/api/checklist');
  elListaChecklist.innerHTML = '';

  checklist.forEach((c, idx) => {
    const item = criarEl('article', 'checklist-item');
    item.appendChild(criarEl('h3', '', `${idx + 1}. ${c.item}`));
    item.appendChild(criarEl('p', '', c.descricao));
    elListaChecklist.appendChild(item);
  });
}

function configurarEventos() {
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));

      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      document.getElementById(`tab-${btn.dataset.tab}`).classList.add('active');
    });
  });

  document.getElementById('form-filtros').addEventListener('submit', (e) => {
    e.preventDefault();
    consultarVeiculos();
  });

  elSelectMarca.addEventListener('change', consultarVeiculos);
  elSelectServico.addEventListener('change', consultarVeiculos);

  document.getElementById('btn-limpar').addEventListener('click', () => {
    elInputBusca.value = '';
    elSelectMarca.value = '';
    elSelectServico.value = '';
    renderizarEstadoInicial();
  });

  document.getElementById('btn-fechar-modal').addEventListener('click', () => {
    elModalOverlay.classList.add('hidden');
  });

  elModalOverlay.addEventListener('click', (e) => {
    if (e.target === elModalOverlay) elModalOverlay.classList.add('hidden');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') elModalOverlay.classList.add('hidden');
  });
}

async function iniciar() {
  configurarEventos();
  try {
    await autenticarSessao();
    await carregarStatusEInstituicao();
    renderizarEstadoInicial();
    await Promise.all([carregarServicos(), carregarChecklist()]);
  } catch (err) {
    elStatus.textContent = 'Erro ao conectar ao servidor HTTPS';
    elStatus.classList.remove('badge-ok');
    elStatus.classList.add('badge-err');
    elContador.textContent = err.message;
  }
}

iniciar();
