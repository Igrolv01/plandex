import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function carregarConfig(env = process.env) {
  const produtos = JSON.parse(
    readFileSync(env.ARQUIVO_PRODUTOS || path.join(raiz, 'config', 'produtos.json'), 'utf8'),
  );
  return {
    clientId: env.ML_CLIENT_ID,
    clientSecret: env.ML_CLIENT_SECRET,
    refreshToken: env.ML_REFRESH_TOKEN,
    sellerId: Number(env.ML_SELLER_ID),
    porta: Number(env.PORT || 3000),
    nomeLoja: env.NOME_LOJA || 'Nossa Loja',
    prazoHoras: Number(env.PRAZO_ESCOLHA_HORAS || 9),
    intervaloMin: Number(env.INTERVALO_VERIFICACAO_MIN || 5),
    idadeMaximaHoras: Number(env.IDADE_MAXIMA_PEDIDO_HORAS || 24),
    modoTeste: env.MODO_TESTE === '1',
    arquivoEstado: env.ARQUIVO_ESTADO || path.join(raiz, 'data', 'estado.json'),
    regras: produtos.regras || [],
  };
}
