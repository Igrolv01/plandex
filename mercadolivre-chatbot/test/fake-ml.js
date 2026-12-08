// Mercado Livre falso, para testes e simulação.
export class FakeML {
  constructor(pedidos = {}) {
    this.pedidos = pedidos;
    this.enviadas = [];
    this.mensagens = {};
  }
  async getPedido(id) {
    const p = this.pedidos[id];
    if (!p) throw new Error('pedido não encontrado');
    return p;
  }
  async getPack(id) {
    return { orders: Object.values(this.pedidos).filter((p) => String(p.pack_id) === String(id)).map((p) => ({ id: p.id })) };
  }
  async getMensagens(packId) {
    return this.mensagens[packId] || [];
  }
  async enviarMensagem({ packId, texto }) {
    if (texto.length > 350) throw new Error('mensagem com mais de 350 caracteres');
    this.enviadas.push({ packId, texto });
  }
  responder(packId, buyerId, texto, data) {
    (this.mensagens[packId] ||= []).push({ from: { user_id: buyerId }, text: texto, message_date: { created: data.toISOString() } });
  }
}

export function pedido({ id, titulo, quantidade = 1, criado, pack_id = null, nome = 'MARIA SILVA', itemId = 'MLB1' }) {
  return {
    id,
    pack_id,
    status: 'paid',
    date_created: criado.toISOString(),
    buyer: { id: 999, first_name: nome, nickname: 'MARIA123' },
    order_items: [{ item: { id: itemId, title: titulo }, quantity: quantidade }],
  };
}
