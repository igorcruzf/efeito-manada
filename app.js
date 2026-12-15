// Efeito manada — interface. Renderiza a visão de cada jogador a partir da sala compartilhada.
(() => {
  'use strict';

  const $app = document.getElementById('app');
  const $toast = document.getElementById('toast');
  const params = new URLSearchParams(location.search);

  const S = {
    room: null, // sala aberta (salas.js)
    state: null, // visão deste jogador
    joining: null, // { name } enquanto procura a sala para entrar
    claim: null, // jogador com o mesmo nome: "é você?"
    drafts: { name: localStorage.getItem('manada:name') || '', code: (params.get('sala') || '').toUpperCase().slice(0, 4) },
    homeMode: params.get('sala') ? 'join' : 'create',
    homeError: '',
    screenKey: '',
    lastNeed: false,
    showTab: 'placa', // na mesa: 'placa' (celular deitado com a resposta) ou 'cows' (dar vaquinhas)
    prevPhase: null,
  };

  // ---------- util ----------

  const h = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const initial = (name) => h((name || '?').trim().charAt(0).toUpperCase());
  const COW = '🐄';
  const cowsText = (n) => `${n} ${n === 1 ? 'vaquinha' : 'vaquinhas'}`;

  let toastTimer;
  // Muda quando a fase anda e quando alguém mexe nas vaquinhas/cercados: a caixa de confirmação
  // aberta fecha sozinha e a ação sai com o que a pessoa realmente viu.
  const phaseKey = () => (S.state ? `${S.state.step}:${S.state.rev}` : null);
  // Confirmação dentro da página: o confirm() nativo é bloqueado em alguns navegadores embutidos
  // (link aberto dentro de outro app) e a pergunta some sem a pessoa conseguir responder.
  // A resposta só vale para o momento da pergunta: se a partida andou enquanto a caixa estava
  // aberta, o "Sim" não faz nada (a ação sairia carimbada com a fase nova).
  // anyPhase: perguntas que não dependem da fase (sair, tirar alguém).
  function ask(message, okLabel = 'Sim', { anyPhase = false, noLabel = 'Cancelar' } = {}) {
    const at = phaseKey();
    return new Promise((resolve) => {
      const d = document.createElement('dialog');
      if (typeof d.showModal !== 'function') return resolve(confirm(message)); // navegador sem <dialog>
      d.className = 'ask-dialog';
      // a partida andou com a caixa aberta (outra pessoa já seguiu): ela fecha sozinha
      if (!anyPhase) d.dataset.at = String(at);
      d.innerHTML = '<p class="ask-msg"></p><div class="ask-actions"><button class="btn btn-line" type="button" value="no">Cancelar</button><button class="btn btn-go" type="button" value="yes"></button></div>';
      d.querySelector('.ask-msg').textContent = message;
      d.querySelector('[value=yes]').textContent = okLabel;
      d.querySelector('[value=no]').textContent = noLabel;
      d.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (b) return d.close(b.value);
        const r = d.getBoundingClientRect();
        const inside = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
        if (!inside) d.close('no'); // tocou fora da caixa
      });
      d.addEventListener('close', () => {
        d.remove();
        const yes = d.returnValue === 'yes';
        const moved = !anyPhase && phaseKey() !== at;
        if (yes && moved) toast('A partida andou enquanto você decidia. Confira e tente de novo.');
        resolve(yes && !moved);
      });
      document.body.append(d);
      d.showModal();
      d.querySelector('[value=no]').focus(); // Enter sem querer não confirma nada destrutivo
    });
  }

  function toast(msg) {
    $toast.textContent = msg;
    $toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
  }

  const basePath = location.pathname.replace(/index\.html$/, '');
  const passaBtn = (id) => (window.Mesa ? Mesa.botaoPassa(id, 'kick-btn') : ''); // "Passar a organização", só para quem organiza
  const trocaBtn = (cls) => (window.Mesa ? Mesa.botao(cls) : ''); // "Trocar de jogo"
  const inviteUrl = (code) => `${location.origin}${basePath}?sala=${code}`;

  function act(type, data) {
    if (!S.room) return;
    try {
      // toda ação diz de qual passo ela é (as regras recusam ação de fase que já passou)
      S.room.act(type, { step: S.state ? S.state.step : 0, ...data });
    } catch (e) {
      toast(e.message);
    }
  }

  // ---------- sala ----------
  // A partida vive em todos os celulares (biblioteca salas.js, em vendor/): ninguém precisa ficar
  // com a página aberta, quem fecha a aba volta como o mesmo jogador, e quem some vira ausente
  // para o jogo não ficar esperando.

  const QUESTIONS = window.MANADA_PERGUNTAS;
  const GAME = ManadaGame.definition(QUESTIONS);
  const RESUME_MS = 12 * 60 * 60 * 1000;

  function roomOptions() {
    // Para testar com um retransmissor local: ?brokers=ws://localhost:3901/mqtt (só em localhost).
    // ?away=5 encurta o tempo até alguém virar ausente (segundos), também só para testes locais.
    if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return {};
    const opts = {};
    if (params.get('brokers')) opts.brokers = params.get('brokers').split(',');
    if (params.get('away')) opts.awayAfterMs = Number(params.get('away')) * 1000;
    return opts;
  }

  function openRoom(code, joining) {
    closeRoom();
    const room = new Salas.Room(GAME, code, roomOptions());
    S.room = room;
    S.joining = joining || null;
    room.subscribe(onRoomChange);
    if (window.Mesa) Mesa.conecta(GAME.id, room, { convite: inviteUrl(room.code) });
    room.start().catch((e) => {
      if (S.room === room) goHome('', e.message);
    });
    const keep = ['brokers', 'away'].filter((k) => params.get(k)).map((k) => `&${k}=${encodeURIComponent(params.get(k))}`).join('');
    history.replaceState(null, '', `${basePath}?sala=${room.code}${keep}`);
    onRoomChange();
    return room;
  }

  function closeRoom() {
    if (window.Mesa) Mesa.desconecta();
    if (S.room) S.room.close();
    S.room = null;
    S.state = null;
    S.joining = null;
    S.claim = null;
    S.peopleOpen = false;
  }

  function goHome(code, error) {
    closeRoom();
    S.homeMode = code ? 'join' : 'create';
    S.drafts.code = code || '';
    S.homeError = error || '';
    history.replaceState(null, '', basePath);
    render();
  }

  function onRoomChange() {
    const room = S.room;
    if (!room || S.creating) return;
    const cur = room.current;
    if (!cur.player && S.joining) {
      // Entrando pelo código: espera achar a sala.
      if (cur.found === 'found') {
        const { name } = S.joining;
        S.joining = null;
        try {
          room.join(name);
          return;
        } catch (e) {
          if (e.code === 'name_taken' && e.player) S.claim = e.player;
          else return goHome(room.code, e.message);
        }
      } else if (cur.found === 'missing') {
        return goHome(room.code, 'Sala não encontrada. Confira o código.');
      }
    } else if (!cur.player && cur.removed) {
      return goHome('', cur.removed === 'kicked' ? 'A mesa votou para tirar você desta sala.' : 'Você saiu desta sala em outro aparelho.');
    } else if (!cur.player && !S.claim && cur.found === 'found') {
      // Voltei para uma sala da qual saí (ou me tiraram): entra de novo pelo início.
      return goHome(room.code, room.playerId ? 'Você não está mais nessa sala. Entre de novo.' : '');
    } else if (!cur.player && !S.claim && cur.found === 'missing') {
      return goHome('', 'Essa sala não existe mais. Crie uma nova.');
    }
    S.state = cur.player && cur.state ? { ...ManadaGame.viewFor(cur.state, cur.me, cur.roster, (id) => room.isOnline(id), QUESTIONS), code: room.code } : null;
    const st = S.state;
    if (st && st.mode === 'mesa' && (st.phase === 'answer' || st.phase === 'show')) {
      // Na mesa a resposta não sai do celular: vem do que ficou guardado aqui.
      const me = st.players.find((p) => p.id === st.me);
      st.myAnswer = me && me.answered ? localStorage.getItem(answerStore(st)) || OTHER_PHONE : null;
    }
    render();
  }

  // Resposta da mesa guardada só neste celular, por sala + pergunta.
  const OTHER_PHONE = '(no outro celular)';
  const answerStore = (st) => `manada:ans:${st.code}:${st.round}:${st.question}`;
  function keepAnswer(st, text) {
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('manada:ans:')) localStorage.removeItem(k);
      }
      localStorage.setItem(answerStore(st), text);
    } catch {
      toast('Este navegador não guardou sua resposta. Lembre dela para mostrar!');
    }
  }

  function createRoom(name, code = Salas.newCode()) {
    const room = openRoom(code);
    S.creating = true; // criar = dois eventos (sala + entrar); não reage ao primeiro sozinho
    try {
      room.create(name, {});
    } finally {
      S.creating = false;
    }
    onRoomChange();
  }

  // Sala em que este celular jogou por último (para o botão "Voltar para a sala").
  function lastRoom() {
    const r = Salas.recentRooms(GAME.id)[0];
    return r && r.playerId && Date.now() - r.at < RESUME_MS ? r : null;
  }

  // ---------- helpers de jogo ----------

  const meP = (st) => st.players.find((p) => p.id === st.me);
  const byId = (st, id) => st.players.find((p) => p.id === id);
  const nameOf = (st, id) => {
    const p = byId(st, id);
    return p ? p.name : 'Alguém';
  };
  const dot = (p) => `<span class="dot" style="--c:${p ? p.color : '#ddd'}">${initial(p ? p.name : '?')}</span>`;

  function needsMe(st) {
    if (st.phase === 'answer') return !st.myAnswer;
    return false;
  }

  // Ranking: menos vaquinhas na frente.
  const ranking = (st) => [...st.players].sort((a, b) => a.cows - b.cows || a.name.localeCompare(b.name));

  // ---------- componentes ----------

  function dock(inner) {
    return `<footer class="dock"><div class="dock-inner">${inner}</div></footer>`;
  }
  const waiting = (txt) => `<div class="waiting-text">${txt}<span class="dots" aria-hidden="true"></span></div>`;

  function progressView(st) {
    const n = Math.min(st.round, st.rounds);
    return `
      <div class="progress" aria-label="Pergunta ${n} de ${st.rounds}">
        <span>Pergunta <b>${n}</b> de ${st.rounds}</span>
        <span class="fence" aria-hidden="true"><i style="width:${(100 * n) / st.rounds}%"></i></span>
      </div>`;
  }

  // Pasto: cada pessoa com as vaquinhas que já ganhou e se já respondeu/deu pronto.
  function pastoView(st) {
    const tag = (p) => {
      if (st.phase === 'answer') return p.answered ? 'respondeu' : p.away ? 'ausente' : 'pensando';
      if (st.phase === 'compare') return p.answered ? '' : 'assiste';
      if (st.phase === 'show') return p.answered ? (p.marked ? `+1 ${COW}` : '') : 'assiste';
      return '';
    };
    const done = (p) => st.phase === 'answer' && p.answered;
    return `<ul class="pasto" aria-label="Jogadores e vaquinhas">${st.players
      .map((p) => `
        <li class="${[p.online ? '' : 'off', done(p) ? 'done' : '', p.id === st.me ? 'me' : ''].filter(Boolean).join(' ')}">
          ${dot(p)}<span class="pn">${h(p.name)}${p.id === st.me ? ' <small>(você)</small>' : ''}</span>
          <span class="pc" aria-label="${cowsText(p.cows)}">${p.cows ? `${COW}<b>${p.cows}</b>` : '<em>0</em>'}</span>
          ${tag(p) ? `<span class="tag">${tag(p)}</span>` : ''}
        </li>`)
      .join('')}</ul>`;
  }

  const questionCard = (q) => `<div class="placa-q"><span class="placa-pin" aria-hidden="true"></span><p>${h(q)}</p></div>`;

  // ---------- telas ----------

  function resumeView() {
    const r = lastRoom();
    if (!r) return '';
    return `
      <div class="panel resume">
        <p>Você estava na sala <b>${h(r.code)}</b>${r.name ? ` como <b>${h(r.name)}</b>` : ''}.</p>
        <button class="btn btn-go btn-wide" type="button" data-action="resume" data-code="${h(r.code)}">Voltar para a sala</button>
      </div>`;
  }

  function claimView() {
    const p = S.claim;
    return `
      <section class="stage">
        <h2>Já tem ${h(p.name)} nessa sala</h2>
        <p class="lead">É você em outro celular (ou abriu o site de novo)? Dá para continuar de onde parou.</p>
        <div class="split">
          <button class="btn btn-go btn-wide" data-action="claim">Sou eu, continuar como ${h(p.name)}</button>
          <div class="or">ou</div>
          <button class="btn btn-paper btn-wide" data-action="claimCancel">Não sou eu, usar outro nome</button>
        </div>
      </section>`;
  }

  function homeView() {
    const d = S.drafts;
    const join = S.homeMode === 'join';
    return `
      <header class="hero">
        <div class="herd-row" aria-hidden="true"><span>${COW}</span><span>${COW}</span><span>${COW}</span><span class="odd">${COW}</span></div>
        <h1 class="logo">Efeito <span>manada</span></h1>
        <p class="tagline">Não importa o que <b>você</b> acha. Responda o que <b>a maioria</b> vai responder. Quem fica fora da manada ganha uma vaquinha.</p>
      </header>
      ${resumeView()}
      <form class="panel home-form" data-form="home" novalidate>
        <label class="field"><span>Seu nome</span>
          <input class="input" data-draft="name" maxlength="18" autocomplete="nickname" placeholder="Como te chamam?" enterkeyhint="go" value="${h(d.name)}">
        </label>
        ${join ? `
          <label class="field"><span>Código da sala</span>
            <input class="input input-code" data-draft="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="ABCD" enterkeyhint="go" value="${h(d.code)}">
          </label>` : ''}
        ${S.homeError ? `<p class="err" role="alert">${h(S.homeError)}</p>` : ''}
        <div class="split">
          ${join
            ? `<button class="btn btn-go btn-wide" type="submit">Entrar na sala</button>
               <div class="or">ou</div>
               <button class="btn btn-paper btn-wide" type="button" data-action="mode" data-mode="create">Criar uma sala nova</button>`
            : `<button class="btn btn-go btn-wide" type="submit">Criar sala</button>
               <div class="or">ou</div>
               <button class="btn btn-paper btn-wide" type="button" data-action="mode" data-mode="join">Entrar com código</button>`}
        </div>
      </form>
      <details class="howto">
        <summary>Como se joga</summary>
        <ol class="steps">
          <li><span>Cada pessoa abre o site no próprio celular e entra na mesma sala. Precisa de 3 ou mais.</span></li>
          <li><span>Sai uma pergunta, tipo “Qual o melhor sabor de pizza?”. Cada um escreve em segredo a resposta que acha que <b>a maioria</b> vai dar.</span></li>
          <li><span>Quando todo mundo respondeu, cada um vira o celular deitado e mostra a resposta para a mesa.</span></li>
          <li><span>A resposta mais popular é a manada. Quem ficou fora dela leva uma vaquinha ${COW}: qualquer um dá, no próprio celular. Se der empate no topo, ninguém leva.</span></li>
          <li><span>No fim, quem tiver <b>menos vaquinhas</b> vence.</span></li>
        </ol>
        <p class="howto-note">Prefere sem mostrar os celulares? Na sala, escolha <b>Tudo online</b>: o app põe as respostas em cercados, vocês arrastam as que querem dizer a mesma coisa (“muçarela” e “mussarela”) e ele conta a manada.</p>
      </details>
      <a class="igoteca-link" href="https://igorcruzf.github.io/">Mais jogos na <b>Igoteca</b></a>`;
  }

  function lobbyView(st) {
    const isHost = st.me === st.hostId;
    const host = byId(st, st.hostId);
    const present = st.players.filter((p) => !p.away).length;
    const missing = Math.max(0, st.minPlayers - present);
    return `
      <section class="stage">
        <h2>Chame a manada</h2>
        <p class="lead">Quem for jogar entra pelo link ou digita o código no site. Se alguém fechar o app, é só abrir de novo: volta para a mesma sala.</p>
        <div class="code-tiles" aria-label="Código da sala ${st.code.split('').join(' ')}">${st.code.split('').map((c) => `<span>${c}</span>`).join('')}</div>
        <div class="block convite"><button class="btn btn-line" data-action="share">Convidar</button>${trocaBtn('btn btn-line')}</div>
        <div class="block">
          <p class="section-title">Como vão jogar</p>
          ${isHost
            ? modePicker(st)
            : `<p class="mode-line"><b>${MODES[st.mode].name}.</b> ${MODES[st.mode].desc}</p>`}
        </div>
        <div class="block">
          <p class="section-title">Quantas perguntas</p>
          ${isHost
            ? roundsPicker(st)
            : `<p class="mode-line"><b>${st.rounds} perguntas.</b> Quem organiza escolhe.</p>`}
        </div>
        <div class="block">
          <p class="section-title">${st.players.length} ${st.players.length === 1 ? 'pessoa na sala' : 'pessoas na sala'}</p>
          <ul class="people">${st.players
            .map((p) => `<li class="${p.online && !p.away ? '' : 'off'}">${dot(p)}${h(p.name)}<span class="meta">${[p.id === st.me ? 'você' : '', p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão'].filter(Boolean).join(', ')}</span></li>`)
            .join('')}</ul>
        </div>
      </section>
      ${dock(
        isHost
          ? `<button class="btn btn-go btn-wide" data-action="start" ${missing ? 'disabled' : ''}>${missing ? `Falta${missing > 1 ? 'm' : ''} ${missing} ${missing > 1 ? 'pessoas' : 'pessoa'} para começar` : 'Começar partida'}</button>`
          : waiting(`Esperando ${h(host ? host.name : 'quem organiza')} começar`)
      )}`;
  }

  function answerView(st) {
    const isHost = st.me === st.hostId;
    const pending = st.players.filter((p) => !p.answered && !p.away);
    const swap = isHost ? `<p class="swap"><button class="link" data-action="swap">Trocar esta pergunta</button></p>` : '';
    if (st.myAnswer) {
      const others = pending.filter((p) => p.id !== st.me);
      return `
        <section class="stage">
          ${questionCard(st.question)}
          <div class="my-answer"><span class="label">Sua resposta</span><b>${h(st.myAnswer)}</b></div>
          <p class="sent">Dá para trocar até todo mundo responder. <button class="link" data-action="unanswer">Trocar resposta</button></p>
          ${swap}
        </section>
        ${dock(waiting(others.length ? `Faltam ${others.map((p) => h(p.name)).join(', ')}` : st.mode === 'online' ? 'Abrindo a porteira' : 'Virando as placas'))}`;
    }
    return `
      <section class="stage">
        ${questionCard(st.question)}
        <p class="lead center">Responda o que <b>a maioria</b> vai responder, não o que você acha.</p>
        <form class="block" id="answerForm" data-form="answer" novalidate>
          <label class="sr" for="answerIn">Sua resposta</label>
          <input id="answerIn" class="answer-input" data-draft="answer" maxlength="40" autocomplete="off" spellcheck="false" enterkeyhint="send" placeholder="sua resposta">
        </form>
        ${swap}
      </section>
      ${dock(`<button class="btn btn-go btn-wide" type="submit" form="answerForm">Enviar resposta</button>`)}`;
  }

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

  // Na mesa: o celular vira uma placa deitada com a minha resposta, para a mesa comparar.
  function showView(st) {
    const me = byId(st, st.me);
    const lastQ = st.round >= st.rounds || st.deckLeft === 0;
    if (!st.inRound) {
      return `
        <section class="stage">
          ${questionCard(st.question)}
          <p class="lead center">Você chegou no meio desta pergunta. A mesa está mostrando as respostas: na próxima você joga.</p>
        </section>
        ${dock(st.me === st.hostId && !st.players.some((p) => p.answered && !p.away)
          ? `<button class="btn btn-go btn-wide" data-action="close">Pular para a próxima</button>`
          : waiting('A mesa está dando as vaquinhas'))}`;
    }
    if (S.showTab === 'placa') {
      const mine = me && me.marked;
      return `
        <div class="placa-wrap" style="--c:${me ? me.color : '#FFD84D'}">
          <div class="placa${S.placaFresh ? ' fresh' : ''}">
            <div class="placa-top">${dot(me)}${h(me ? me.name : '')}${S.room && S.room.status !== 'online' ? '<span class="placa-conn">Reconectando…</span>' : ''}<span class="placa-q-small">${h(st.question)}</span></div>
            <div class="placa-ans"><span class="pa-txt${st.myAnswer === OTHER_PHONE ? ' other' : ''}" data-fit>${h(st.myAnswer)}</span>${mine ? `<span class="placa-stamp${S.stampSeen ? '' : ' fresh'}" role="img" aria-label="Levou vaquinha">${COW}</span>` : ''}</div>
            <div class="placa-bar">
              <p class="placa-help">Mostre o celular para a mesa. Quem ficou fora da manada leva uma vaquinha.</p>
              <button class="btn placa-btn" data-action="cowsTab">Dar vaquinhas</button>
            </div>
          </div>
        </div>`;
    }
    const inRound = st.players.filter((p) => p.answered);
    return `
      <section class="stage">
        ${questionCard(st.question)}
        <h2 class="center">Quem ficou fora da manada?</h2>
        <p class="lead center">Toque em quem leva vaquinha. Deu empate no topo? Ninguém leva.</p>
        <ul class="cow-list">${inRound
          .map((p) => `
            <li>
              ${dot(p)}<span class="cl-name">${h(p.name)}${p.id === st.me ? ' <small>(você)</small>' : ''}</span>
              <button class="cow-toggle${p.marked ? ' on' : ''}" data-action="markCow" data-id="${h(p.id)}" data-on="${!p.marked}" aria-pressed="${p.marked}">${p.marked ? `${COW} Levou` : `Dar ${COW}`}</button>
            </li>`)
          .join('')}</ul>
        <p class="center"><button class="link" data-action="placaTab">Mostrar minha resposta de novo</button></p>
      </section>
      ${dock(`<button class="btn btn-go btn-wide" data-action="close">${lastQ ? 'Ver quem venceu' : 'Próxima pergunta'}</button>`)}`;
  }

  function fitPlacas() {
    $app.querySelectorAll('[data-fit]').forEach((el) => {
      const box = el.parentElement;
      const W = box.clientWidth * 0.9;
      const H = box.clientHeight * 0.8;
      el.style.fontSize = '100px';
      const size = Math.min((100 * W) / el.scrollWidth, (100 * H) / el.scrollHeight, 260);
      el.style.fontSize = `${Math.max(24, Math.floor(size))}px`;
    });
  }
  window.addEventListener('resize', fitPlacas);
  window.addEventListener('orientationchange', () => setTimeout(fitPlacas, 200));
  if (document.fonts) document.fonts.ready.then(fitPlacas);

  function compareView(st) {
    const can = st.inRound;
    const groups = st.groups
      .map((g) => {
        const chips = g.answers
          .map((a) => {
            const p = byId(st, a.pid);
            const inner = `<span class="at">${h(a.text)}</span><span class="ab">${h(p ? p.name : '?')}</span>`;
            if (!can) return `<span class="ans" style="--c:${p ? p.color : '#ddd'}">${inner}</span>`;
            const on = S.pick === a.pid;
            return `<span class="ans grab${on ? ' sel' : ''}" style="--c:${p ? p.color : '#ddd'}" data-pid="${h(a.pid)}" data-action="pickAns" role="button" tabindex="0" aria-pressed="${on}">${inner}</span>`;
          })
          .join('');
        return `
          <div class="pen${g.herd ? ' herd' : ''}${S.pick && g.answers.some((a) => a.pid === S.pick) ? ' has-sel' : ''}" data-drop="${h(g.answers[0].pid)}" data-size="${g.answers.length}"${can ? ` data-action="dropPen" role="button" tabindex="0" aria-label="Cercado com ${g.answers.length}"` : ''}>
            <div class="pen-head"><span class="pen-n">${g.answers.length}</span>${g.herd ? `<span class="pen-badge">${COW} manada</span>` : ''}</div>
            <div class="pen-body">${chips}</div>
          </div>`;
      })
      .join('');
    const tie = !st.groups.some((g) => g.herd);
    const bottom = can
      ? `<button class="btn btn-go btn-wide" data-action="count">Contar a manada</button><p class="dock-note">Quando a mesa concordar com os cercados, qualquer um conta.</p>`
      : st.me === st.hostId && !st.players.some((p) => p.answered && !p.away)
        ? `<button class="btn btn-go btn-wide" data-action="count">Contar assim mesmo</button>`
        : waiting('Você entra na próxima pergunta');
    return `
      <section class="stage">
        ${questionCard(st.question)}
        <h2 class="center">Abram a porteira</h2>
        <p class="lead center">${can
          ? (S.pick
            ? 'Agora toque no cercado para onde ela vai, ou em <b>criar outro cercado</b>. Tocar nela de novo desiste.'
            : 'Respostas que querem dizer a mesma coisa vão para o mesmo cercado. <b>Arraste</b> uma resposta para outro cercado, ou para fora para criar um novo. Também dá para tocar nela e depois no cercado.')
          : 'Você chegou no meio desta pergunta: só assiste.'}</p>
        ${tie ? `<p class="tie-note">Do jeito que está, dá empate no topo: ninguém ganha vaquinha.</p>` : ''}
        <div class="block pens">${groups}</div>
        ${can ? `<div class="pen pen-new" data-drop="" data-action="dropPen" role="button" tabindex="0">${S.pick ? 'Toque aqui para criar outro cercado' : 'Solte aqui para criar outro cercado'}</div>` : ''}
      </section>
      ${dock(bottom)}`;
  }

  function resultView(st) {
    const L = st.last;
    const herd = L.groups.find((g) => g.key === L.herd);
    const mine = L.cowed.includes(st.me);
    const inRound = L.groups.some((g) => g.members.includes(st.me));
    const last = st.round >= st.rounds || st.deckLeft === 0;
    let verdict;
    if (!herd) verdict = `<span class="label">Empate no topo</span><p class="big">Sem manada</p><p class="said">${L.cowed.length ? 'Só quem não respondeu ganha vaquinha.' : 'Ninguém ganha vaquinha nesta.'}</p>`;
    else verdict = `<span class="label">A manada foi</span><p class="big">${h(herd.texts[0])}</p><p class="said">${herd.members.length} de ${L.groups.reduce((n, g) => n + g.members.length, 0)} responderam isso${herd.texts.some((t) => t !== herd.texts[0]) ? ` (${[...new Set(herd.texts)].map(h).join(', ')})` : ''}.</p>`;
    const cowed = L.cowed.length
      ? `<div class="block cowed"><p class="section-title">Ganharam uma vaquinha</p><ul>${L.cowed.map((id) => `<li>${dot(byId(st, id))}${h(nameOf(st, id))}<span class="cow-pop" aria-hidden="true">${COW}</span></li>`).join('')}</ul></div>`
      : '';
    const others = L.groups
      .filter((g) => g !== herd)
      .map((g) => `<li><b>${h(g.texts[0])}</b><span>${g.members.map((id) => h(nameOf(st, id))).join(', ')}</span></li>`)
      .join('');
    return `
      <section class="stage">
        ${questionCard(st.question)}
        <div class="verdict ${herd ? (mine ? 'out' : inRound ? 'in' : '') : 'tie'}">
          ${verdict}
          ${herd && inRound ? `<p class="me-line">${mine ? `Você ficou fora da manada: +1 ${COW}` : 'Você seguiu a manada.'}</p>` : ''}
        </div>
        ${cowed}
        ${others ? `<div class="block"><p class="section-title">${herd ? 'Fora da manada' : 'As respostas'}</p><ul class="others">${others}</ul></div>` : ''}
      </section>
      ${dock(`<button class="btn btn-go btn-wide" data-action="next">${last ? 'Ver quem venceu' : 'Próxima pergunta'}</button>`)}`;
  }

  function endView(st) {
    const isHost = st.me === st.hostId;
    const host = byId(st, st.hostId);
    const rank = ranking(st);
    const best = rank.length ? rank[0].cows : 0;
    const winners = rank.filter((p) => p.cows === best);
    const title = winners.length === 1 ? `${h(winners[0].name)} venceu` : `Empate: ${winners.map((p) => h(p.name)).join(' e ')}`;
    return `
      <section class="stage final">
        <p class="trophy" aria-hidden="true">🏆</p>
        <h2>${st.history.length ? title : 'Partida encerrada'}</h2>
        <p class="lead center">${st.history.length ? `Quem tem menos vaquinhas vence. Foram ${st.history.length} ${st.history.length === 1 ? 'pergunta' : 'perguntas'}.` : 'Nenhuma pergunta chegou a ser contada.'}</p>
        <ol class="rank">${rank
          .map((p, i) => `<li class="${p.cows === best ? 'win' : ''}"><span class="pos">${i + 1}</span>${dot(p)}<span class="pn">${h(p.name)}</span><span class="pc">${p.cows ? COW.repeat(Math.min(p.cows, 8)) + (p.cows > 8 ? `<b>+${p.cows - 8}</b>` : '') : 'nenhuma'}</span></li>`)
          .join('')}</ol>
        ${st.history.length ? `<details class="howto"><summary>Todas as perguntas</summary><ol class="history">${st.history
          .map((e) => `<li><span class="hq">${h(e.question)}</span>${e.mesa ? '' : `<span class="ha">${e.herdText ? `Manada: <b>${h(e.herdText)}</b> (${e.herdSize})` : 'Empate, sem manada'}</span>`}${e.cowed.length ? `<span class="hc">${COW} ${e.cowed.map(h).join(', ')}</span>` : ''}</li>`)
          .join('')}</ol></details>` : ''}
        ${isHost ? `<div class="block"><p class="section-title">Próxima partida</p>${modePicker(st)}${roundsPicker(st)}</div>` : ''}
        <div class="block troca">${trocaBtn('btn btn-line')}</div>
      </section>
      ${dock(isHost ? `<button class="btn btn-go btn-wide" data-action="restart">Jogar de novo</button>` : waiting(`Esperando ${h(host ? host.name : 'quem organiza')} começar outra`))}`;
  }

  function gameView(st) {
    const inGame = ['answer', 'show', 'compare', 'result'].includes(st.phase);
    const offline = S.room && S.room.status !== 'online';
    let body = '';
    switch (st.phase) {
      case 'lobby': body = lobbyView(st); break;
      case 'answer': body = answerView(st); break;
      case 'show': body = showView(st); break;
      case 'compare': body = compareView(st); break;
      case 'result': body = resultView(st); break;
      case 'end': body = endView(st); break;
    }
    return `
      <header class="topbar">
        <button class="roomchip" data-action="share" aria-label="Sala ${h(st.code)}. Tocar para enviar convite">Sala <b>${h(st.code)}</b></button>
        ${offline ? '<span class="conn">Reconectando…</span>' : ''}
        <span class="top-actions">
          <button class="leave" data-action="people" aria-expanded="${S.peopleOpen}">Pessoas</button>
          <button class="leave" data-action="leave">Sair</button>
        </span>
      </header>
      ${S.room && S.room.current.outdated ? '<div class="banner"><span>Este celular está com outra versão do jogo.</span> <button class="link" data-action="reload">Recarregar</button></div>' : ''}
      ${kickBanners(st)}
      ${inGame ? progressView(st) + pastoView(st) : ''}
      ${body}
      ${S.peopleOpen ? peopleSheet(st) : ''}`;
  }

  // ---------- tirar alguém da mesa (votação) ----------

  /** Votação em andamento em que eu ainda não votei: aviso para a mesa decidir junto. */
  function kickBanners(st) {
    if (!S.room) return '';
    return st.players
      .filter((p) => p.id !== st.me)
      .map((p) => ({ p, k: S.room.kickStatus(p.id) }))
      .filter(({ k }) => k.votes > 0 && !k.mine)
      .map(({ p, k }) => `<div class="banner"><span>Votação para tirar <b>${h(p.name)}</b> da mesa: ${k.votes} de ${k.needed}.</span> <button class="link" data-action="kick" data-id="${h(p.id)}" data-vote="true">Votar também</button></div>`)
      .join('');
  }

  function peopleSheet(st) {
    const others = st.players.filter((p) => p.id !== st.me);
    const fresh = S.peopleFresh;
    S.peopleFresh = false;
    const isHost = st.me === st.hostId;
    const inGame = ['answer', 'show', 'compare', 'result'].includes(st.phase);
    return `
      <div class="sheet-bg" data-action="peopleClose"></div>
      <section class="sheet${fresh ? ' fresh' : ''}" role="dialog" aria-label="Pessoas na mesa">
        <h3>Pessoas na mesa</h3>
        <p class="sheet-lead">Alguém foi embora ou o celular sumiu? A mesa vota: a pessoa sai com os votos de metade da mesa (pelo menos 2).</p>
        <ul class="kick-list">
          ${others.length ? others.map((p) => {
            const k = S.room.kickStatus(p.id);
            const status = [p.id === st.hostId ? 'organiza' : '', p.away ? 'ausente' : p.online ? '' : 'sem conexão'].filter(Boolean).join(', ');
            return `
              <li>
                ${dot(p)}
                <span class="kick-name">${h(p.name)}${status ? `<small>${status}</small>` : ''}${k.votes ? `<small>${k.votes} de ${k.needed} votos para sair</small>` : ''}</span>
                <button class="kick-btn${k.mine ? ' on' : ''}" data-action="kick" data-id="${h(p.id)}" data-vote="${!k.mine}">${k.mine ? 'Desfazer voto' : 'Votar para tirar'}</button>${passaBtn(p.id)}
              </li>`;
          }).join('') : '<li class="kick-empty">Só você por aqui.</li>'}
        </ul>
        ${isHost && inGame ? `<button class="btn btn-line" data-action="finish">Encerrar a partida agora</button>` : ''}
        <button class="btn btn-line" data-action="peopleClose">Fechar</button>
      </section>`;
  }

  // ---------- render ----------

  function render() {
    // Arrastando uma resposta: redesenhar agora arrancaria ela do dedo. Redesenha ao soltar.
    if (drag && drag.ghost) {
      drag.pending = true;
      return;
    }
    const st = S.state;
    const active = document.activeElement;
    const focusKey = active && active.dataset ? active.dataset.draft : null;
    const sel = focusKey ? [active.selectionStart, active.selectionEnd] : null;

    let key;
    let html;
    if (!S.room) {
      key = 'home';
      html = homeView();
    } else if (S.claim) {
      key = 'claim';
      html = claimView();
    } else if (!st) {
      key = 'loading';
      html = `<div class="loading"><p>${S.room.found === 'searching' ? 'Procurando a sala' : 'Entrando na sala'}<span class="dots" aria-hidden="true"></span></p><button class="btn btn-line" data-action="cancelSearch">Cancelar</button></div>`;
    } else {
      key = `${st.phase}:${st.step}:${st.phase === 'answer' && st.myAnswer ? 'sent' : ''}:${st.phase === 'show' ? S.showTab : ''}`;
      // animações da placa só quando ela aparece (ou o carimbo chega), não a cada atualização
      S.placaFresh = key !== S.screenKey;
      const me = st.players.find((p) => p.id === st.me);
      const stamped = Boolean(me && me.marked);
      S.stampSeen = !S.placaFresh && S.wasStamped === stamped && stamped;
      S.wasStamped = stamped;
      html = gameView(st);
    }

    const changed = key !== S.screenKey;
    if (st && st.step !== S.stepTag) {
      // Na mesa a rodada fecha e a próxima já começa: avisa quem levou vaquinha.
      if (S.prevPhase === 'show' && st.phase !== 'show' && st.history.length > (S.histLen || 0)) {
        const names = st.lastCowed.map((id) => (id === st.me ? 'você' : nameOf(st, id)));
        toast(names.length ? `${COW} +1 para ${names.join(', ')}` : 'Ninguém levou vaquinha');
      }
      S.showTab = 'placa';
      S.pick = null;
      // pergunta nova (ou trocada): rascunho e seleção não valem mais
      if (S.stepTag != null && st.phase === 'answer' && !st.myAnswer) delete S.drafts.answer;
      S.stepTag = st.step;
    }
    S.screenKey = key;

    S.prevPhase = st ? st.phase : null;
    S.histLen = st ? st.history.length : 0;
    document.querySelectorAll('dialog.ask-dialog[data-at]').forEach((d) => {
      if (d.open && d.dataset.at !== String(phaseKey())) d.close('no');
    });
    $app.innerHTML = html;
    document.body.classList.toggle('has-placa', Boolean($app.querySelector('.placa-wrap')));
    document.body.classList.toggle('is-picking', Boolean(S.pick && st && st.phase === 'compare'));
    fitPlacas();
    const stage = $app.querySelector('.stage, .hero');
    if (changed && stage) {
      stage.classList.add('enter');
      window.scrollTo({ top: 0 });
    }

    // restaura rascunhos e foco
    $app.querySelectorAll('[data-draft]').forEach((el) => {
      const k = el.dataset.draft;
      if (S.drafts[k] != null) el.value = S.drafts[k];
    });
    if (focusKey) {
      const el = $app.querySelector(`[data-draft="${focusKey}"]`);
      if (el) {
        el.focus({ preventScroll: true });
        try { el.setSelectionRange(sel[0], sel[1]); } catch { /* ignore */ }
      }
    } else if (changed) {
      const first = $app.querySelector('#answerIn');
      if (first && matchMedia('(pointer: fine)').matches) first.focus({ preventScroll: true });
    }

    if (st) {
      const need = needsMe(st);
      document.title = need ? '• Sua vez — Efeito manada' : `Sala ${st.code} — Efeito manada`;
      if (need && !S.lastNeed && navigator.vibrate) navigator.vibrate(35);
      S.lastNeed = need;
    } else {
      document.title = 'Efeito manada';
    }
  }

  // ---------- eventos ----------

  document.addEventListener('input', (e) => {
    const k = e.target.dataset && e.target.dataset.draft;
    if (!k) return;
    if (k === 'code') {
      const v = e.target.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
      if (v !== e.target.value) e.target.value = v;
    }
    S.drafts[k] = e.target.value;
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    const form = e.target.dataset.form;
    if (form === 'home') {
      const name = (S.drafts.name || '').trim();
      if (!name) {
        S.homeError = 'Escreva seu nome para entrar.';
        render();
        $app.querySelector('[data-draft="name"]').focus();
        return;
      }
      localStorage.setItem('manada:name', name);
      try {
        if (S.homeMode === 'join') {
          const code = Salas.normalizeCode(S.drafts.code || '');
          if (code.length !== 4) throw new Error('O código tem 4 letras.');
          openRoom(code, { name });
        } else {
          createRoom(name);
        }
        S.homeError = '';
      } catch (err) {
        closeRoom();
        S.homeError = err.message;
      }
      render();
    }
    if (form === 'answer') {
      const text = (S.drafts.answer || '').trim();
      if (!text) return toast('Escreva sua resposta.');
      document.activeElement && document.activeElement.blur();
      if (S.state.mode === 'mesa') {
        keepAnswer(S.state, text);
        act('answer', { done: true });
      } else {
        act('answer', { text });
      }
    }
  });

  document.addEventListener('click', async (e) => {
    const el = e.target.closest('[data-action]');
    if (!el) return;
    const a = el.dataset.action;
    const st = S.state;
    switch (a) {
      case 'mode':
        S.homeMode = el.dataset.mode;
        S.homeError = '';
        render();
        if (S.homeMode === 'join') $app.querySelector('[data-draft="code"]').focus();
        break;
      case 'share': {
        if (window.Mesa && Mesa.convite()) return;
        const url = inviteUrl(st.code);
        if (navigator.share) {
          try { await navigator.share({ title: 'Efeito manada', text: `Bora jogar? Sala ${st.code}`, url }); return; } catch { /* cancelado */ }
        }
        try {
          await navigator.clipboard.writeText(url);
          toast('Link do convite copiado.');
        } catch {
          toast(url);
        }
        break;
      }
      case 'leave': {
        if (!(await ask('Sair desta sala? Os outros continuam jogando.', 'Sim', { anyPhase: true }))) return;
        const room = S.room;
        S.room = null; // a saída é minha: não tratar como "saí em outro aparelho"
        try { room.leave(); } catch { /* já tinha saído */ }
        room.close();
        goHome();
        break;
      }
      case 'people':
        S.peopleOpen = !S.peopleOpen;
        S.peopleFresh = S.peopleOpen; // anima só ao abrir (a tela redesenha a cada novidade da sala)
        render();
        break;
      case 'peopleClose':
        S.peopleOpen = false;
        render();
        break;
      case 'kick': {
        const p = byId(st, el.dataset.id);
        if (!p) return;
        const yes = el.dataset.vote === 'true';
        if (yes && !(await ask(`Votar para tirar ${p.name} da mesa?`, 'Sim', { anyPhase: true }))) return;
        try {
          if (S.room.voteKick(p.id, yes)) toast(`${p.name} saiu da mesa.`);
        } catch (err) {
          toast(err.message);
        }
        break;
      }
      case 'cancelSearch':
        goHome(S.room ? S.room.code : '');
        break;
      case 'reload':
        location.reload();
        break;
      case 'resume':
        openRoom(el.dataset.code);
        break;
      case 'claim':
        try {
          S.room.claim(S.claim.id);
          S.claim = null;
          onRoomChange();
        } catch (err) {
          goHome(S.room.code, err.message);
        }
        break;
      case 'claimCancel':
        goHome(S.room.code, 'Escolha outro nome para entrar.');
        break;
      case 'pickAns':
      case 'dropPen': {
        // Tocar numa resposta escolhe; tocar noutro cercado (ou numa resposta dele) leva ela para lá.
        if (Date.now() < (S.noClickUntil || 0) || st.phase !== 'compare') return;
        e.stopPropagation();
        const penOf = (pid) => st.groups.find((g) => g.answers.some((x) => x.pid === pid));
        const pen = el.closest('[data-drop]');
        if (a === 'pickAns' && (!S.pick || penOf(S.pick) === penOf(el.dataset.pid))) {
          S.pick = S.pick === el.dataset.pid ? null : el.dataset.pid;
          return render();
        }
        if (!S.pick || !penOf(S.pick)) return;
        const pick = S.pick;
        S.pick = null;
        const into = pen ? pen.dataset.drop : null;
        if (into) {
          if (penOf(into) !== penOf(pick)) act('group', { answer: pick, with: into });
          else render();
        } else if (pen && penOf(pick).answers.length > 1) act('group', { answer: pick, with: null });
        else render();
        break;
      }
      case 'setMode':
        act('setMode', { mode: el.dataset.mode });
        break;
      case 'cowsTab':
      case 'placaTab':
        S.showTab = a === 'cowsTab' ? 'cows' : 'placa';
        render();
        break;
      case 'markCow':
        act('mark', { player: el.dataset.id, on: el.dataset.on === 'true' });
        break;
      case 'close': {
        const marked = st.players.filter((p) => p.marked);
        const last = st.round >= st.rounds || st.deckLeft === 0;
        const who = marked.map((p) => (p.id === st.me ? 'você' : p.name)).join(', ');
        const absent = (st.missing || []).map((id) => nameOf(st, id));
        const msg = (marked.length
          ? `${COW} Leva${marked.length > 1 ? 'm' : ''} vaquinha: ${who}.`
          : 'Ninguém da mesa leva vaquinha nesta pergunta.')
          + (absent.length ? ` E ${absent.join(', ')}, que não ${absent.length > 1 ? 'responderam' : 'respondeu'}.` : '')
          + ' Tudo certo?';
        if (!(await ask(msg, last ? 'Ver quem venceu' : 'Próxima pergunta', { noLabel: 'Voltar' }))) return;
        act('close', { rev: S.state.rev });
        break;
      }
      case 'setRounds':
        act('setRounds', { rounds: Number(el.dataset.n) });
        break;
      case 'swap':
        if (!(await ask('Trocar a pergunta? As respostas que já chegaram são apagadas.'))) return;
        act('swap');
        break;
      case 'unanswer':
        S.drafts.answer = st.myAnswer === OTHER_PHONE ? '' : st.myAnswer;
        act('unanswer');
        break;
      case 'count': {
        if (!(await ask('Contar a manada assim? Depois não dá para mexer nos cercados.', 'Contar'))) return;
        act('count', { rev: S.state.rev });
        break;
      }
      case 'finish': {
        if (!(await ask('Encerrar a partida agora? A pergunta em andamento não conta.', 'Sim', { anyPhase: true }))) return;
        S.peopleOpen = false;
        act('finish');
        break;
      }
      case 'next':
        act('next');
        break;
      default:
        act(a);
    }
  });

  // ---------- arrastar respostas entre cercados ----------
  // Ponteiro (dedo ou mouse): segura a resposta, arrasta e solta noutro cercado para juntar, ou
  // na área "criar outro cercado" para separar. Um toque sem arrastar não faz nada.

  let drag = null;

  function dropTarget(x, y) {
    const el = document.elementFromPoint(x, y);
    return el ? el.closest('[data-drop]') : null;
  }

  function markTarget(t) {
    $app.querySelectorAll('.drop-on').forEach((el) => el.classList.remove('drop-on'));
    if (t && t !== drag.from) t.classList.add('drop-on');
  }

  function autoScroll(y) {
    const edge = 70;
    if (y < edge) window.scrollBy(0, -12);
    else if (y > innerHeight - 200) window.scrollBy(0, 12); // logo acima da área de novo cercado
  }

  document.addEventListener('pointerdown', (e) => {
    const el = e.target.closest('.ans.grab');
    // um dedo por vez: segundo dedo (ou a palma) não rouba o arrasto do primeiro
    if (drag || !e.isPrimary || !el || !S.state || S.state.phase !== 'compare' || e.button > 0) return;
    try { el.setPointerCapture(e.pointerId); } catch { /* ok */ }
    drag = { el, pid: el.dataset.pid, from: el.closest('[data-drop]'), x0: e.clientX, y0: e.clientY, ghost: null, id: e.pointerId, step: S.state.step };
  });

  document.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.ghost) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 8) return;
      const r = drag.el.getBoundingClientRect();
      drag.dx = drag.x0 - r.left;
      drag.dy = drag.y0 - r.top;
      drag.ghost = drag.el.cloneNode(true);
      drag.ghost.classList.add('ghost');
      drag.ghost.style.width = `${r.width}px`;
      document.body.append(drag.ghost);
      drag.el.classList.add('dragging');
      document.body.classList.add('is-dragging');
      if (navigator.vibrate) navigator.vibrate(15);
    }
    e.preventDefault();
    drag.ghost.style.transform = `translate(${e.clientX - drag.dx}px, ${e.clientY - drag.dy}px) rotate(-3deg)`;
    const t = dropTarget(e.clientX, e.clientY);
    markTarget(t);
    if (!t || !t.classList.contains('pen-new')) autoScroll(e.clientY);
  }, { passive: false });

  function endDrag(e, cancel) {
    if (!drag || (e && e.pointerId !== drag.id)) return;
    const d = drag;
    drag = null;
    if (d.ghost) {
      // Acha o alvo antes de esconder a área "criar outro cercado": escondida, o dedo cairia no
      // que estiver atrás dela.
      const t = cancel ? null : dropTarget(e.clientX, e.clientY);
      d.ghost.remove();
      document.body.classList.remove('is-dragging');
      S.noClickUntil = Date.now() + 400; // o click que vem depois do arrasto não é um toque
      S.pick = null;
      const st = S.state;
      // a fase andou enquanto arrastava: nada a fazer
      if (t && t !== d.from && st && st.phase === 'compare' && st.step === d.step) {
        const into = t.dataset.drop;
        if (into) act('group', { answer: d.pid, with: into });
        else if (Number(d.from.dataset.size) > 1) act('group', { answer: d.pid, with: null });
      }
      render();
    } else if (d.pending) {
      render();
    }
    // toque sem arrastar: não redesenha aqui, senão o click (escolher a resposta) se perde
  }
  document.addEventListener('pointerup', (e) => endDrag(e, false));
  document.addEventListener('pointercancel', (e) => endDrag(e, true));
  document.addEventListener('lostpointercapture', (e) => endDrag(e, true));
  window.addEventListener('blur', () => drag && endDrag({ pointerId: drag.id }, true));

  // Teclado: Enter/Espaço numa resposta ou cercado vale como toque.
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('[role="button"][data-action]')) {
      e.preventDefault();
      e.target.click();
    }
  });

  // Mantém a tela acesa enquanto o celular está na mesa.
  let wakeLock = null;
  async function keepAwake() {
    if (!S.state || wakeLock || !('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch { /* sem permissão: tudo bem */ }
  }
  document.addEventListener('visibilitychange', keepAwake);
  document.addEventListener('pointerdown', keepAwake);

  // ---------- início ----------

  // Abriu pelo link da sala (ou recarregou): se este celular já está nela, volta direto.
  const urlCode = Salas.normalizeCode(params.get('sala') || '');
  if (urlCode && Salas.recentRooms(GAME.id).some((r) => r.code === urlCode && r.playerId)) openRoom(urlCode);
  // Senão, a turma pode ter vindo de outro jogo da Igoteca: entra direto na sala nova (mesa.js).
  else if (!window.Mesa || !Mesa.recebe(GAME.id, {
    cria: (nome, code) => createRoom(nome, code),
    entra: (nome, code) => openRoom(code, { name: nome }),
    erro: goHome,
  })) render();
})();
