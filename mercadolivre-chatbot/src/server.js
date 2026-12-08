import http from 'node:http';
import { carregarConfig } from './config.js';
import { Store } from './store.js';
import { MercadoLivreClient } from './ml-client.js';
import { Bot } from './bot.js';

const config = carregarConfig();
const store = new Store(config.arquivoEstado);
const log = {
  info: (...a) => console.log(new Date().toISOString(), ...a),
  warn: (...a) => console.warn(new Date().toISOString(), 'ATENÇÃO', ...a),
  error: (...a) => console.error(new Date().toISOString(), 'ERRO', ...a),
};

for (const chave of ['clientId', 'clientSecret', 'refreshToken', 'sellerId']) {
  if (!config[chave] && !(chave === 'refreshToken' && store.refreshToken)) {
    console.error(`Configuração faltando: ${chave}. Veja o arquivo .env.example.`);
    process.exit(1);
  }
}

const ml = new MercadoLivreClient({
  ...config,
  refreshToken: store.refreshToken || config.refreshToken,
  log,
  aoRenovarToken: (rt) => (store.refreshToken = rt),
});
const bot = new Bot({ ml, store, config, log });

async function tratarNotificacao(n) {
  const id = String(n.resource || '').split('/').filter(Boolean).pop();
  if (n.topic === 'orders_v2' || n.topic === 'orders') {
    const r = await bot.processarPedido(id);
    if (r?.ignorado) log.info(`Pedido ${id} ignorado: ${r.ignorado}`);
  } else if (n.topic === 'messages') {
    await bot.rodada();
  }
}

const servidor = http.createServer((req, res) => {
  if (req.method === 'GET' && req.url === '/saude') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, aguardando: store.aguardandoEscolha().length }));
  }
  if (req.method === 'POST' && req.url.startsWith('/notificacoes')) {
    let corpo = '';
    req.on('data', (c) => (corpo += c));
    req.on('end', () => {
      // O Mercado Livre exige resposta rápida (200); o trabalho é feito depois.
      res.writeHead(200).end();
      let n;
      try {
        n = JSON.parse(corpo);
      } catch {
        return log.warn('Notificação com JSON inválido ignorada');
      }
      if (String(n.user_id) !== String(config.sellerId)) return;
      tratarNotificacao(n).catch((e) => log.error(`Notificação ${n.topic} ${n.resource}: ${e.message}`));
    });
    return;
  }
  res.writeHead(404).end();
});

servidor.listen(config.porta, () => {
  log.info(`Chatbot no ar na porta ${config.porta}${config.modoTeste ? ' (MODO TESTE: nada é enviado)' : ''}`);
  log.info(`Configure a URL de notificações do app como https://SEU-DOMINIO/notificacoes (tópicos: orders_v2 e messages)`);
});

// Verificação periódica: lê respostas e encerra pedidos com prazo vencido.
setInterval(() => bot.rodada().catch((e) => log.error(e.message)), config.intervaloMin * 60_000);
bot.rodada().catch((e) => log.error(e.message));
