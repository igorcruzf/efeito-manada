// Efeito manada — interface. Renderiza a visão de cada jogador a partir da sala compartilhada.
// A sala, os toques, o redesenho e as telas iguais em todos os jogos vêm da Igoteca (/base.js).
(() => {
  'use strict';

  const QUESTIONS = window.MANADA_PERGUNTAS;
  const COW = '🐄';

  const { S, $app, h, plural, list, ask, toast, buzz, act, rest, render, isHost, trocaBtn, resumeBox, homeForm, avatarBox, faceOf, start } = Base.game({
    game: ManadaGame.definition(QUESTIONS),
    title: 'Efeito manada',
    live: ['answer', 'show', 'compare', 'result'],
    avatar: true,
    view,
    results: ManadaGame.results,
    own: () => ({
      showTab: 'placa', // na mesa: 'placa' (celular deitado com a resposta) ou 'cows' (dar vaquinhas)
      pick: null, // nos cercados: a resposta tocada, esperando para onde vai
      shown: null, // o que estava na tela antes desta novidade
      placaFresh: false,
      stampSeen: false,
    }),
    end: { ask: 'Encerrar a partida agora? Pergunta pela metade não conta.' },
    note: (id) => {
      const p = byId(S.state, id);
      return p && p.cows ? cowsText(p.cows) : '';
    },
    key: screenKey,
    home: homeView,
    rules,
    screen: gameView,
    needsMe: (st) => st.phase === 'answer' && !st.myAnswer,
    before,
    after,
    holding: () => Boolean(drag && drag.ghost), // redesenhar agora arrancaria a resposta do dedo
    submit: sendAnswer,
    action: (a, el, st) => (actions[a] ? actions[a](el, st) : act(a)),
  });

  // ---------- util ----------

  const byId = (st, id) => st.players.find((p) => p.id === id);
  const meP = (st) => byId(st, st.me);
  const nameOf = (st, id) => {
    const p = byId(st, id);
    return p ? p.name : 'Alguém';
  };
  const cowsText = (n) => plural(n, 'vaquinha', 'vaquinhas');
  const isLast = (st) => st.round >= st.rounds || st.deckLeft === 0;
  const nextLabel = (st) => (isLast(st) ? 'Ver quem venceu' : 'Próxima pergunta');
  // Todo mundo que respondeu sumiu: quem organiza destrava a rodada, mesmo sem ter respondido.
  const isStuck = (st) => isHost(st) && !st.players.some((p) => p.answered && !p.away);

  // Ranking: menos vaquinhas na frente.
  const ranking = (st) => [...st.ranked].sort((a, b) => a.cows - b.cows || a.name.localeCompare(b.name));

  // ---------- a resposta, na mesa ----------
  // Ela não sai do celular de quem escreveu: fica guardada só aqui, por sala e pergunta.

  const OTHER_PHONE = '(no outro celular)';
  const answerStore = (st) => `efeito-manada:ans:${S.room.code}:${st.round}:${st.question}`;

  function keepAnswer(st, text) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('efeito-manada:ans:')) localStorage.removeItem(k);
      }
      localStorage.setItem(answerStore(st), text);
    } catch {
      toast('Este navegador não guardou sua resposta. Lembre dela para mostrar!');
    }
  }

  function view(cur, online) {
    const st = ManadaGame.viewFor(cur.state, cur.me, cur.roster, online, QUESTIONS);
    if (st.mode === 'mesa' && (st.phase === 'answer' || st.phase === 'show')) {
      st.myAnswer = meP(st).answered ? localStorage.getItem(answerStore(st)) || OTHER_PHONE : null;
    }
    return st;
  }

  // ---------- componentes ----------

  const dot = (p, done) => `<span class="dot" style="--c:${p ? p.color : '#ddd'}">${faceOf(p)}${done ? '<i class="tick">✓</i>' : ''}</span>`;
  const waiting = (txt) => `<div class="waiting-text"><span>${txt}<span class="dots" aria-hidden="true"></span></span></div>`;

  function progressView(st) {
    const n = Math.min(st.round, st.rounds);
    return `
      <div class="progress" aria-label="Pergunta ${n} de ${st.rounds}">
        <span>Pergunta <b>${n}</b> de ${st.rounds}</span>
        <span class="fence" aria-hidden="true"><i style="width:${(100 * n) / st.rounds}%"></i></span>
      </div>`;
  }

  const TWO_LINES = 20; // bolinhas que cabem em duas fileiras

  // Pasto: cada pessoa é uma bolinha com o rosto do avatar, e embaixo as vaquinhas que já ganhou. Se não couber, aparecem primeiro
  // você, quem ainda pensa e quem acabou de ganhar vaquinha, e o resto vira um número. A aba "Mesa" tem todo mundo.
  function pastoView(st) {
    const answering = st.phase === 'answer';
    const got = st.phase === 'result' ? st.last.cowed : [];
    let shown = st.players;
    if (shown.length > TWO_LINES) {
      const place = (p) => (p.id === st.me ? 0 : answering && !p.answered && !p.away ? 1 : got.includes(p.id) ? 1 : 2);
      shown = [...shown].sort((a, b) => place(a) - place(b)).slice(0, TWO_LINES - 1);
    }
    const hidden = st.players.length - shown.length;
    const people = shown.map((p) => {
      const doing = !answering ? '' : p.answered ? ', respondeu' : p.away ? ', ausente' : ', pensando';
      const label = h(`${p.name}${p.id === st.me ? ' (você)' : ''}, ${cowsText(p.cows)}${doing}`);
      const cls = [p.online ? '' : 'off', answering && !p.answered ? 'pending' : '', got.includes(p.id) ? 'got' : '', p.id === st.me ? 'me' : ''].filter(Boolean).join(' ');
      return `<li class="${cls}" title="${label}" aria-label="${label}">${dot(p, answering && p.answered)}<span>${p.cows ? `${COW}${p.cows}` : '0'}</span></li>`;
    });
    const done = st.players.filter((p) => p.answered).length;
    const total = st.players.filter((p) => p.answered || !p.away).length;
    return `
      <div class="pasto">
        <ul aria-label="Jogadores e vaquinhas">${people.join('')}${hidden ? `<li class="more" aria-label="e mais ${plural(hidden, 'pessoa', 'pessoas')}"><b>+${hidden}</b><span></span></li>` : ''}</ul>
        ${answering ? `<p><b>${done}</b> de ${total} ${done === 1 ? 'respondeu' : 'responderam'}</p>` : ''}
      </div>`;
  }

  /** A placa de madeira com a pergunta. `big`: ela é a peça da tela, e a letra cresce até ocupar a placa. */
  function sign(question, big) {
    const word = Math.max(...question.split(/\s+/).map((w) => w.length));
    return `<div class="placa-q${big ? ' big' : ''}" style="--root:${Math.sqrt(question.length).toFixed(2)};--word:${word}"><p>${h(question)}</p></div>`;
  }

  /** Uma tela da partida: o que se lê, a peça e os botões. */
  const play = (st, { pasto = true, title, lead, piece, buttons }) => `
    <section class="painel">
      ${progressView(st)}
      ${pasto ? pastoView(st) : ''}
      ${title ? `<h2>${title}</h2>` : ''}
      ${lead ? `<p class="lead">${lead}</p>` : ''}
    </section>
    <section class="palco">${piece}</section>
    <footer class="dock">${buttons}</footer>`;

  const MODES = {
    mesa: { name: 'Na mesa', desc: 'Cada um vira o celular e mostra a resposta. A mesa dá as vaquinhas.' },
    online: { name: 'Tudo online', desc: 'O app põe as respostas em cercados e conta a manada.' },
  };

  function roundsPicker(st) {
    return `<div class="seg" role="radiogroup" aria-label="Quantas perguntas">${st.roundOptions.map((n) => `<button type="button" class="seg-opt" role="radio" aria-checked="${st.rounds === n}" data-action="setRounds" data-n="${n}"><b>${n}</b></button>`).join('')}</div>`;
  }

  function modePicker(st) {
    return `<div class="seg seg-mode" role="radiogroup" aria-label="Como vão jogar">${Object.entries(MODES)
      .map(([k, m]) => `<button type="button" class="seg-opt" role="radio" aria-checked="${st.mode === k}" data-action="setMode" data-mode="${k}"><b>${m.name}</b><small>${m.desc}</small></button>`)
      .join('')}</div>`;
  }

  // ---------- telas ----------

  /** As regras: na tela inicial e na aba "Mesa", no meio da partida, onde todo mundo já entrou na sala. */
  function rules(home) {
    return `
      <ol class="steps">
        ${home ? '<li><span>Cada pessoa abre o site no próprio celular e entra na mesma sala. Precisa de 3 ou mais.</span></li>' : ''}
        <li><span>Sai uma pergunta, tipo “Qual o melhor sabor de pizza?”. Cada um escreve em segredo a resposta que acha que <b>a maioria</b> vai dar.</span></li>
        <li><span>Quando todo mundo respondeu, cada um vira o celular deitado e mostra a resposta para a mesa.</span></li>
        <li><span>A resposta mais popular é a manada. Quem ficou fora dela leva uma vaquinha ${COW}: qualquer um dá, no próprio celular. Se der empate no topo, ninguém leva.</span></li>
        <li><span>No fim, quem tiver <b>menos vaquinhas</b> vence.</span></li>
      </ol>
      <p class="howto-note">Prefere sem mostrar os celulares? Na sala, escolha <b>Tudo online</b>: o app põe as respostas em cercados, vocês arrastam as que querem dizer a mesma coisa (“muçarela” e “mussarela”) e ele conta a manada.</p>`;
  }

  function homeView() {
    return `
      <header class="hero">
        <div class="herd-row" aria-hidden="true"><span>${COW}</span><span>${COW}</span><span>${COW}</span><span class="odd">${COW}</span></div>
        <h1 class="logo">Efeito <span>manada</span></h1>
        <p class="tagline">Não importa o que <b>você</b> acha. Responda o que <b>a maioria</b> vai responder. Quem fica fora da manada ganha uma vaquinha.</p>
      </header>
      ${resumeBox()}
      ${homeForm()}
      ${avatarBox()}
      <details class="howto"><summary>Como se joga</summary>${rules(true)}</details>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">Mais jogos na <b>Igoteca</b></a>`;
  }

  function lobbyView(st) {
    const missing = Math.max(0, st.minPlayers - st.players.filter((p) => !p.away).length);
    return `
      <section class="stage">
        <h2>Chame a manada</h2>
        <p class="lead">Quem for jogar entra pelo link ou digita o código no site. Se alguém fechar o app, é só abrir de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${st.code.split('').join(' ')}">${st.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
        <div class="convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <div class="block">
          <p class="section-title">Como vão jogar</p>
          ${isHost(st) ? modePicker(st) : `<p class="mode-line"><b>${MODES[st.mode].name}.</b> ${MODES[st.mode].desc}</p>`}
        </div>
        <div class="block">
          <p class="section-title">Quantas perguntas</p>
          ${isHost(st) ? roundsPicker(st) : `<p class="mode-line"><b>${st.rounds} perguntas.</b> Quem organiza escolhe.</p>`}
        </div>
        <div class="block">
          <p class="section-title">${plural(st.players.length, 'pessoa', 'pessoas')} na sala</p>
          <ul class="people${st.players.length > TWO_LINES ? ' many-people' : ''}">${st.players
            .map((p) => `<li data-pessoa="${h(p.id)}" class="${p.online && !p.away ? '' : 'off'}">${dot(p)}<span class="who">${h(p.name)}</span><span class="meta">${[p.id === st.me ? 'você' : '', p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão'].filter(Boolean).join(', ')}</span></li>`)
            .join('')}</ul>
        </div>
      </section>
      <footer class="dock">${isHost(st)
        ? `<button class="btn btn-go" data-action="start" ${missing ? 'disabled' : ''}>${missing ? `Falta${missing > 1 ? 'm' : ''} ${plural(missing, 'pessoa', 'pessoas')} para começar` : 'Começar partida'}</button>`
        : waiting(`Esperando ${h(nameOf(st, st.hostId))} começar`)}</footer>`;
  }

  function answerView(st) {
    const swap = isHost(st) ? '<button class="link" data-action="swap">Trocar esta pergunta</button>' : '';
    if (!st.myAnswer) {
      return play(st, {
        lead: 'Responda o que <b>a maioria</b> vai responder, não o que você acha.',
        piece: sign(st.question, true),
        buttons: `
          <form class="write" data-form="answer" novalidate>
            <label class="sr" for="answerIn">Sua resposta</label>
            <input id="answerIn" class="answer-input" data-draft="answer" maxlength="40" autocomplete="off" spellcheck="false" enterkeyhint="send" placeholder="sua resposta">
            <button class="btn btn-go" type="submit">Enviar resposta</button>
          </form>
          ${swap}`,
      });
    }
    const missing = st.players.filter((p) => !p.answered && !p.away);
    // com muita gente, os nomes não cabem: quem falta está apagado no pasto
    const who = missing.length > 5 ? plural(missing.length, 'pessoa', 'pessoas') : missing.map((p) => h(p.name)).join(', ');
    return play(st, {
      lead: 'Dá para trocar até todo mundo responder.',
      piece: `
        ${sign(st.question, true)}
        <div class="my-answer"><span class="label">Sua resposta</span><b>${h(st.myAnswer)}</b><button class="link" data-action="unanswer">Trocar resposta</button></div>`,
      buttons: `
        ${waiting(missing.length ? `Falta${missing.length > 1 ? 'm' : ''} ${who}` : st.mode === 'online' ? 'Abrindo a porteira' : 'Virando as placas')}
        ${swap}`,
    });
  }

  // Na mesa: o celular vira uma placa deitada com a minha resposta, para a mesa comparar.
  const showsPlaca = (st) => st.phase === 'show' && st.inRound && S.showTab === 'placa';

  function placaView(st) {
    const me = meP(st);
    return `
      <div class="placa-wrap" style="--c:${me.color}">
        <div class="placa${S.placaFresh ? ' fresh' : ''}">
          <div class="placa-top">${dot(me)}${h(me.name)}${S.room.status !== 'online' ? '<span class="placa-conn">Reconectando…</span>' : ''}<span class="placa-q-small">${h(st.question)}</span></div>
          <div class="placa-ans"><span class="pa-txt${st.myAnswer === OTHER_PHONE ? ' other' : ''}" data-fit>${h(st.myAnswer)}</span>${me.marked ? `<span class="placa-stamp${S.stampSeen ? '' : ' fresh'}" role="img" aria-label="Levou vaquinha">${COW}</span>` : ''}</div>
          <div class="placa-bar">
            <p class="placa-help">Mostre o celular para a mesa. Quem ficou fora da manada leva uma vaquinha.</p>
            <button class="btn placa-btn" data-action="cowsTab">Dar vaquinhas</button>
          </div>
        </div>
      </div>`;
  }

  function cowsView(st) {
    const people = st.players.filter((p) => p.answered);
    return play(st, {
      pasto: false, // as pessoas já estão na lista
      title: 'Quem ficou fora da manada?',
      lead: 'Toque em quem leva vaquinha. Deu empate no topo? Ninguém leva.',
      piece: `
        ${sign(st.question)}
        <ul class="cow-list${people.length > 6 ? ' many' : ''}">${people
          .map((p) => `<li><button class="cow-toggle" data-action="markCow" data-id="${h(p.id)}" data-on="${!p.marked}" aria-pressed="${p.marked}">${dot(p)}<span class="cl-name">${h(p.name)}${p.id === st.me ? ' <small>(você)</small>' : ''}</span><span class="cl-do">${p.marked ? `${COW} Levou` : `Dar ${COW}`}</span></button></li>`)
          .join('')}</ul>`,
      buttons: `
        <button class="btn btn-go" data-action="close">${nextLabel(st)}</button>
        <button class="link" data-action="placaTab">Mostrar minha resposta de novo</button>`,
    });
  }

  function lateView(st) {
    return play(st, {
      lead: 'Você chegou no meio desta pergunta. A mesa está mostrando as respostas: na próxima você joga.',
      piece: sign(st.question, true),
      buttons: isStuck(st) ? '<button class="btn btn-go" data-action="close">Pular para a próxima</button>' : waiting('A mesa está dando as vaquinhas'),
    });
  }

  function answerChip(st, { pid, text }) {
    const p = byId(st, pid);
    const on = S.pick === pid;
    const grab = st.inRound ? ` data-action="pickAns" data-id="${h(pid)}" role="button" tabindex="0" aria-pressed="${on}"` : '';
    return `<span class="ans${st.inRound ? ' grab' : ''}${on ? ' sel' : ''}" style="--c:${p ? p.color : '#ddd'};--len:${text.length}"${grab}><span class="at">${h(text)}</span><span class="ab">${h(p ? p.name : '?')}</span></span>`;
  }

  /** Um cercado. `data-id` é uma resposta que está nele: é com ela que a que chega se junta. */
  function penView(st, g) {
    const n = g.answers.length;
    const cls = ['pen', n > 1 && 'wide', g.herd && 'herd', g.answers.some((a) => a.pid === S.pick) && 'has-sel'].filter(Boolean).join(' ');
    const drop = st.inRound ? ` data-action="dropPen" data-id="${h(g.answers[0].pid)}" role="button" tabindex="0" aria-label="Cercado com ${n}"` : '';
    return `<div class="${cls}"${drop}>${n > 1 ? `<span class="pen-tag"><b>${n}</b>${g.herd ? `${COW} manada` : ''}</span>` : ''}${g.answers.map((a) => answerChip(st, a)).join('')}</div>`;
  }

  function compareView(st) {
    const tie = !st.groups.some((g) => g.herd);
    const note = tie ? `Do jeito que está, dá empate no topo: ${st.missing.length ? 'só quem não respondeu' : 'ninguém'} ganha vaquinha.` : 'Quando a mesa concordar com os cercados, qualquer um conta.';
    const lead = !st.inRound ? 'Você chegou no meio desta pergunta: só assiste.'
      : S.pick ? 'Agora toque no cercado para onde ela vai, ou em <b>criar outro cercado</b>. Tocar nela de novo desiste.'
      : 'Respostas que querem dizer a mesma coisa vão para o mesmo cercado. <b>Arraste</b> a resposta, ou toque nela e depois no cercado.';
    return play(st, {
      pasto: false, // quem respondeu o quê já está nos cercados
      title: 'Abram a porteira',
      lead,
      piece: `${sign(st.question)}<div class="pens${st.groups.reduce((n, g) => n + g.answers.length, 0) > TWO_LINES ? ' crowd' : ''}">${st.groups.map((g) => penView(st, g)).join('')}</div>`,
      buttons: st.inRound
        ? `
          <div class="gate">
            <div class="pen pen-new" data-action="dropPen" data-id="" role="button" tabindex="0">${S.pick ? 'Toque aqui para criar outro cercado' : 'Solte aqui para criar outro cercado'}</div>
            <button class="btn btn-go" data-action="count">Contar a manada</button>
            <p class="dock-note${tie ? ' tie' : ''}">${note}</p>
          </div>`
        : isStuck(st) ? '<button class="btn btn-go" data-action="count">Contar assim mesmo</button>' : waiting('Você entra na próxima pergunta'),
    });
  }

  function resultView(st) {
    const L = st.last;
    const herd = L.groups.find((g) => g.key === L.herd);
    const others = L.groups.filter((g) => g !== herd);
    const answered = L.groups.flatMap((g) => g.members);
    const absent = L.cowed.filter((id) => !answered.includes(id));
    const inRound = answered.includes(st.me);
    const mine = L.cowed.includes(st.me);

    const item = (what, ids, cow) => `<li style="--len:${what.length}"><span><b>${h(what)}</b><small>${ids.map((id) => h(nameOf(st, id))).join(', ')}</small></span>${cow ? `<span class="cow-pop" aria-hidden="true">${COW}</span>` : ''}</li>`;
    const block = (title, items) => (items.length ? `<div class="outs"><p class="section-title">${title}</p><ul>${items.join('')}</ul></div>` : '');
    const answers = others.map((g) => item(g.texts[0], g.members, herd));
    const silent = absent.length ? [item(absent.length > 1 ? 'não responderam' : 'não respondeu', absent, true)] : [];

    const big = herd ? herd.texts[0] : 'Sem manada';
    const said = !herd ? (L.cowed.length ? 'Só quem não respondeu ganha vaquinha.' : 'Ninguém ganha vaquinha nesta.')
      : `${herd.members.length} de ${answered.length} responderam isso${herd.texts.some((t) => t !== big) ? ` (${[...new Set(herd.texts)].map(h).join(', ')})` : ''}.`;
    return play(st, {
      piece: `
        ${sign(st.question)}
        <div class="verdict ${herd && inRound ? (mine ? 'out' : 'in') : ''}" style="--len:${big.length}">
          <span class="label">${herd ? 'A manada foi' : 'Empate no topo'}</span>
          <p class="big">${h(big)}</p>
          <p class="said">${said}</p>
          ${herd && inRound ? `<p class="me-line">${mine ? `Você ficou fora da manada: +1 ${COW}` : 'Você seguiu a manada.'}</p>` : ''}
        </div>
        ${herd ? block('Ganharam uma vaquinha', [...answers, ...silent]) : block('As respostas', answers) + block('Ganharam uma vaquinha', silent)}`,
      buttons: `<button class="btn btn-go" data-action="next">${nextLabel(st)}</button>`,
    });
  }

  function endView(st) {
    const rank = ranking(st);
    const best = rank[0].cows;
    const winners = rank.filter((p) => p.cows === best);
    const played = st.history.length;
    const over = played > 0 && !st.early; // encerrada antes do fim, ninguém vence
    const count = played === 1 ? 'Foi 1 pergunta' : `Foram ${played} perguntas`;
    const title = !over ? 'Partida encerrada' : winners.length === 1 ? `${h(winners[0].name)} venceu` : `Empate: ${list(winners.map((p) => h(p.name)))}`;
    return `
      <section class="stage final">
        ${over ? '<p class="trophy" aria-hidden="true">🏆</p>' : ''}
        <h2>${title}</h2>
        <p class="lead">${over ? `Quem tem menos vaquinhas vence. ${count}.` : played ? `${count}, e ninguém venceu: a partida parou antes do fim.` : 'Nenhuma pergunta chegou a ser contada.'}</p>
        <ol class="rank">${rank
          .map((p, i) => `<li class="${over && p.cows === best ? 'win' : ''}"><span class="pos">${i + 1}</span>${dot(p)}<span class="pn">${h(p.name)}</span><span class="pc">${p.cows ? COW.repeat(Math.min(p.cows, 8)) + (p.cows > 8 ? `<b>+${p.cows - 8}</b>` : '') : 'nenhuma'}</span></li>`)
          .join('')}</ol>
        ${played ? `<details class="howto"><summary>Todas as perguntas</summary><ol class="history">${st.history
          .map((e) => `<li><span class="hq">${h(e.question)}</span>${e.mesa ? '' : `<span class="ha">${e.herdText ? `Manada: <b>${h(e.herdText)}</b> (${e.herdSize})` : 'Empate, sem manada'}</span>`}${e.cowed.length ? `<span class="hc">${COW} ${e.cowed.map(h).join(', ')}</span>` : ''}</li>`)
          .join('')}</ol></details>` : ''}
        ${isHost(st) ? `<div class="block"><p class="section-title">Próxima partida</p>${modePicker(st)}${roundsPicker(st)}</div>` : ''}
        <div class="troca">${trocaBtn('btn btn-line')}</div>
      </section>
      <footer class="dock">${isHost(st) ? '<button class="btn btn-go" data-action="restart">Jogar de novo</button>' : waiting(`Esperando ${h(nameOf(st, st.hostId))} começar outra`)}</footer>`;
  }

  function gameView(st) {
    if (showsPlaca(st)) return placaView(st);
    return { lobby: lobbyView, answer: answerView, show: st.inRound ? cowsView : lateView, compare: compareView, result: resultView, end: endView }[st.phase](st);
  }

  // ---------- redesenho ----------

  function screenKey(st) {
    return `${st.phase}:${st.step}:${st.myAnswer ? 'sent' : ''}:${S.showTab}`;
  }

  function before(st, moved) {
    const old = S.shown;
    S.shown = st;
    if (moved) {
      // Na mesa a rodada fecha e a próxima já começa: avisa quem levou vaquinha.
      if (old && old.phase === 'show' && st.history.length > old.history.length) {
        const names = st.lastCowed.map((id) => (id === st.me ? 'você' : nameOf(st, id)));
        // com muita gente, os nomes cobririam a tela: a conta de cada um está na aba "Mesa"
        const who = names.length <= 6 ? names.join(', ') : names.includes('você') ? `você e mais ${names.length - 1} pessoas` : `${names.length} pessoas`;
        toast(names.length ? `${COW} +1 para ${who}` : 'Ninguém levou vaquinha');
      }
      S.showTab = 'placa';
      S.pick = null;
      delete S.drafts.answer;
    } else if (old.rev !== st.rev) {
      // mexeram nas vaquinhas ou nos cercados com uma pergunta aberta: ela já não mostra o que a mesa vê
      document.querySelectorAll('.ask-dialog[data-at]').forEach((d) => {
        d.close('no');
        rest(); // o toque que vinha para a pergunta não cai na lista que estava embaixo
      });
    }
    // a placa e o carimbo só animam quando aparecem, não a cada novidade
    S.placaFresh = screenKey(st) !== S.screenKey;
    S.stampSeen = !S.placaFresh && meP(old).marked;
  }

  function after(st, { changed }) {
    document.documentElement.classList.toggle('has-placa', showsPlaca(st));
    document.documentElement.classList.toggle('is-picking', Boolean(S.pick));
    if (changed && matchMedia('(pointer: fine)').matches && !$app.contains(document.activeElement)) {
      const field = $app.querySelector('#answerIn');
      if (field) field.focus({ preventScroll: true });
    }
  }

  // ---------- toques e campos ----------

  function sendAnswer(form, st) {
    const text = (S.drafts.answer || '').trim();
    if (!text) return toast('Escreva sua resposta.');
    document.activeElement.blur();
    if (st.mode === 'mesa') {
      keepAnswer(st, text);
      act('answer', { done: true });
    } else {
      act('answer', { text });
    }
  }

  const penOf = (st, id) => st.groups.find((g) => g.answers.some((a) => a.pid === id));

  /** Leva a resposta para o cercado onde está `into` ou, sem `into`, para um só dela. */
  function move(st, id, into) {
    const from = penOf(st, id);
    if (into ? penOf(st, into) !== from : from.answers.length > 1) act('group', { answer: id, with: into || null });
  }

  /** Tocar numa resposta escolhe; tocar noutro cercado (ou numa resposta dele) leva ela para lá. */
  function tapPen(el, st) {
    if (Date.now() < quietUntil) return;
    const { action, id } = el.dataset;
    const picked = S.pick;
    if (action === 'pickAns' && (!picked || penOf(st, picked) === penOf(st, id))) {
      S.pick = picked === id ? null : id;
    } else {
      if (!picked) return;
      S.pick = null;
      move(st, picked, id);
    }
    render();
  }

  const actions = {
    setMode(el) { act('setMode', { mode: el.dataset.mode }); },
    setRounds(el) { act('setRounds', { rounds: Number(el.dataset.n) }); },
    async swap() {
      if (await ask('Trocar a pergunta? As respostas que já chegaram são apagadas.', 'Sim', { noLabel: 'Cancelar' })) act('swap');
    },
    unanswer(el, st) {
      S.drafts.answer = st.myAnswer === OTHER_PHONE ? '' : st.myAnswer;
      act('unanswer');
    },
    cowsTab() {
      S.showTab = 'cows';
      render();
    },
    placaTab() {
      S.showTab = 'placa';
      render();
    },
    markCow(el) { act('mark', { player: el.dataset.id, on: el.dataset.on === 'true' }); },
    async close(el, st) {
      const marked = st.players.filter((p) => p.marked);
      const who = marked.map((p) => (p.id === st.me ? 'você' : p.name)).join(', ');
      const absent = st.missing.map((id) => nameOf(st, id));
      const msg = (marked.length
        ? `${COW} Leva${marked.length > 1 ? 'm' : ''} vaquinha: ${who}.`
        : 'Ninguém da mesa leva vaquinha nesta pergunta.')
        + (absent.length ? ` E ${absent.join(', ')}, que não ${absent.length > 1 ? 'responderam' : 'respondeu'}.` : '')
        + ' Tudo certo?';
      if (await ask(msg, nextLabel(st))) act('close', { rev: st.rev });
    },
    pickAns: tapPen,
    dropPen: tapPen,
    async count(el, st) {
      if (await ask('Contar a manada assim? Depois não dá para mexer nos cercados.', 'Contar', { noLabel: 'Cancelar' })) act('count', { rev: st.rev });
    },
  };

  // ---------- arrastar respostas entre cercados ----------
  // Ponteiro (dedo ou mouse): segura a resposta, arrasta e solta noutro cercado para juntar, ou
  // na área "criar outro cercado" para separar. Um toque sem arrastar é com o clique (tapPen).

  let drag = null;
  let quietUntil = 0; // o clique que vem depois do arrasto não é um toque

  function penAt(x, y) {
    const el = document.elementFromPoint(x, y);
    return el && el.closest('.pen');
  }

  function markTarget(pen) {
    $app.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
    if (pen && !pen.contains(drag.el)) pen.classList.add('drop-on');
  }

  /** Com muita gente os cercados não cabem: perto da borda do palco, ele rola. */
  function autoScroll(y) {
    const palco = drag.el.closest('.palco');
    const { top, bottom } = palco.getBoundingClientRect();
    if (y < top + 40) palco.scrollTop -= 12;
    else if (y > bottom - 40) palco.scrollTop += 12;
  }

  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.ans.grab');
    // um dedo por vez: segundo dedo (ou a palma) não rouba o arrasto do primeiro
    if (drag || !el || !e.isPrimary || e.button > 0) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* ok */ }
    drag = { el, x0: e.clientX, y0: e.clientY, ghost: null, pointer: e.pointerId, step: S.state.step };
  });

  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.pointer) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
      const r = drag.el.getBoundingClientRect();
      drag.dx = drag.x0 - r.left;
      drag.dy = drag.y0 - r.top;
      drag.ghost = drag.el.cloneNode(true);
      drag.ghost.classList.add('ghost');
      // fora do palco, a letra não se mede mais por ele
      Object.assign(drag.ghost.style, { width: `${r.width}px`, fontSize: getComputedStyle(drag.el).fontSize });
      document.body.append(drag.ghost);
      drag.el.classList.add('dragging');
      document.documentElement.classList.add('is-dragging');
      buzz(15);
    }
    e.preventDefault();
    drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px) rotate(-3deg)`;
    const pen = penAt(e.clientX, e.clientY);
    markTarget(pen);
    if (!pen || !pen.matches('.pen-new')) autoScroll(e.clientY);
  }, { passive: false });

  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.pointer) return;
    const d = drag;
    drag = null;
    if (!d.ghost) return; // foi um toque: redesenhar aqui perderia o clique
    // Acha o alvo antes de esconder a área "criar outro cercado": escondida, o dedo cairia no
    // que estiver atrás dela.
    const pen = cancel ? null : penAt(e.clientX, e.clientY);
    d.ghost.remove();
    document.documentElement.classList.remove('is-dragging');
    quietUntil = Date.now() + 400;
    S.pick = null;
    // a fase pode ter andado enquanto arrastava
    if (pen && !pen.contains(d.el) && S.state && S.state.step === d.step) {
      const into = pen.dataset.id;
      // o cercado se acha por uma resposta dele: se ela mudou de lugar enquanto o dedo estava na tela, já não é o mesmo
      if (into && penOf(S.onScreen, into).key !== penOf(S.state, into).key) toast('Mexeram nesse cercado. Confira e tente de novo.');
      else move(S.state, d.el.dataset.id, into);
    }
    render();
  }
  document.addEventListener('pointerup', (e) => endDrag(e, false));
  document.addEventListener('pointercancel', (e) => endDrag(e, true));
  document.addEventListener('lostpointercapture', (e) => endDrag(e, true));
  window.addEventListener('blur', () => drag && endDrag({ pointerId: drag.pointer }, true));

  // Teclado: Enter/Espaço numa resposta ou cercado vale como toque.
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-action]')) {
      e.preventDefault();
      e.target.click();
    }
  });

  start();
})();
