# Chatbot de pós-venda – Mercado Livre

Robô que conversa com o comprador logo depois da venda:

1. **Lê o que foi comprado** (todos os itens do pedido, inclusive carrinhos com vários produtos).
2. **Agradece de forma formal e humanizada**: usa o primeiro nome do comprador, "Bom dia / Boa tarde / Boa noite" pelo horário de Brasília, e alterna entre modelos de texto para não soar repetitivo.
3. **Produtos com escolha** (ex.: *Quadro Tampa de Barril*, com várias marcas): na mesma mensagem pede a marca desejada e avisa que, **sem resposta em até 9h após a compra, o pedido será finalizado** e enviado com uma marca escolhida pela loja.
4. **Lê a resposta do comprador**, reconhece a marca pelo nome (mesmo escrito de jeitos diferentes: "jack", "JOHNNIE walker", "coca") ou pelo **número da foto do anúncio** ("a 5", "nº 12") e confirma. Para várias unidades aceita respostas como "2 chivas e 1 heineken".
5. **Passado o prazo**, envia o aviso de finalização e registra no log qual pedido deve sair com a marca padrão.

## Exemplo de mensagens

```
Olá, Maria! Boa tarde. Muito obrigado pela sua compra de Quadro Tampa de Barril!
Por favor, responda esta mensagem informando a marca desejada, conforme as opções
do anúncio. Atenção: sem resposta em até 9h após a compra (até 01:30 de 09/12),
o pedido será finalizado e enviado com uma marca escolhida pela nossa equipe.
```
```
Perfeito, Maria! Anotamos sua escolha: Jack Daniel's e Coca-Cola. Seu pedido segue
agora para preparação e envio. Obrigado! Atenciosamente, equipe Nossa Loja.
```

Produto comum (sem escolha):
```
Olá, Maria! Boa tarde. Muito obrigado pela confiança em escolher Caneca Personalizada.
Já estamos cuidando do seu pedido com todo o carinho. Atenciosamente, equipe Nossa Loja.
```

Para ver as mensagens de qualquer produto sem tocar no Mercado Livre:

```bash
npm run simular -- "Quadro Tampa De Barril Decorativo" 2 "jack e 1 coca"
```

(argumentos: título do anúncio, quantidade, resposta do comprador)

## Cadastrar seus produtos e marcas

Edite `config/produtos.json`. Cada regra reconhece o produto pelo **ID do anúncio** (`MLB...`) ou por **palavras no título**:

```json
{
  "nome": "Quadro Tampa de Barril",
  "ids_anuncio": ["MLB1234567890"],
  "palavras_no_titulo": ["tampa de barril", "tampa barril"],
  "requer_escolha": true,
  "o_que_escolher": "marca",
  "opcoes": [
    { "numero": 1, "nome": "Jack Daniel's", "apelidos": ["jack", "jd"] },
    { "numero": 2, "nome": "Chivas Regal", "apelidos": ["chivas"] }
  ],
  "opcao_padrao_sem_resposta": "uma marca escolhida pela nossa equipe"
}
```

- Coloque **todas as marcas que você tem** em `opcoes` (os apelidos ajudam a entender respostas informais).
- `numero` é o número que aparece no canto da foto do anúncio. O comprador pode responder pelo nome ("quero a chivas") ou pelo número ("a 2", "nº 2", "foto 2", "2 da 2" = duas unidades da opção 2).
- **As marcas que vêm no arquivo são exemplos**: troque pela sua lista real, com os mesmos números das fotos.
- Dá para criar outras regras do mesmo jeito (ex.: `"o_que_escolher": "cor"` ou `"modelo"`).
- Produtos que não casam com nenhuma regra recebem só o agradecimento.

## Instalação

Precisa de Node.js 20 ou mais novo. Não há dependências para instalar.

1. Crie um aplicativo em <https://developers.mercadolivre.com.br/devcenter> com os escopos de **pedidos** e **mensagens pós-venda**.
2. Em *URL de notificações*, coloque `https://SEU-DOMINIO/notificacoes` e marque os tópicos **orders_v2** e **messages**. (O servidor precisa estar acessível pela internet: um VPS, Render, Railway etc.)
3. Faça o fluxo OAuth uma vez para obter o `refresh_token` da sua conta.
4. Copie `.env.example` para `.env` e preencha.
5. Comece com `MODO_TESTE=1`: o bot lê os pedidos reais, mas só **mostra no log** o que mandaria. Quando estiver satisfeito, mude para `MODO_TESTE=0`.

```bash
cp .env.example .env
```
```bash
npm start
```

`GET /saude` mostra se está no ar e quantos pedidos aguardam escolha.

## Como funciona por dentro

| Arquivo | Função |
|---|---|
| `src/server.js` | Recebe as notificações do Mercado Livre e roda a verificação a cada 5 min |
| `src/bot.js` | Regras da conversa: agradecer, pedir escolha, ler resposta, encerrar prazo |
| `src/mensagens.js` | Todos os textos (edite aqui para mudar o tom) |
| `src/marcas.js` | Reconhecimento de produtos e marcas |
| `src/ml-client.js` | Acesso à API (renova o token sozinho) |
| `data/estado.json` | Situação de cada pedido (criado automaticamente) |

Status de um pedido no `data/estado.json`: `agradecido`, `aguardando_escolha`, `escolha_recebida`, `finalizado_sem_resposta`, `precisa_atencao` (o bot não conseguiu resolver — responda manualmente).

### Cuidados

- **Limite de 350 caracteres** por mensagem do Mercado Livre: o bot monta a mensagem para caber em uma só. Quando a lista de marcas não cabe, ele pede "conforme as opções do anúncio" e só manda a lista se o comprador responder algo que ele não reconhece.
- **Vendas com Mercado Envios**: o Mercado Livre não deixa o vendedor iniciar conversa livre; o bot tenta o envio normal e, se recusado, usa o "guia de ações" (opção *OTHER*). A opção *REQUEST_VARIANTS* (pedir variante) só vale para alguns tipos de envio. Confira na documentação: <https://developers.mercadolivre.com.br/pt-br/motivos-para-se-comunicar>.
- O bot **não altera o pedido no Mercado Livre** quando o prazo vence: ele avisa o comprador e escreve no log qual pedido deve sair com a marca padrão.
- Pedidos com mais de 24h (`IDADE_MAXIMA_PEDIDO_HORAS`) são ignorados, para não mandar mensagem a vendas antigas quando o bot é ligado.

## Testes

```bash
npm test
```
