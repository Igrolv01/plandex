import { regraDoItem, encontrarOpcoes, descreverOpcoes } from './marcas.js';
import * as M from './mensagens.js';

const HORA = 3_600_000;
const MAX_NAO_ENTENDI = 2;

/**
 * Status de cada pedido no estado salvo:
 *  - agradecido             → só agradecimento (produto sem escolha)
 *  - aguardando_escolha     → perguntamos a marca e esperamos a resposta
 *  - escolha_recebida       → comprador respondeu, pedido liberado
 *  - finalizado_sem_resposta→ prazo venceu, segue com a opção padrão
 *  - precisa_atencao        → o bot não conseguiu resolver sozinho
 */
export class Bot {
  constructor({ ml, store, config, log = console, agora = () => new Date() }) {
    Object.assign(this, { ml, store, config, log, agora });
    this.ocupado = new Set();
  }

  /** Chamado quando chega a notificação de um pedido (tópico orders_v2). */
  async processarPedido(orderId) {
    const pedido = await this.ml.getPedido(orderId);
    if (pedido.status !== 'paid') return { ignorado: `status ${pedido.status}` };

    const packId = String(pedido.pack_id || pedido.id);
    if (this.store.get(packId) || this.ocupado.has(packId)) return { ignorado: 'já processado' };
    this.ocupado.add(packId);
    try {
      return await this.#novoPedido(packId, pedido);
    } finally {
      this.ocupado.delete(packId);
    }
  }

  async #novoPedido(packId, pedido) {
    const agora = this.agora();
    const criadoEm = new Date(pedido.date_created || agora);
    const idadeMax = (this.config.idadeMaximaHoras ?? 24) * HORA;
    if (agora - criadoEm > idadeMax) return { ignorado: 'pedido antigo' };

    // Um carrinho (pack) pode ter vários pedidos: juntamos todos os itens.
    let pedidos = [pedido];
    if (pedido.pack_id) {
      const pack = await this.ml.getPack(pedido.pack_id);
      const outros = (pack.orders || []).map((o) => o.id).filter((id) => id !== pedido.id);
      pedidos = pedidos.concat(await Promise.all(outros.map((id) => this.ml.getPedido(id))));
    }

    const itens = pedidos.flatMap((p) => p.order_items || []);
    const comprador = pedido.buyer || {};
    const nome = M.primeiroNome(comprador.first_name);
    const loja = this.config.nomeLoja;
    const prazo = new Date(criadoEm.getTime() + this.config.prazoHoras * HORA);

    const escolhas = [];
    for (const { item, quantity } of itens) {
      const regra = regraDoItem(item, this.config.regras);
      if (!regra?.requer_escolha) continue;
      escolhas.push({
        titulo: item.title,
        rotulo: regra.nome || M.resumirTitulo(item.title, 35),
        quantidade: quantity || 1,
        oQue: regra.o_que_escolher || 'opção',
        opcoes: descreverOpcoes(regra.opcoes),
        temNumero: regra.opcoes.some((o) => o.numero != null),
        opcoesCompletas: regra.opcoes,
        padrao: regra.opcao_padrao_sem_resposta || 'a opção disponível em estoque',
      });
    }

    // Nome amigável do produto: o nome da regra (ex.: "Quadro Tampa de Barril")
    // ou o título do anúncio resumido.
    const produtos = itens.map((i) => regraDoItem(i.item, this.config.regras)?.nome || i.item.title);
    const dadosObrigado = { nome, produtos, loja, seed: Number(String(pedido.id).slice(-4)), data: agora };
    const obrigado = M.agradecimento(dadosObrigado);

    const estado = {
      orderIds: pedidos.map((p) => p.id),
      buyerId: comprador.id,
      nome,
      criadoEm: criadoEm.toISOString(),
      escolhas,
      escolhidas: [],
      lidoAte: agora.toISOString(),
      naoEntendi: 0,
    };

    let mensagens;
    if (escolhas.length === 0) {
      estado.status = 'agradecido';
      mensagens = M.montarMensagens([obrigado, M.assinatura(loja)]);
    } else if (agora >= prazo) {
      estado.status = 'precisa_atencao';
      estado.motivo = 'pedido chegou ao bot depois do prazo de escolha';
      mensagens = M.montarMensagens([obrigado, M.assinatura(loja)]);
    } else {
      estado.status = 'aguardando_escolha';
      estado.prazo = prazo.toISOString();
      // O ideal é caber tudo em UMA mensagem (o guia de ações do Mercado Livre
      // pode limitar quantas mensagens o vendedor manda antes da resposta).
      // Tentamos versões cada vez mais enxutas; se nada couber, divide.
      const curto = M.agradecimento({ ...dadosObrigado, curto: true });
      const citarProduto = produtos.length > 1;
      const e = M.pedidoDeEscolha({ escolhas, prazo, prazoHoras: this.config.prazoHoras, citarProduto });
      const e2 = M.pedidoDeEscolha({ escolhas, prazo, prazoHoras: this.config.prazoHoras, citarProduto: false });
      const tentativas = [
        [obrigado, e.pedido, e.opcoes, e.aviso],
        [curto, e.pedido, e.opcoes, e.aviso],
        [curto, e.pedidoSemLista, e.aviso],
        [curto, e2.pedidoSemLista, e2.aviso],
        [M.agradecimento({ ...dadosObrigado, curto: 'minimo' }), e2.pedidoSemLista, e2.aviso],
      ];
      mensagens = tentativas.map((t) => M.montarMensagens(t)).find((m) => m.length === 1);
      mensagens ||= M.montarMensagens([obrigado, e.pedido, e.aviso, e.opcoes]);
    }

    // Grava antes de enviar: se a notificação chegar de novo, não duplica.
    this.store.set(packId, estado);
    await this.#enviar(packId, estado, mensagens, true);
    this.log.info(`Pedido ${packId}: ${estado.status} (${mensagens.length} mensagem(ns))`);
    return { packId, status: estado.status, mensagens };
  }

  async #enviar(packId, estado, mensagens, primeira = false) {
    for (const [i, texto] of mensagens.entries()) {
      try {
        await this.ml.enviarMensagem({ packId, buyerId: estado.buyerId, texto, primeira: primeira && i === 0 });
      } catch (e) {
        this.log.error(`Falha ao enviar mensagem ${i + 1}/${mensagens.length} do pack ${packId}: ${e.message}`);
        if (i === 0) {
          estado.status = 'precisa_atencao';
          estado.motivo = `não foi possível enviar a mensagem: ${e.message}`;
          this.store.set(packId, estado);
        }
        return false;
      }
    }
    return true;
  }

  /** Lê as respostas do comprador para um pedido que aguarda escolha. */
  async verificarRespostas(packId) {
    const estado = this.store.get(packId);
    if (estado?.status !== 'aguardando_escolha') return;

    const msgs = await this.ml.getMensagens(packId);
    const lidoAte = new Date(estado.lidoAte);
    const novas = msgs
      .filter((m) => String(m.from?.user_id) === String(estado.buyerId))
      .map((m) => ({ texto: m.text || '', data: new Date(m.message_date?.created || m.date_created || 0) }))
      .filter((m) => m.data > lidoAte)
      .sort((a, b) => a.data - b.data);
    if (novas.length === 0) return;

    estado.lidoAte = novas.at(-1).data.toISOString();
    const antes = estado.escolhidas.length;
    for (const m of novas) this.#registrarEscolhas(estado, m.texto);

    const total = estado.escolhas.reduce((s, e) => s + e.quantidade, 0);
    const loja = this.config.nomeLoja;
    let resposta;
    if (estado.escolhidas.length >= total) {
      estado.status = 'escolha_recebida';
      resposta = M.confirmacao({ nome: estado.nome, escolhidas: resumirEscolhidas(estado.escolhidas), loja });
      this.log.info(`Pedido ${packId}: escolha recebida → ${estado.escolhidas.join(', ')}`);
    } else if (estado.escolhidas.length > antes) {
      resposta = M.escolhaParcial({
        escolhidas: resumirEscolhidas(estado.escolhidas),
        faltam: total - estado.escolhidas.length,
      });
    } else if (estado.naoEntendi < MAX_NAO_ENTENDI) {
      estado.naoEntendi++;
      resposta = M.naoEntendi({
        opcoes: [...new Set(estado.escolhas.flatMap((e) => e.opcoes))],
        temNumero: estado.escolhas.some((e) => e.temNumero),
      });
    } else {
      this.log.warn(`Pedido ${packId}: comprador respondeu mas o bot não entendeu. Responda manualmente.`);
    }
    this.store.set(packId, estado);
    if (resposta) await this.#enviar(packId, estado, M.montarMensagens([resposta]));
  }

  #registrarEscolhas(estado, texto) {
    // Preenche as unidades na ordem dos itens, só com opções válidas para cada item.
    let ja = estado.escolhidas.length;
    let inicio = 0;
    for (const e of estado.escolhas) {
      const fim = inicio + e.quantidade;
      if (ja < fim) {
        const achadas = encontrarOpcoes(texto, e.opcoesCompletas);
        for (const nome of achadas) {
          if (ja >= fim) break;
          estado.escolhidas.push(nome);
          ja++;
        }
      }
      inicio = fim;
    }
  }

  /** Lê respostas de todos os pedidos pendentes e encerra os que passaram do prazo. */
  async rodada() {
    for (const { packId } of this.store.aguardandoEscolha()) {
      try {
        await this.verificarRespostas(packId);
        const estado = this.store.get(packId);
        if (estado.status === 'aguardando_escolha' && this.agora() >= new Date(estado.prazo)) {
          await this.#encerrarPrazo(packId, estado);
        }
      } catch (e) {
        this.log.error(`Erro ao verificar pack ${packId}: ${e.message}`);
      }
    }
  }

  async #encerrarPrazo(packId, estado) {
    estado.status = 'finalizado_sem_resposta';
    this.store.set(packId, estado);
    const padrao = estado.escolhas[0].padrao;
    const texto = M.prazoEncerrado({ nome: estado.nome, prazoHoras: this.config.prazoHoras, padrao, loja: this.config.nomeLoja });
    await this.#enviar(packId, estado, M.montarMensagens([texto]));
    this.log.warn(
      `Pedido ${packId}: prazo de ${this.config.prazoHoras}h vencido sem escolha` +
        (estado.escolhidas.length ? ` (parcial: ${estado.escolhidas.join(', ')})` : '') +
        `. Enviar com ${padrao}.`,
    );
  }
}

function resumirEscolhidas(lista) {
  const cont = new Map();
  for (const n of lista) cont.set(n, (cont.get(n) || 0) + 1);
  return [...cont].map(([n, q]) => (q > 1 ? `${q}x ${n}` : n));
}
