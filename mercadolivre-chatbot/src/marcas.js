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
 * aparecem. Uma marca repetida ("2 jack") conta mais de uma vez.
 */
export function encontrarOpcoes(texto, opcoes) {
  const msg = ' ' + normalizar(texto) + ' ';
  const achados = [];
  for (const opcao of opcoes) {
    const termos = [opcao.nome, ...(opcao.apelidos || [])].map(normalizar).filter(Boolean);
    // termos mais longos primeiro, para "jack daniels" não contar também "jack"
    termos.sort((a, b) => b.length - a.length);
    let resto = msg;
    for (const termo of termos) {
      const re = new RegExp(`(?:(\\d+)\\s*(?:x\\s*)?)?\\b${termo.replace(/ /g, '\\s+')}\\b`, 'g');
      let m;
      while ((m = re.exec(resto)) !== null) {
        const qtd = Math.min(Number(m[1] || 1), 50);
        for (let i = 0; i < qtd; i++) achados.push({ pos: m.index, nome: opcao.nome });
      }
      resto = resto.replace(re, (s) => ' '.repeat(s.length));
    }
  }
  return achados.sort((a, b) => a.pos - b.pos).map((a) => a.nome);
}
