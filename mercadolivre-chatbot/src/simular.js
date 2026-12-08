// Mostra no terminal as mensagens que o bot mandaria, sem acessar o Mercado Livre.
// Uso: npm run simular -- "Título do anúncio" [quantidade] ["resposta do comprador"]
import { carregarConfig } from './config.js';
import { Store } from './store.js';
import { Bot } from './bot.js';
import { FakeML, pedido } from '../test/fake-ml.js';

const [titulo = 'Quadro Tampa De Barril Decorativo Madeira 40cm', qtd = '1', resposta] = process.argv.slice(2);
const config = carregarConfig();
let agora = new Date();
const ml = new FakeML({ 1: pedido({ id: 1, titulo, quantidade: Number(qtd), criado: agora }) });
const bot = new Bot({ ml, store: new Store(null), config, log: { info() {}, warn: console.log, error: console.error }, agora: () => agora });

const mostrar = (titulo) => {
  console.log(`\n=== ${titulo} ===`);
  for (const m of ml.enviadas.splice(0)) console.log(`[${m.texto.length} caracteres]\n${m.texto}\n`);
};

await bot.processarPedido(1);
mostrar('Mensagem após a compra');
if (resposta) {
  agora = new Date(agora.getTime() + 30 * 60_000);
  ml.responder('1', 999, resposta, agora);
  await bot.rodada();
  mostrar(`Comprador respondeu: "${resposta}"`);
}
agora = new Date(agora.getTime() + 10 * 3_600_000);
await bot.rodada();
mostrar('Depois do prazo (se ainda sem escolha)');
