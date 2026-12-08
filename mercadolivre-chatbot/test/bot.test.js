import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Bot } from '../src/bot.js';
import { Store } from '../src/store.js';
import { carregarConfig } from '../src/config.js';
import { encontrarOpcoes } from '../src/marcas.js';
import { FakeML, pedido } from './fake-ml.js';

const H = 3_600_000;
const silencioso = { info() {}, warn() {}, error() {} };

function montar(pedidos, inicio = new Date('2026-12-08T13:00:00Z')) {
  const relogio = { t: inicio };
  const ml = new FakeML(pedidos);
  const config = { ...carregarConfig({}), nomeLoja: 'Loja Teste', prazoHoras: 9 };
  const bot = new Bot({ ml, store: new Store(null), config, log: silencioso, agora: () => relogio.t });
  return { ml, bot, relogio, store: bot.store };
}

test('produto comum recebe só agradecimento', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot, store } = montar({ 1: pedido({ id: 1, titulo: 'Caneca de Cerâmica', criado: t }) });
  await bot.processarPedido(1);
  assert.equal(ml.enviadas.length, 1);
  assert.match(ml.enviadas[0].texto, /Maria/);
  assert.match(ml.enviadas[0].texto, /Caneca de Cerâmica/);
  assert.doesNotMatch(ml.enviadas[0].texto, /marca/);
  assert.equal(store.get('1').status, 'agradecido');
});

test('tampa de barril pede a marca com aviso de 9h, em uma única mensagem', async () => {
  const t = new Date('2026-12-08T13:00:00Z'); // 10:00 em Brasília
  const { ml, bot, store } = montar({ 1: pedido({ id: 1, titulo: 'Quadro Tampa De Barril Decorativo', criado: t }) });
  await bot.processarPedido(1);
  assert.equal(ml.enviadas.length, 1);
  const txt = ml.enviadas[0].texto;
  assert.match(txt, /Bom dia/);
  assert.match(txt, /marca desejada/);
  assert.match(txt, /9h/);
  assert.match(txt, /19:00 de 08\/12/);
  assert.equal(store.get('1').status, 'aguardando_escolha');
});

test('notificação repetida não duplica mensagem', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot } = montar({ 1: pedido({ id: 1, titulo: 'Caneca', criado: t }) });
  await Promise.all([bot.processarPedido(1), bot.processarPedido(1)]);
  await bot.processarPedido(1);
  assert.equal(ml.enviadas.length, 1);
});

test('comprador responde a marca e recebe confirmação', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot, store, relogio } = montar({ 1: pedido({ id: 1, titulo: 'Quadro Tampa Barril', criado: t }) });
  await bot.processarPedido(1);
  relogio.t = new Date(t.getTime() + H);
  ml.responder('1', 999, 'Oi! Quero a do jack daniels por favor', relogio.t);
  await bot.rodada();
  assert.equal(store.get('1').status, 'escolha_recebida');
  assert.deepEqual(store.get('1').escolhidas, ["Jack Daniel's"]);
  assert.match(ml.enviadas.at(-1).texto, /Anotamos sua escolha: Jack Daniel's/);
  // depois do prazo nada mais é enviado
  relogio.t = new Date(t.getTime() + 10 * H);
  const n = ml.enviadas.length;
  await bot.rodada();
  assert.equal(ml.enviadas.length, n);
});

test('várias unidades: escolha parcial e depois completa', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot, store, relogio } = montar({ 1: pedido({ id: 1, titulo: 'Quadro Tampa Barril', quantidade: 3, criado: t }) });
  await bot.processarPedido(1);
  relogio.t = new Date(t.getTime() + H);
  ml.responder('1', 999, '2 chivas', relogio.t);
  await bot.rodada();
  assert.match(ml.enviadas.at(-1).texto, /falta 1 escolha/);
  relogio.t = new Date(t.getTime() + 2 * H);
  ml.responder('1', 999, 'e uma heineken', relogio.t);
  await bot.rodada();
  assert.equal(store.get('1').status, 'escolha_recebida');
  assert.match(ml.enviadas.at(-1).texto, /2x Chivas Regal e Heineken/);
});

test('resposta sem marca reconhecível pede de novo (no máximo 2 vezes)', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot, relogio } = montar({ 1: pedido({ id: 1, titulo: 'Quadro Tampa Barril', criado: t }) });
  await bot.processarPedido(1);
  for (let i = 1; i <= 3; i++) {
    relogio.t = new Date(t.getTime() + i * H);
    ml.responder('1', 999, 'qualquer uma bonita', relogio.t);
    await bot.rodada();
  }
  assert.equal(ml.enviadas.filter((m) => /não conseguimos identificar/.test(m.texto)).length, 2);
});

test('sem resposta em 9h o pedido é finalizado com aviso', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot, store, relogio } = montar({ 1: pedido({ id: 1, titulo: 'Quadro Tampa Barril', criado: t }) });
  await bot.processarPedido(1);
  relogio.t = new Date(t.getTime() + 8.9 * H);
  await bot.rodada();
  assert.equal(store.get('1').status, 'aguardando_escolha');
  relogio.t = new Date(t.getTime() + 9 * H);
  await bot.rodada();
  assert.equal(store.get('1').status, 'finalizado_sem_resposta');
  assert.match(ml.enviadas.at(-1).texto, /prazo de 9h, seu pedido foi finalizado/);
});

test('pedido antigo é ignorado', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot, relogio } = montar({ 1: pedido({ id: 1, titulo: 'Caneca', criado: t }) });
  relogio.t = new Date(t.getTime() + 48 * H);
  assert.deepEqual(await bot.processarPedido(1), { ignorado: 'pedido antigo' });
  assert.equal(ml.enviadas.length, 0);
});

test('carrinho com tampa e outro produto agradece os dois e pede só a marca da tampa', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const a = pedido({ id: 1, pack_id: 50, titulo: 'Quadro Tampa Barril', criado: t });
  const b = pedido({ id: 2, pack_id: 50, titulo: 'Caneca', criado: t, itemId: 'MLB2' });
  const { ml, bot, store } = montar({ 1: a, 2: b });
  await bot.processarPedido(1);
  await bot.processarPedido(2);
  assert.equal(ml.enviadas.length, 1);
  assert.match(ml.enviadas[0].texto, /Quadro Tampa de Barril e Caneca/);
  assert.equal(store.get('50').status, 'aguardando_escolha');
});

test('reconhecimento de marcas', () => {
  const opcoes = carregarConfig({}).regras[0].opcoes;
  assert.deepEqual(encontrarOpcoes('JOHNNIE walker e Coca Cola', opcoes), ['Johnnie Walker', 'Coca-Cola']);
  assert.deepEqual(encontrarOpcoes('quero jack daniels', opcoes), ["Jack Daniel's"]);
  assert.deepEqual(encontrarOpcoes('obrigada!', opcoes), []);
});

test('resposta pelo número da foto', () => {
  const opcoes = carregarConfig({}).regras[0].opcoes; // 1 Jack, 2 Johnnie, 3 Chivas, 5 Old Parr, 8 Coca-Cola
  assert.deepEqual(encontrarOpcoes('quero a número 3', opcoes), ['Chivas Regal']);
  assert.deepEqual(encontrarOpcoes('nº 5', opcoes), ['Old Parr']);
  assert.deepEqual(encontrarOpcoes('5', opcoes), ['Old Parr']);
  assert.deepEqual(encontrarOpcoes('foto 1 e foto 8', opcoes), ["Jack Daniel's", 'Coca-Cola']);
  assert.deepEqual(encontrarOpcoes('2 da 3', opcoes), ['Chivas Regal', 'Chivas Regal']);
  assert.deepEqual(encontrarOpcoes('2 chivas e a 1', opcoes), ['Chivas Regal', 'Chivas Regal', "Jack Daniel's"]);
  // números que não são de foto
  assert.deepEqual(encontrarOpcoes('chego às 19:00, paguei R$ 50,00', opcoes), []);
  assert.deepEqual(encontrarOpcoes('a 99', opcoes), []);
});

test('pedido avisa que pode responder pelo número e aceita a resposta', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const { ml, bot, store, relogio } = montar({ 1: pedido({ id: 1, titulo: 'Quadro Tampa Barril', criado: t }) });
  await bot.processarPedido(1);
  assert.match(ml.enviadas[0].texto, /Vale o nome ou o número da foto do anúncio/);
  relogio.t = new Date(t.getTime() + H);
  ml.responder('1', 999, 'Boa tarde, quero o modelo 4', relogio.t);
  await bot.rodada();
  assert.deepEqual(store.get('1').escolhidas, ['Jim Beam']);
});

test('carrinho com 3 tampas e outro produto ainda cabe em uma mensagem', async () => {
  const t = new Date('2026-12-08T13:00:00Z');
  const a = pedido({ id: 1, pack_id: 5, titulo: 'Quadro Tampa Barril', quantidade: 3, criado: t });
  const b = pedido({ id: 2, pack_id: 5, titulo: 'Caneca Personalizada Grande Porcelana', criado: t, itemId: 'MLB2' });
  const { ml, bot } = montar({ 1: a, 2: b });
  await bot.processarPedido(1);
  assert.equal(ml.enviadas.length, 1);
  assert.match(ml.enviadas[0].texto, /3 unidades/);
});
