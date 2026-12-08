import { readFileSync, writeFileSync, mkdirSync, existsSync, renameSync } from 'node:fs';
import path from 'node:path';

/** Guarda o estado de cada pedido num arquivo JSON (sobrevive a reinícios). */
export class Store {
  constructor(arquivo) {
    this.arquivo = arquivo;
    this.dados = { pedidos: {} };
    if (arquivo && existsSync(arquivo)) {
      this.dados = JSON.parse(readFileSync(arquivo, 'utf8'));
    }
  }

  get(packId) {
    return this.dados.pedidos[packId];
  }

  set(packId, valor) {
    this.dados.pedidos[packId] = valor;
    this.salvar();
  }

  get refreshToken() {
    return this.dados.refreshToken;
  }

  set refreshToken(valor) {
    this.dados.refreshToken = valor;
    this.salvar();
  }

  aguardandoEscolha() {
    return Object.entries(this.dados.pedidos)
      .filter(([, p]) => p.status === 'aguardando_escolha')
      .map(([packId, p]) => ({ packId, ...p }));
  }

  salvar() {
    if (!this.arquivo) return;
    mkdirSync(path.dirname(this.arquivo), { recursive: true });
    const tmp = this.arquivo + '.tmp';
    writeFileSync(tmp, JSON.stringify(this.dados, null, 2));
    renameSync(tmp, this.arquivo);
  }
}
