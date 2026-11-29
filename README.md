# Mobius Remap Consulta — Projeto Integrador III-A

Aplicação **cliente-servidor** com mecanismos de **segurança da informação** desenvolvida para atender uma necessidade real da **Mobius Motorsports** (Goiânia - GO), especializada em reprogramação de ECU & TCU e projetos automotivos customizados.

> **Instituição de Ensino:** Pontifícia Universidade Católica de Goiás (PUC Goiás) — Análise e Desenvolvimento de Sistemas  
> **Disciplina:** Projeto Integrador III-A (Sistemas de Computação e Segurança da Informação)

---

## Problema Identificado

No atendimento diário da Mobius Motorsports, clientes consultam com frequência quais veículos são compatíveis com reprogramação de ECU/TCU, os ganhos estimados de potência (cv) e torque (kgfm) por Stage, pré-requisitos técnicos e tempo médio de serviço. Sem uma ferramenta centralizada, essas consultas dependem de verificação manual repetitiva.

## Solução Desenvolvida

Uma aplicação web leve com **arquitetura cliente-servidor** rodando localmente sobre **HTTPS (TLS 1.2+)**, sem necessidade de banco de dados externo:

- **Servidor (`server/`):**
  - Carrega o catálogo técnico em JSON (`data/catalogo.json`), contendo apenas informações técnicas públicas (sem exposição de dados sensíveis ou pessoais de clientes).
  - Expõe endpoints REST seguros sobre **HTTPS/TLS** com certificado X.509 (RSA 2048 bits) gerado automaticamente na primeira execução.
  - Processa filtros de consulta por marca, modelo, motorização, central e tipo de serviço (ECU / TCU), calculando ganhos absolutos e percentuais no servidor.
- **Cliente (`client/`):**
  - Interface web responsiva (HTML, CSS e JavaScript puro) com a identidade visual da Mobius Motorsports.
  - Autentica-se via token assinado e realiza consultas assíncronas (`fetch`) ao servidor HTTPS.
  - Exibe status da conexão segura em tempo real e inclui botão para demonstrar o bloqueio (`HTTP 401`) de requisições sem token.

---

## Mecanismos de Segurança Implementados

1. **Criptografia em trânsito (HTTPS / TLS ≥ 1.2):** módulo nativo `node:https` com certificado X.509 autoassinado (`selfsigned`), protegendo os dados trafegados entre cliente e servidor contra interceptação em texto claro.
2. **Autenticação por Token Assinado (HMAC-SHA256):** o cliente solicita um token temporário (`POST /api/auth/token`) assinado com `node:crypto` e o envia no cabeçalho `Authorization: Bearer <token>`. A validação utiliza comparação em tempo constante (`crypto.timingSafeEqual`) para evitar *timing attacks*.
3. **Cabeçalhos de Segurança HTTP:** `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy` e `Content-Security-Policy`.
4. **Rate Limiting e Sanitização:** controle de limite de requisições por IP (`HTTP 429`) e sanitização de parâmetros de busca, além de proteção contra *Path Traversal* ao servir arquivos estáticos.
5. **Privacidade / Minimização de Dados:** nenhum dado pessoal ou sensível de clientes (CPF, telefone, placas, financeiro) é armazenado ou exposto.

---

## Estrutura do Projeto

```text
mobius-remap-consulta/
├── client/
│   ├── index.html        # Interface web de consulta
│   ├── styles.css        # Estilo (identidade visual Mobius)
│   └── app.js            # Lógica do cliente (HTTPS + Bearer Token)
├── data/
│   └── catalogo.json     # Catálogo técnico de veículos, serviços e checklist
├── server/
│   ├── server.js         # Servidor HTTPS e rotas da API
│   ├── tls.js            # Geração/carregamento do certificado X.509
│   └── security.js       # Token HMAC-SHA256, rate limit e headers de segurança
├── package.json
└── README.md
```

---

## Como Executar Localmente

### Pré-requisitos
- **Node.js** v18 ou superior (testado em Node v22).

### Passos
1. Instale as dependências:
   ```bash
   npm install
   ```
2. Inicie o servidor HTTPS:
   ```bash
   npm start
   ```
3. Acesse no navegador:
   ```text
   https://127.0.0.1:3443
   ```
   > **Nota:** como o certificado TLS é autoassinado para uso local, o navegador exibirá um aviso de certificado não reconhecido por autoridade certificadora. Clique em **Avançado → Prosseguir para 127.0.0.1 (não seguro)** para abrir o cliente.

---

## Deploy na Vercel (Opcional)

O projeto também conta com adaptador *serverless* (`api/index.js` e `vercel.json`) para publicação direta na Vercel:

1. Importe o repositório `mobius-remap-consulta` na Vercel.
2. Em **Settings → Environment Variables**, adicione `MOBIUS_SECRET` com uma string aleatória forte (usada para assinar os tokens HMAC-SHA256).
3. Faça o deploy — os arquivos estáticos de `client/` são servidos na raiz e as rotas `/api/*` são processadas pela função *serverless* em `api/index.js` sobre HTTPS.

---

## Principais Endpoints da API

| Método | Rota | Autenticação | Descrição |
| --- | --- | --- | --- |
| `POST` | `/api/auth/token` | Pública | Emite token de sessão assinado com HMAC-SHA256 |
| `GET` | `/api/status` | Bearer Token | Retorna status do servidor, protocolo TLS e resumo |
| `GET` | `/api/instituicao` | Bearer Token | Dados públicos da Mobius Motorsports e marcas disponíveis |
| `GET` | `/api/veiculos` | Bearer Token | Consulta veículos (`?busca=`, `?marca=`, `?servico=`) |
| `GET` | `/api/veiculos/:id` | Bearer Token | Retorna ficha técnica completa de um veículo |
| `GET` | `/api/servicos` | Bearer Token | Lista serviços (Remap ECU, Remap TCU, Projetos Customizados) |
| `GET` | `/api/checklist` | Bearer Token | Lista checklist técnico pré-remap |
