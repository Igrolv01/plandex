// Textos do bot. O Mercado Livre aceita até 350 caracteres por mensagem.
export const LIMITE_CARACTERES = 350;
const FUSO = 'America/Sao_Paulo';

function horaLocal(data) {
  return Number(new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: 'numeric', hour12: false }).format(data));
}

export function saudacao(data = new Date()) {
  const h = horaLocal(data);
  if (h >= 5 && h < 12) return 'Bom dia';
  if (h >= 12 && h < 18) return 'Boa tarde';
  return 'Boa noite';
}

export function formatarPrazo(data) {
  const dia = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, day: '2-digit', month: '2-digit' }).format(data);
  const hora = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit' }).format(data);
  return `${hora} de ${dia}`;
}

export function primeiroNome(nome) {
  if (!nome) return '';
  const p = String(nome).trim().split(/\s+/)[0].toLowerCase();
  return p.charAt(0).toUpperCase() + p.slice(1);
}

/** Encurta títulos longos de anúncio: "Quadro Tampa De Barril Decorativo Bar 40cm Madeira ..." */
export function resumirTitulo(titulo, max = 45) {
  const t = String(titulo || 'seu produto').trim();
  if (t.length <= max) return t;
  return t.slice(0, max).replace(/\s+\S*$/, '');
}

export function listar(itens) {
  if (itens.length <= 1) return itens.join('');
  return itens.slice(0, -1).join(', ') + ' e ' + itens.at(-1);
}

// Variações para o agradecimento não soar repetitivo. A escolha é fixa por
// pedido (usa o número do pedido), então reenviar gera o mesmo texto.
const AGRADECIMENTOS = [
  ({ ola, produto, loja }) =>
    `${ola} Agradecemos sinceramente pela sua compra de ${produto}. É uma alegria ter você como cliente da ${loja}!`,
  ({ ola, produto }) =>
    `${ola} Muito obrigado pela confiança em escolher ${produto}. Já estamos cuidando do seu pedido com todo o carinho.`,
  ({ ola, produto }) =>
    `${ola} Sua compra de ${produto} foi confirmada e agradecemos de coração pela preferência.`,
];

function abertura(nome, data) {
  return nome ? `Olá, ${nome}! ${saudacao(data)}.` : `Olá! ${saudacao(data)}.`;
}

export function agradecimento({ nome, produtos, loja, seed = 0, data = new Date(), curto = false }) {
  const produto = listar(produtos.map((p) => resumirTitulo(p)));
  if (curto === 'minimo') return `${abertura(nome, data)} Muito obrigado pela sua compra!`;
  if (curto) return `${abertura(nome, data)} Muito obrigado pela sua compra de ${produto}!`;
  const modelo = AGRADECIMENTOS[Math.abs(seed) % AGRADECIMENTOS.length];
  return modelo({ ola: abertura(nome, data), produto, loja });
}

export function assinatura(loja) {
  return `Atenciosamente, equipe ${loja}.`;
}

export function pedidoDeEscolha({ escolhas, prazo, prazoHoras, citarProduto = true }) {
  const partes = escolhas.map((e) => {
    const qtd = e.quantidade > 1 ? ` (${e.quantidade} unidades: pode ser uma para cada)` : '';
    const para = citarProduto ? ` para ${e.rotulo}` : '';
    return `a ${e.oQue} desejada${para}${qtd}`;
  });
  const comoResponder = escolhas.some((e) => e.temNumero) ? ' Vale o nome ou o número da foto do anúncio.' : '';
  const opcoes = [...new Set(escolhas.flatMap((e) => e.opcoes))];
  return {
    pedido: `Por favor, responda esta mensagem informando ${listar(partes)}.${comoResponder}`,
    pedidoSemLista: comoResponder
      ? `Por favor, responda informando ${listar(partes)}.${comoResponder}`
      : `Por favor, responda informando ${listar(partes)}, conforme as opções do anúncio.`,
    opcoes: `Opções: ${opcoes.join(', ')}.`,
    aviso: `Atenção: sem resposta em até ${prazoHoras}h após a compra (até ${formatarPrazo(prazo)}), o pedido será finalizado e enviado com ${escolhas[0].padrao}.`,
  };
}

export function confirmacao({ nome, escolhidas, loja }) {
  return `Perfeito${nome ? ', ' + nome : ''}! Anotamos sua escolha: ${listar(escolhidas)}. Seu pedido segue agora para preparação e envio. Obrigado! ${assinatura(loja)}`;
}

export function escolhaParcial({ escolhidas, faltam }) {
  return `Obrigado! Já anotamos: ${listar(escolhidas)}. Ainda ${faltam === 1 ? 'falta 1 escolha' : `faltam ${faltam} escolhas`}. Pode nos informar, por favor?`;
}

export function naoEntendi({ opcoes, temNumero = false }) {
  const inicio = 'Desculpe, não conseguimos identificar a opção na sua mensagem.';
  const comLista = `${inicio} Poderia responder com uma destas? ${opcoes.join(', ')}.`;
  if (comLista.length <= LIMITE_CARACTERES) return comLista;
  return temNumero
    ? `${inicio} Poderia responder com o nome da marca ou com o número que aparece no canto da foto do anúncio? Exemplo: "quero a número 5".`
    : `${inicio} Poderia responder com o nome exatamente como aparece nas opções do anúncio?`;
}

export function prazoEncerrado({ nome, prazoHoras, padrao, loja }) {
  return `Olá${nome ? ', ' + nome : ''}. Como não recebemos sua escolha dentro do prazo de ${prazoHoras}h, seu pedido foi finalizado e será enviado com ${padrao}. Agradecemos a compreensão! ${assinatura(loja)}`;
}

/** Junta blocos de texto em mensagens de até 350 caracteres sem cortar frases. */
export function montarMensagens(blocos, limite = LIMITE_CARACTERES) {
  const frases = blocos
    .filter(Boolean)
    .flatMap((b) => b.match(/[^.!?]+[.!?]*\s*/g) || [b])
    .map((f) => f.trim())
    .filter(Boolean);
  const msgs = [];
  let atual = '';
  for (const f of frases) {
    const pedaco = f.length > limite ? f.slice(0, limite - 1) + '…' : f;
    if (!atual) atual = pedaco;
    else if ((atual + ' ' + pedaco).length <= limite) atual += ' ' + pedaco;
    else {
      msgs.push(atual);
      atual = pedaco;
    }
  }
  if (atual) msgs.push(atual);
  return msgs;
}
