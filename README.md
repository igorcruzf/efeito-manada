# Efeito manada

Jogo de grupo para jogar presencialmente, cada pessoa no seu celular. De 3 pessoas para cima, sem limite.

1. Sai uma pergunta, tipo “Qual o melhor sabor de pizza?”. Cada um escreve em segredo a resposta que acha que **a maioria** vai dar (não a que acha certa).
2. Quando todo mundo respondeu, a resposta mais popular é a **manada**. Quem ficou fora dela ganha uma vaquinha 🐄. Se der empate no topo, não tem manada e ninguém ganha.
3. No fim (10, 15, 20 ou 30 perguntas), vence quem tiver **menos vaquinhas**.

Dois jeitos de jogar, escolhidos por quem organiza:

- **Na mesa** (padrão): cada celular vira uma placa deitada com a própria resposta. A mesa compara olhando os celulares e qualquer um dá a vaquinha para quem ficou fora. O app só guarda o placar.
- **Tudo online**: o app põe as respostas em cercados, juntando sozinho as iguais (sem acento, maiúscula, artigo ou plural). As que querem dizer a mesma coisa a mesa junta arrastando; qualquer um conta a manada.

Quem organiza pode trocar uma pergunta ruim antes da revelação e encerrar a partida antes da hora, na aba **Mesa**. Numa mesma sala as perguntas não se repetem entre partidas.

## Como funciona

Site 100% estático (GitHub Pages). A partida não mora em nenhum celular específico: é um log de eventos que todos os aparelhos da sala guardam e trocam entre si pela [biblioteca de salas da Igoteca](https://github.com/igorcruzf/academia_boardgame_backend) (`vendor/salas.js`). Por isso:

- **fechar a aba ou o navegador não tira ninguém do jogo**: abrindo o site de novo aparece "Voltar para a sala";
- entrar com o mesmo nome em outro celular pergunta "é você?" e continua de onde parou;
- quem organiza pode sair: a próxima pessoa que chegou assume;
- quem some por mais de um minuto fica "ausente" e o jogo não fica esperando por essa pessoa;
- na aba **Mesa**, dá para votar e tirar alguém: sai com os votos de metade da mesa (pelo menos 2).

| Arquivo | O que faz |
|---|---|
| `game.js` | Regras, placar e o que cada jogador pode ver |
| `vendor/salas.js` | Biblioteca de salas (cópia de `lib/dist/salas.js` do repositório do backend) |
| `app.js` | Telas |
| `/mesa.js`, `/avatar.js`, `/base.js` | Da [Igoteca](https://github.com/igorcruzf/igorcruzf.github.io), os mesmos em todos os jogos: a aba "Mesa"; o avatar de cada pessoa; a sala, os toques e a arrumação das telas |
| `perguntas.js` | Banco de perguntas (edite à vontade) |

## Rodar localmente

```bash
npm start   # http://localhost:3000
npm test
```

`/mesa.js`, `/avatar.js` e `/base.js` vêm da pasta `igorcruzf.github.io`, se ela estiver ao lado desta, ou do site.
