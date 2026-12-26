// Efeito manada — regras do jogo.
//
// Sai uma pergunta ("Qual o melhor sabor de pizza?"). Cada um escreve, em segredo, a resposta que
// acha que a MAIORIA vai dar. Na revelação o app junta as respostas iguais e a mesa junta na mão as
// que querem dizer a mesma coisa ("muçarela" e "mussarela"); quando a mesa concorda, qualquer um
// que respondeu toca em contar. A resposta mais popular é a manada:
// quem ficou fora dela ganha uma vaquinha. Se der empate no topo, não tem manada e ninguém ganha.
// No fim, quem tiver menos vaquinhas vence.
//
// Dois jeitos de jogar, escolhidos na sala de espera:
// - Na mesa (padrão): depois que todos respondem, cada celular vira uma placa deitada com a própria
//   resposta. A mesa compara olhando os celulares e dá a vaquinha para quem ficou fora (qualquer um
//   marca). O app só guarda o placar.
// - Tudo online: o app mostra as respostas em cercados, a mesa ajusta arrastando e o app conta.
//
// A partida é um log de eventos que todos os celulares têm (biblioteca salas.js). Cada celular
// aplica os mesmos eventos na mesma ordem com estas regras e chega ao mesmo estado. Os sorteios
// usam ctx.random/ctx.shuffle, que são iguais em todos.
(function (root) {
  'use strict';

  const MIN_PLAYERS = 3;
  const ROUND_OPTIONS = [10, 15, 20, 30];
  const DEFAULT_ROUNDS = 15;
  const MAX_ANSWER = 40;
  const IN_GAME = ['answer', 'show', 'compare', 'result'];
  const MODES = ['mesa', 'online'];
  const RULES = 3;
  const COLORS = ['#FFD84D', '#7FE3B8', '#FF9CC2', '#8FCBFF', '#FFB36B', '#C7A6FF', '#B6E86A', '#FF8C7A', '#6FE0E8', '#F2C2FF', '#E8D9A0', '#A8F0D8', '#F7A8A8', '#9FD3FF', '#D8F28A', '#FFC9E0', '#B5B9FF', '#FFE08A', '#9CE6C6', '#E0B8FF'];

  // Palavras que não mudam a resposta: "O Flamengo" é "Flamengo", "uma pizza de calabresa" é
  // "pizza calabresa".
  const FILLER = new Set(['o', 'a', 'os', 'as', 'um', 'uma', 'uns', 'umas', 'de', 'do', 'da', 'dos', 'das', 'e', 'no', 'na', 'nos', 'nas', 'em', 'com', 'pra', 'para', 'meu', 'minha', 'seu', 'sua']);

  // Minúsculas, sem acento, só letras e números, palavra por palavra.
  function words(text) {
    return String(text || '')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
  }

  // Plural simples: "cachorros" = "cachorro", "limões" = "limão", "flores" = "flor", "luzes" = "luz".
  // "-ães" fica como está: "pães" vira "pão", mas "mães" vira "mãe" (a mesa junta na mão).
  function singular(w) {
    if (w.length > 4 && w.endsWith('oes')) return w.slice(0, -3) + 'ao';
    if (w.length > 4 && (w.endsWith('res') || w.endsWith('zes'))) return w.slice(0, -2);
    if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) return w.slice(0, -1);
    return w;
  }

  /** Chave de comparação: respostas com a mesma chave caem juntas sozinhas. */
  function answerKey(text) {
    const all = words(text);
    // "Letra A" não é "letra": letra sozinha no fim fica.
    const kept = all.filter((w, i) => !FILLER.has(w) || (w.length === 1 && i === all.length - 1 && i > 0));
    return (kept.length ? kept : all).map(singular).join(' ');
  }

  // Corta por caractere (não por unidade UTF-16) para não partir emoji no meio.
  const cleanAnswer = (text) => Array.from(String(text || '').replace(/\s+/g, ' ').trim()).slice(0, MAX_ANSWER).join('').trim();
  // Resposta só de emoji ("🍕") não tem palavra: compara pelo próprio texto.
  const groupKey = (text) => answerKey(text) || cleanAnswer(text);

  class GameError extends Error {}
  const fail = (msg) => {
    throw new GameError(msg);
  };

  /** Ações que só valem na fase em que foram feitas (levam `step`). */
  const STEPPED = ['answer', 'unanswer', 'swap', 'group', 'count', 'next', 'mark', 'close'];

  // ---------- consultas ----------

  const present = (ctx) => ctx.roster.present();
  // Só ids de verdade: nada de "__proto__" e parecidos vindos de um evento forjado.
  const answerOf = (st, id) => (typeof id === 'string' && Object.prototype.hasOwnProperty.call(st.answers, id) ? st.answers[id] : null);
  const isHost = (ctx, pid) => {
    const host = ctx.roster.host();
    return Boolean(host && host.id === pid);
  };

  /** Grupos atuais da comparação: { key, members: [pid...] } na ordem em que aparecem. */
  function groupsOf(st, ctx) {
    const map = new Map();
    for (const p of ctx.roster.list) {
      const a = st.answers[p.id];
      if (!a) continue;
      if (!map.has(a.g)) map.set(a.g, []);
      map.get(a.g).push(p.id);
    }
    return [...map.entries()].map(([key, members]) => ({ key, members }));
  }

  /** A manada: o único grupo maior que todos os outros (com pelo menos 2). Empate no topo: nenhum. */
  function herdOf(groups) {
    const top = Math.max(0, ...groups.map((g) => g.members.length));
    const leaders = groups.filter((g) => g.members.length === top);
    return top >= 2 && leaders.length === 1 ? leaders[0] : null;
  }

  // ---------- passos do jogo ----------

  function startGame(st, questions, ctx) {
    st.cows = {};
    st.round = 0;
    st.history = [];
    st.lastCowed = [];
    for (const p of present(ctx)) st.cows[p.id] = 0;
    // Baralho só com perguntas que ainda não saíram nesta sala; acabando, recomeça do zero.
    let pool = questions.map((_, i) => i).filter((i) => !st.used.includes(i));
    if (pool.length < st.rounds + 5) {
      st.used = [];
      pool = questions.map((_, i) => i);
    }
    st.deck = ctx.shuffle(pool);
    startRound(st, ctx);
  }

  function drawQuestion(st) {
    st.question = st.deck.shift();
    st.used.push(st.question);
  }

  function startRound(st, ctx) {
    st.round += 1;
    st.step += 1;
    drawQuestion(st);
    st.answers = {};
    st.marks = {};
    st.rev = 0;
    // Quem está na partida quando a pergunta sai: se não responder (ausente), fica fora da manada.
    st.roundPlayers = ctx.roster.active().map((p) => p.id);
    st.last = null;
    st.phase = 'answer';
  }

  /** O fim. A classificação é de quem estava na sala nesta hora: entrar ou sair depois não muda quem venceu. */
  function endMatch(st, ctx, early = false) {
    st.step += 1;
    st.phase = 'end';
    st.early = early; // encerrada antes da última pergunta: ninguém vence
    st.ranked = ctx.roster.active().map((p) => p.id);
  }

  function endOrNext(st, ctx) {
    if (st.round >= st.rounds || !st.deck.length) {
      endMatch(st, ctx);
      return;
    }
    startRound(st, ctx);
  }

  /** Quem estava na pergunta, continua na sala e não respondeu (ficou ausente): vaquinha. */
  const missed = (st, ctx) => (st.roundPlayers || []).filter((id) => !st.answers[id] && ctx.roster.active().some((p) => p.id === id));

  function checkAnswersDone(st, ctx) {
    if (st.phase !== 'answer') return;
    const people = present(ctx);
    if (!people.length || !people.every((p) => st.answers[p.id])) return;
    if (st.mode === 'online') return startCompare(st);
    // Na mesa: cada celular vira placa e a mesa compara olhando.
    st.step += 1;
    st.phase = 'show';
  }

  /** Na mesa: fecha a rodada dando vaquinha para quem a mesa marcou, e já vai para a próxima. */
  function closeShow(st, ctx) {
    // Quem saiu da sala não leva (nem aparece na confirmação).
    const marked = ctx.roster.active().map((p) => p.id).filter((id) => st.marks[id] && st.answers[id]);
    const cowed = [...marked, ...missed(st, ctx)];
    for (const id of cowed) st.cows[id] = (st.cows[id] || 0) + 1;
    st.history.push({
      question: st.question,
      mesa: true,
      herdText: null,
      herdSize: 0,
      cowed: cowed.map((id) => ctx.roster.get(id).name),
    });
    st.lastCowed = cowed;
    endOrNext(st, ctx);
  }

  function startCompare(st) {
    // Começa juntando as respostas iguais (mesma chave); a mesa ajusta o resto na mão.
    for (const a of Object.values(st.answers)) a.g = 'k:' + groupKey(a.text);
    st.step += 1;
    st.phase = 'compare';
  }

  function score(st, ctx) {
    const groups = groupsOf(st, ctx);
    const herd = herdOf(groups);
    const cowed = [...(herd ? groups.filter((g) => g !== herd).flatMap((g) => g.members) : []), ...missed(st, ctx)];
    for (const pid of cowed) st.cows[pid] = (st.cows[pid] || 0) + 1;
    const names = (ids) => ids.map((id) => {
      const p = ctx.roster.get(id);
      return p ? p.name : '?';
    });
    st.last = {
      question: st.question,
      herd: herd ? herd.key : null,
      cowed,
      groups: groups.map((g) => ({ key: g.key, members: g.members, texts: g.members.map((id) => st.answers[id].text) })),
    };
    st.history.push({
      question: st.question,
      herdText: herd ? st.answers[herd.members[0]].text : null,
      herdSize: herd ? herd.members.length : 0,
      cowed: names(cowed),
    });
    st.lastCowed = cowed;
    st.step += 1;
    st.phase = 'result';
  }

  // Alguém saiu ou ficou ausente: o jogo não pode ficar esperando por essa pessoa.
  function onSomeoneGone(st, ctx, pid, left) {
    // Na comparação a resposta de quem saiu continua no cercado: já foi revelada.
    if (left && st.phase === 'answer') delete st.answers[pid];
    checkAnswersDone(st, ctx);
  }

  // ---------- definição para a biblioteca de salas ----------

  // Impressão digital do banco de perguntas: celular com outro perguntas.js sortearia outro baralho.
  function bankPrint(questions) {
    let h = 0;
    for (const q of questions) for (let i = 0; i < q.length; i++) h = (h * 31 + q.charCodeAt(i)) >>> 0;
    return h % 100000;
  }

  function definition(questions) {
    return {
      id: 'efeito-manada',
      // suba RULES quando mudar o resultado de algum evento (celulares com versões diferentes
      // divergiriam). Mudar o banco de perguntas também muda a versão, sozinho.
      version: RULES * 100000 + bankPrint(questions),
      // sem maxPlayers: entra quem quiser

      setup() {
        return {
          colors: {},
          phase: 'lobby',
          mode: 'mesa',
          rounds: DEFAULT_ROUNDS,
          step: 0,
          round: 0,
          deck: [],
          used: [],
          question: null,
          answers: {},
          marks: {},
          rev: 0,
          roundPlayers: [],
          lastCowed: [],
          cows: {},
          last: null,
          history: [],
        };
      },

      apply(st, ev, ctx) {
        const pid = ev.by;
        const d = ev.data || {};
        // Ação feita olhando uma fase que já passou (celular atrasado ou sem rede) não pode cair na
        // seguinte: toda ação de rodada diz de qual passo ela é.
        if (STEPPED.includes(ev.type) && d.step !== st.step) fail('Essa rodada já andou.');

        switch (ev.type) {
          // ---- quem está na sala (eventos da biblioteca) ----
          case '$join': {
            if (!st.colors[pid]) {
              const used = new Set(Object.values(st.colors));
              st.colors[pid] = COLORS.find((c) => !used.has(c)) || COLORS[Object.keys(st.colors).length % COLORS.length];
            }
            // Chegou no meio da partida: entra com as vaquinhas de quem tem mais (senão quem chega
            // no fim, sem ter jogado, venceria com zero).
            if (IN_GAME.includes(st.phase) && st.cows[pid] == null) st.cows[pid] = Math.max(0, ...Object.values(st.cows));
            return;
          }
          case '$leave':
            return onSomeoneGone(st, ctx, d.player, true);
          case '$away':
            return onSomeoneGone(st, ctx, d.player, false);
          case '$back':
          case '$rename':
            return;

          // ---- partida ----
          case 'setRounds': {
            if (!isHost(ctx, pid)) fail('Só quem organiza a sala muda o número de perguntas.');
            if (!['lobby', 'end'].includes(st.phase)) fail('Dá para mudar só entre partidas.');
            if (!ROUND_OPTIONS.includes(d.rounds)) fail('Número de perguntas inválido.');
            st.rounds = d.rounds;
            return;
          }
          case 'setMode': {
            if (!isHost(ctx, pid)) fail('Só quem organiza a sala muda o jeito de jogar.');
            if (!['lobby', 'end'].includes(st.phase)) fail('Dá para mudar só entre partidas.');
            if (!MODES.includes(d.mode)) fail('Jeito de jogar inválido.');
            st.mode = d.mode;
            return;
          }
          case 'start':
          case 'restart': {
            if (!isHost(ctx, pid)) fail('Quem começa é quem organiza a sala.');
            if (!['lobby', 'end'].includes(st.phase)) fail('A partida já está rolando.');
            if (present(ctx).length < MIN_PLAYERS) fail(`Precisa de pelo menos ${MIN_PLAYERS} pessoas.`);
            if (questions.length < st.rounds + 5) fail('Faltam perguntas no baralho.');
            return startGame(st, questions, ctx);
          }
          case 'answer': {
            if (st.phase !== 'answer') fail('Agora não dá para responder.');
            if (st.mode === 'mesa') {
              // Na mesa a resposta fica só no celular de quem escreveu: o log só sabe que respondeu.
              st.answers[pid] = { text: null };
              return checkAnswersDone(st, ctx);
            }
            const text = cleanAnswer(d.text);
            // precisa de letra, número ou emoji ("!!" sozinho não é resposta)
            if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(text)) fail('Escreva sua resposta.');
            st.answers[pid] = { text };
            return checkAnswersDone(st, ctx);
          }
          case 'unanswer': {
            if (st.phase !== 'answer') fail('Agora não dá para trocar.');
            delete st.answers[pid];
            return;
          }
          case 'swap': {
            // Pergunta ruim ou que ninguém entendeu: quem organiza troca, e as respostas zeram.
            if (!isHost(ctx, pid)) fail('Só quem organiza a sala troca a pergunta.');
            if (st.phase !== 'answer') fail('Dá para trocar só antes da revelação.');
            if (!st.deck.length) fail('Acabaram as perguntas.');
            drawQuestion(st);
            st.answers = {};
            st.step += 1;
            return;
          }
          case 'group': {
            // Junta a resposta de `answer` ao grupo da resposta de `with` (ou separa, com `with` vazio).
            if (st.phase !== 'compare') fail('Agora não dá para mexer nas respostas.');
            if (!st.answers[pid]) fail('Quem não respondeu só assiste.');
            const a = answerOf(st, d.answer);
            if (!a) fail('Resposta não encontrada.');
            let g;
            if (d.with) {
              const other = answerOf(st, d.with);
              if (!other) fail('Resposta não encontrada.');
              g = other.g;
            } else {
              // separada: um cercado novo só dela. O número garante que não cai num cercado antigo
              // de mesmo nome (separar, alguém juntar ali, voltar e separar de novo).
              st.pens = (st.pens || 0) + 1;
              g = 'p:' + st.pens;
            }
            // Estado desejado, não "inverter": dois toques iguais ao mesmo tempo não se desfazem.
            if (a.g !== g) {
              a.g = g;
              st.rev += 1;
            }
            return;
          }
          case 'mark': {
            // Na mesa: dar (ou tirar) a vaquinha de quem ficou fora. Qualquer um que respondeu marca.
            if (st.phase !== 'show') fail('Agora não dá para dar vaquinha.');
            if (!st.answers[pid]) fail('Quem não respondeu só assiste.');
            if (!answerOf(st, d.player)) fail('Essa pessoa não respondeu esta pergunta.');
            if (Boolean(st.marks[d.player]) === Boolean(d.on)) return;
            if (d.on) st.marks[d.player] = true;
            else delete st.marks[d.player];
            st.rev += 1;
            return;
          }
          case 'close': {
            if (st.phase !== 'show') fail('Essa rodada já passou.');
            // quem organiza destrava a rodada se todo mundo que respondeu saiu
            if (!st.answers[pid] && !isHost(ctx, pid)) fail('Quem não respondeu só assiste.');
            // a confirmação mostrou um jeito; se alguém mexeu nas vaquinhas antes, confere de novo
            if (d.rev !== st.rev) fail('A mesa mudou as vaquinhas. Confira e tente de novo.');
            return closeShow(st, ctx);
          }
          case 'count': {
            // A mesa olha os mesmos cercados: quando concorda, qualquer um que respondeu conta.
            if (st.phase !== 'compare') fail('Agora não dá para contar.');
            if (!st.answers[pid] && !isHost(ctx, pid)) fail('Quem não respondeu só assiste.');
            if (d.rev !== st.rev) fail('A mesa mexeu nos cercados. Confira e tente de novo.');
            return score(st, ctx);
          }
          case 'next': {
            if (st.phase !== 'result') fail('Essa rodada já passou.');
            return endOrNext(st, ctx);
          }
          case 'finish': {
            // Encerrar antes: a pergunta em andamento não conta.
            if (!isHost(ctx, pid)) fail('Só quem organiza a sala encerra a partida.');
            if (!IN_GAME.includes(st.phase)) fail('Não tem partida rolando.');
            st.lastCowed = [];
            return endMatch(st, ctx, st.phase !== 'result' || (st.round < st.rounds && st.deck.length > 0));
          }
          default:
            fail('Ação desconhecida.');
        }
      },
    };
  }

  /** Menos vaquinhas vence. Dois ou mais com o mesmo tanto, no topo, empatam. */
  function results(st) {
    if (st.phase !== 'end' || st.early || !st.history.length) return null;
    const cows = (id) => st.cows[id] || 0;
    const best = Math.min(...st.ranked.map(cows));
    const top = st.ranked.filter((id) => cows(id) === best);
    return { by: Object.fromEntries(st.ranked.map((id) => [id, !top.includes(id) ? 'lost' : top.length > 1 ? 'tied' : 'won'])) };
  }

  // ---------- visão de cada jogador (ninguém vê a resposta dos outros antes da revelação) ----------

  // Quem vai levar vaquinha por não ter respondido (ausente): para as telas avisarem antes.
  const missedView = (st, roster) => missed(st, { roster });

  function viewFor(st, pid, roster, isOnline, questions) {
    const ph = st.phase;
    const host = roster.host();
    const q = (i) => (i == null || !questions ? null : questions[i]);
    const card = (p) => ({
      id: p.id,
      name: p.name,
      color: st.colors[p.id] || COLORS[0],
      online: isOnline(p.id),
      away: p.away,
      cows: st.cows[p.id] || 0,
      answered: Boolean(st.answers[p.id]),
      marked: ph === 'show' && Boolean(st.marks[p.id]),
    });
    const view = {
      me: pid,
      hostId: host ? host.id : null,
      phase: ph,
      mode: st.mode,
      step: st.step,
      rev: st.rev || 0,
      round: st.round,
      rounds: st.rounds,
      roundOptions: ROUND_OPTIONS,
      minPlayers: MIN_PLAYERS,
      deckLeft: st.deck.length,
      players: roster.active().map(card),
      lastCowed: st.lastCowed || [],
      history: st.history.map((e) => ({ ...e, question: q(e.question) })),
    };
    if (ph === 'end') Object.assign(view, { early: st.early, ranked: roster.list.filter((p) => st.ranked.includes(p.id)).map(card) });
    if (ph === 'lobby' || ph === 'end') return view;

    view.question = q(st.question);
    if (ph === 'answer') {
      view.myAnswer = st.answers[pid] ? st.answers[pid].text : null;
      return view;
    }
    if (ph === 'show') {
      // Na mesa a resposta nem passa pelo app: cada celular guarda a sua (app.js).
      view.missing = missedView(st, roster);
      view.inRound = Boolean(st.answers[pid]);
      return view;
    }
    if (ph === 'compare') {
      view.inRound = Boolean(st.answers[pid]);
      view.missing = missedView(st, roster);
      // Pelo tamanho dos grupos agora: a manada se o pronto fosse dado neste instante.
      const groups = groupsOf(st, { roster });
      const herd = herdOf(groups);
      // maiores primeiro (sort estável: empate mantém a ordem de chegada)
      view.groups = [...groups].sort((x, y) => y.members.length - x.members.length).map((g) => ({
        key: g.key,
        herd: herd === g,
        answers: g.members.map((id) => ({ pid: id, text: st.answers[id].text })),
      }));
      return view;
    }
    if (ph === 'result') {
      view.last = st.last;
    }
    return view;
  }

  const api = { definition, results, viewFor, GameError, answerKey, herdOf, MODES, MIN_PLAYERS, ROUND_OPTIONS, DEFAULT_ROUNDS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ManadaGame = api;
})(typeof window !== 'undefined' ? window : globalThis);
