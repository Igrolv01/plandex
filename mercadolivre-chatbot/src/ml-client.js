// Cliente mínimo da API do Mercado Livre (usa o fetch nativo do Node).
const API = 'https://api.mercadolibre.com';

export class MercadoLivreClient {
  constructor({ clientId, clientSecret, refreshToken, sellerId, modoTeste = false, log = console, aoRenovarToken }) {
    Object.assign(this, { clientId, clientSecret, refreshToken, sellerId, modoTeste, log, aoRenovarToken });
    this.accessToken = null;
    this.expiraEm = 0;
  }

  async token() {
    if (this.accessToken && Date.now() < this.expiraEm - 60_000) return this.accessToken;
    const res = await fetch(`${API}/oauth/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: this.refreshToken,
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(`Falha ao renovar token: ${res.status} ${JSON.stringify(json)}`);
    this.accessToken = json.access_token;
    // O Mercado Livre troca o refresh token a cada renovação.
    // Guardamos o novo para não perder o acesso depois de reiniciar.
    if (json.refresh_token && json.refresh_token !== this.refreshToken) {
      this.refreshToken = json.refresh_token;
      this.aoRenovarToken?.(json.refresh_token);
    }
    this.expiraEm = Date.now() + json.expires_in * 1000;
    return this.accessToken;
  }

  async req(metodo, caminho, corpo) {
    const res = await fetch(API + caminho, {
      method: metodo,
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
    const texto = await res.text();
    const json = texto ? JSON.parse(texto) : null;
    if (!res.ok) {
      const err = new Error(`${metodo} ${caminho} -> ${res.status}: ${texto}`);
      err.status = res.status;
      err.corpo = json;
      throw err;
    }
    return json;
  }

  getPedido(orderId) {
    return this.req('GET', `/orders/${orderId}`);
  }

  getPack(packId) {
    return this.req('GET', `/packs/${packId}`);
  }

  async getMensagens(packId) {
    const r = await this.req(
      'GET',
      `/messages/packs/${packId}/sellers/${this.sellerId}?tag=post_sale&mark_as_read=false&limit=50`,
    );
    return r?.messages || [];
  }

  /**
   * Envia uma mensagem pós-venda. Se o Mercado Livre ainda não liberou a
   * conversa (pedidos com Mercado Envios exigem que o vendedor comece pelo
   * "guia de ações"), usa a opção OTHER do guia, que aceita texto livre.
   */
  async enviarMensagem({ packId, buyerId, texto, primeira = false }) {
    if (this.modoTeste) {
      this.log.info(`[MODO TESTE] mensagem para pack ${packId}:\n  ${texto}`);
      return { modoTeste: true };
    }
    try {
      return await this.req('POST', `/messages/packs/${packId}/sellers/${this.sellerId}?tag=post_sale`, {
        from: { user_id: this.sellerId },
        to: { user_id: buyerId },
        text: texto,
      });
    } catch (e) {
      if (!primeira || ![400, 403].includes(e.status)) throw e;
      this.log.info(`Conversa ${packId} fechada, enviando pelo guia de ações (OTHER).`);
      return this.req('POST', `/messages/action_guide/packs/${packId}/option`, {
        option_id: 'OTHER',
        text: texto,
      });
    }
  }
}
