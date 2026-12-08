export function normalizar(texto = '') {
  return texto
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** Encontra a regra de produto que se aplica a um item do pedido. */
export function regraDoItem(item, regras) {
  const titulo = normalizar(item.title);
  return regras.find(
    (r) =>
      (r.ids_anuncio || []).includes(item.id) ||
      (r.palavras_no_titulo || []).some((p) => titulo.includes(normalizar(p))),
  );
}

/**
 * Lê a mensagem do comprador e devolve as opções citadas, na ordem em que
 * aparecem. O comprador pode responder:
 *  - pelo nome ou apelido da marca: "quero a jack daniels", "2 chivas"
 *  - pelo número da foto do anúncio: "a 5", "nº 12", "foto 3", "2 da 7"
 * Uma quantidade antes ("2 chivas", "2 da 7") conta a opção mais de uma vez.
 */
export function encontrarOpcoes(texto, opcoes) {
  // Horários e valores ("19:00", "R$ 50,00") não são números de foto.
  const limpo = String(texto || '').replace(/\d+\s*[:,.]\s*\d+/g, ' ');
  let resto = ' ' + normalizar(limpo) + ' ';
  const achados = [];
  const apagar = (inicio, tamanho) => {
    resto = resto.slice(0, inicio) + ' '.repeat(tamanho) + resto.slice(inicio + tamanho);
  };
  const adicionar = (pos, qtd, nome) => {
    for (let i = 0; i < Math.min(Number(qtd || 1), 50); i++) achados.push({ pos, nome });
  };

  // 1) Nomes e apelidos. Termos mais longos primeiro, em todas as marcas,
  //    para "coca cola" não ser lido também como "coca".
  const termos = opcoes
    .flatMap((o) => [o.nome, ...(o.apelidos || [])].map((t) => ({ termo: normalizar(t), nome: o.nome })))
    .filter((t) => t.termo)
    .sort((a, b) => b.termo.length - a.termo.length);
  for (const { termo, nome } of termos) {
    const re = new RegExp(`(?:\\b(\\d+)\\s*(?:x\\s*)?)?\\b${termo.replace(/ /g, '\\s+')}\\b`, 'g');
    for (const m of [...resto.matchAll(re)]) {
      adicionar(m.index, m[1], nome);
      apagar(m.index, m[0].length);
    }
  }

  // 2) Números das fotos.
  const porNumero = new Map(opcoes.filter((o) => o.numero != null).map((o) => [Number(o.numero), o.nome]));
  if (porNumero.size) {
    const re = /\b(?:(\d+)\s*(?:x\s*|un\w*\s+)?(?:da|do|de)\s+)?(?:(?:n|no|nr|num|numero|foto|opcao|marca|modelo)\s*)?(\d+)\b/g;
    for (const m of resto.matchAll(re)) {
      const nome = porNumero.get(Number(m[2]));
      if (nome) adicionar(m.index, m[1], nome);
    }
  }

  return achados.sort((a, b) => a.pos - b.pos).map((a) => a.nome);
}

/** "1 - Jack Daniel's, 2 - Chivas Regal" (ou só os nomes, se não houver número). */
export function descreverOpcoes(opcoes) {
  return opcoes.map((o) => (o.numero != null ? `${o.numero} - ${o.nome}` : o.nome));
}
