// Regras do Efeito manada aplicadas pelo log de eventos da biblioteca de salas (sem rede).
const test = require('node:test');
const assert = require('node:assert');
const Salas = require('../vendor/salas.js');
const { definition, viewFor, answerKey } = require('../game.js');
const QUESTIONS = require('../perguntas.js');

const QS = Array.from({ length: 60 }, (_, i) => `Pergunta ${i}?`);
const GAME = definition(QS);
const STEPPED = ['answer', 'unanswer', 'swap', 'group', 'count', 'next', 'mark', 'close'];

/** Uma mesa de teste: cada ação vira um evento; o estado é sempre derivado do log inteiro. */
function table(names, mode = 'online') {
  const events = [];
  let ts = 0;
  let seq = 0;
  let last = null;
  let seen = -1;
  const push = (type, by, data) => {
    const ev = { id: `ev${String(++seq).padStart(4, '0')}`, ts: ++ts, by, type, data };
    events.push(ev);
    const d = Salas.derive(GAME, events);
    if (d.rejected.has(ev.id)) {
      events.pop();
      throw new Error(d.rejected.get(ev.id));
    }
    [last, seen] = [d, events.length];
    return d;
  };
  const ids = names.map((n) => n.toLowerCase());
  push('$create', ids[0], { options: {} });
  ids.forEach((id, i) => push('$join', id, { name: names[i] }));
  if (mode !== 'mesa') push('setMode', ids[0], { mode });
  const t = {
    ids,
    push,
    // como o app: ação de rodada leva o passo que a pessoa está vendo
    act: (by, type, data) =>
      push(type, by, STEPPED.includes(type) ? { step: t.st.step, ...(['count', 'close'].includes(type) ? { rev: t.st.rev } : {}), ...data } : data),
    get d() {
      if (seen !== events.length) [last, seen] = [Salas.derive(GAME, events), events.length]; // com mesa cheia, refazer a cada consulta demora
      return last;
    },
    get st() {
      return t.d.state;
    },
    view: (pid) => viewFor(t.st, pid, t.d.roster, () => true, QS),
    answerAll(map) {
      for (const [id, text] of Object.entries(map)) t.act(id, 'answer', { text });
    },
    count(by) {
      t.act(by || t.ids.find((id) => t.st.answers[id]), 'count');
    },
  };
  return t;
}

test('rodada completa: responder em segredo, juntar iguais, manada e vaquinhas', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  assert.throws(() => t.act('bia', 'start'), /organiza/);
  t.act('ana', 'start');
  assert.equal(t.st.phase, 'answer');
  assert.equal(t.st.round, 1);
  t.act('ana', 'answer', { text: 'Calabresa' });
  assert.equal(t.view('bia').myAnswer, null);
  assert.ok(t.view('bia').players.find((p) => p.id === 'ana').answered, 'mostra quem já respondeu');
  assert.equal(JSON.stringify(t.view('bia')).includes('Calabresa'), false, 'ninguém vê a resposta dos outros antes');
  t.answerAll({ bia: 'a calabresa', caio: 'CALABRESA!', duda: 'Portuguesa' });
  assert.equal(t.st.phase, 'compare');
  const groups = t.view('ana').groups;
  assert.equal(groups.length, 2);
  assert.ok(groups.find((g) => g.answers.length === 3).herd);
  t.count();
  assert.equal(t.st.phase, 'result');
  assert.deepEqual(t.st.last.cowed, ['duda']);
  assert.equal(t.st.cows.duda, 1);
  assert.equal(t.st.cows.ana, 0);
  t.act('caio', 'next');
  assert.equal(t.st.phase, 'answer');
  assert.equal(t.st.round, 2);
});

test('a mesa junta respostas que querem dizer a mesma coisa (e separa de volta)', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  t.answerAll({ ana: 'muçarela', bia: 'mussarela', caio: 'mussarela', duda: 'muçarela' });
  // "muçarela" e "mussarela" caem separadas: empate no topo, sem manada
  assert.equal(t.view('ana').groups.length, 2);
  assert.ok(t.view('ana').groups.every((g) => !g.herd));
  t.act('caio', 'group', { answer: 'ana', with: 'bia' });
  t.act('duda', 'group', { answer: 'duda', with: 'bia' });
  t.act('duda', 'group', { answer: 'duda', with: 'bia' }); // toque repetido não desfaz
  assert.equal(t.view('ana').groups.length, 1);
  t.act('ana', 'group', { answer: 'duda', with: null });
  assert.equal(t.view('ana').groups.length, 2);
  t.act('ana', 'group', { answer: 'duda', with: 'caio' });
  t.count();
  assert.deepEqual(t.st.last.cowed, []);
  assert.equal(t.st.history[0].herdSize, 4);
});

test('empate no topo: não tem manada e ninguém ganha vaquinha', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  t.answerAll({ ana: 'Flamengo', bia: 'o flamengo', caio: 'Corinthians', duda: 'corinthians' });
  t.count();
  assert.equal(t.st.last.herd, null);
  assert.deepEqual(t.st.last.cowed, []);
  // todo mundo diferente: também não tem manada
  t.act('ana', 'next');
  t.answerAll({ ana: 'a', bia: 'b', caio: 'c', duda: 'd' });
  t.count();
  assert.equal(t.st.last.herd, null);
});

test('quem joga é quem organiza; precisa de 3 pessoas; número de perguntas e fim', () => {
  const two = table(['Ana', 'Bia']);
  assert.throws(() => two.act('ana', 'start'), /pelo menos 3/);
  const t = table(['Ana', 'Bia', 'Caio']);
  assert.throws(() => t.act('bia', 'setRounds', { rounds: 10 }), /organiza/);
  assert.throws(() => t.act('ana', 'setRounds', { rounds: 7 }), /inválido/);
  t.act('ana', 'setRounds', { rounds: 10 });
  t.act('ana', 'start');
  for (let r = 1; r <= 10; r++) {
    assert.equal(t.st.round, r);
    t.answerAll({ ana: 'x', bia: 'x', caio: r % 2 ? 'y' : 'x' });
    t.count();
    t.act('bia', 'next');
  }
  assert.equal(t.st.phase, 'end');
  assert.equal(t.st.cows.caio, 5);
  assert.equal(t.st.history.length, 10);
  // nova partida: zera as vaquinhas e não repete pergunta que já saiu na sala
  const seen = new Set(t.st.used);
  t.act('ana', 'restart');
  assert.equal(t.st.cows.caio, 0);
  assert.ok(!seen.has(t.st.question));
});

test('trocar a pergunta zera as respostas; ação atrasada de outra fase é recusada', () => {
  const t = table(['Ana', 'Bia', 'Caio']);
  t.act('ana', 'start');
  const first = t.st.question;
  t.act('bia', 'answer', { text: 'algo' });
  const stale = t.st.step;
  assert.throws(() => t.act('bia', 'swap'), /organiza/);
  t.act('ana', 'swap');
  assert.notEqual(t.st.question, first);
  assert.deepEqual(t.st.answers, {});
  assert.throws(() => t.push('answer', 'caio', { step: stale, text: 'velha' }), /andou/);
  t.act('bia', 'answer', { text: 'nova' });
  t.act('bia', 'unanswer');
  assert.equal(t.st.answers.bia, undefined);
  assert.throws(() => t.act('bia', 'answer', { text: '  !! ' }), /Escreva/);
});

test('quem sai não trava a rodada; qualquer um que respondeu conta', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda', 'Edu']);
  t.act('ana', 'start');
  t.answerAll({ ana: 'x', bia: 'x', caio: 'y', edu: 'x' });
  t.push('$leave', 'duda', { player: 'duda' });
  assert.equal(t.st.phase, 'compare', 'saiu quem faltava: vai para a comparação');
  t.push('$leave', 'edu', { player: 'edu' });
  assert.equal(t.st.answers.edu.text, 'x', 'resposta já revelada continua no cercado');
  t.act('caio', 'count');
  assert.equal(t.st.phase, 'result');
  assert.deepEqual(t.st.last.cowed, ['caio']);
  assert.throws(() => t.act('caio', 'count'), /andou|contar/);
});

test('quem chega no meio assiste a comparação e entra na rodada seguinte', () => {
  const t = table(['Ana', 'Bia', 'Caio']);
  t.act('ana', 'start');
  t.answerAll({ ana: 'x', bia: 'x', caio: 'y' });
  t.push('$join', 'edu', { name: 'Edu' });
  assert.equal(t.st.cows.edu, 0);
  assert.equal(t.view('edu').inRound, false);
  assert.throws(() => t.act('edu', 'count'), /só assiste/);
  t.count();
  t.act('ana', 'next');
  t.answerAll({ ana: 'x', bia: 'x', caio: 'x' });
  assert.equal(t.st.phase, 'answer', 'espera o Edu responder também');
  t.act('edu', 'answer', { text: 'x' });
  assert.equal(t.st.phase, 'compare');
});

test('chave de comparação: acento, caixa, artigos e plural', () => {
  assert.equal(answerKey('Pão de Queijo'), answerKey('pao de queijo'));
  assert.equal(answerKey('Limão'), answerKey('limões'));
  assert.equal(answerKey('O Flamengo'), answerKey('flamengo'));
  assert.equal(answerKey('Cachorros'), answerKey('cachorro'));
  assert.notEqual(answerKey('gato'), answerKey('cachorro'));
});

test('baralho de verdade: pelo menos 400 perguntas, sem repetidas', () => {
  assert.ok(QUESTIONS.length >= 400, `tem ${QUESTIONS.length}`);
  const keys = QUESTIONS.map((q) => q.toLowerCase().replace(/[^a-zà-ú0-9]/g, ''));
  const dup = keys.filter((k, i) => keys.indexOf(k) !== i);
  assert.deepEqual(dup, []);
  for (const q of QUESTIONS) assert.ok(q.length <= 90, q);
});

test('separar de novo cria um cercado novo, mesmo se o antigo ainda tem gente', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  t.answerAll({ ana: 'internet', bia: 'internet', caio: 'internet', duda: 'internet' });
  t.act('ana', 'group', { answer: 'duda', with: null }); // Duda sai
  t.act('ana', 'group', { answer: 'ana', with: 'duda' }); // Ana vai junto com a Duda
  t.act('ana', 'group', { answer: 'duda', with: 'bia' }); // Duda volta
  t.act('ana', 'group', { answer: 'duda', with: null }); // Duda sai de novo: cercado novo
  const g = (id) => t.st.answers[id].g;
  assert.notEqual(g('duda'), g('ana'));
  assert.notEqual(g('duda'), g('bia'));
  assert.equal(g('bia'), g('caio'));
});

test('na mesa: placa com a própria resposta, a mesa dá as vaquinhas e já vai para a próxima', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda'], 'mesa');
  assert.equal(t.st.mode, 'mesa', 'mesa é o padrão');
  t.act('ana', 'start');
  t.answerAll({ ana: 'Calabresa', bia: 'calabresa', caio: 'Muçarela' });
  assert.equal(t.st.phase, 'answer');
  t.act('duda', 'answer', { text: 'Calabresa' });
  assert.equal(t.st.phase, 'show', 'todos responderam: viram as placas');
  const v = t.view('bia');
  assert.equal(v.groups, undefined);
  assert.equal(t.st.answers.caio.text, null, 'na mesa o texto nem entra no log');
  assert.equal(JSON.stringify(t.st).includes('Muçarela'), false);
  // qualquer um que respondeu dá a vaquinha, para si ou para outro
  t.act('ana', 'mark', { player: 'caio', on: true });
  t.act('bia', 'mark', { player: 'duda', on: true });
  t.act('duda', 'mark', { player: 'duda', on: false });
  assert.ok(t.view('ana').players.find((p) => p.id === 'caio').marked);
  t.act('caio', 'close');
  assert.equal(t.st.phase, 'answer', 'fechou e já saiu a próxima');
  assert.equal(t.st.round, 2);
  assert.deepEqual(t.st.cows, { ana: 0, bia: 0, caio: 1, duda: 0 });
  assert.deepEqual(t.view('ana').lastCowed, ['caio']);
  assert.equal(t.st.history[0].mesa, true);
  assert.deepEqual(t.st.history[0].cowed, ['Caio']);
  assert.throws(() => t.act('ana', 'close'), /andou|passou/);
});

test('na mesa: quem entrou no meio só assiste; última pergunta vai para o fim', () => {
  const t = table(['Ana', 'Bia', 'Caio'], 'mesa');
  t.act('ana', 'setRounds', { rounds: 10 });
  t.act('ana', 'start');
  for (let r = 1; r <= 10; r++) {
    t.answerAll(r === 1 ? { ana: 'x', bia: 'x', caio: 'y' } : { ana: 'x', bia: 'x', caio: 'y', edu: 'x' });
    if (r === 1) {
      t.push('$join', 'edu', { name: 'Edu' });
      assert.throws(() => t.act('edu', 'mark', { player: 'caio', on: true }), /só assiste/);
      assert.throws(() => t.act('ana', 'mark', { player: 'edu', on: true }), /não respondeu/);
    }
    t.act('ana', 'mark', { player: 'caio', on: true });
    t.act('bia', 'close');
  }
  assert.equal(t.st.phase, 'end');
  assert.equal(t.st.cows.caio, 10);
  assert.equal(t.st.cows.edu, 0);
});

test('o jeito de jogar só muda entre partidas e por quem organiza', () => {
  const t = table(['Ana', 'Bia', 'Caio'], 'mesa');
  assert.throws(() => t.act('bia', 'setMode', { mode: 'online' }), /organiza/);
  assert.throws(() => t.act('ana', 'setMode', { mode: 'xyz' }), /inválido/);
  t.act('ana', 'start');
  assert.throws(() => t.act('ana', 'setMode', { mode: 'online' }), /entre partidas/);
});

test('quem ficou ausente e não respondeu leva vaquinha; quem chega no meio entra com o máximo', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda'], 'mesa');
  t.act('ana', 'start');
  t.push('$away', 'duda', { player: 'duda' });
  t.answerAll({ ana: 'x', bia: 'x', caio: 'y' });
  assert.equal(t.st.phase, 'show');
  t.act('ana', 'mark', { player: 'caio', on: true });
  t.act('ana', 'close');
  assert.deepEqual(t.st.cows, { ana: 0, bia: 0, caio: 1, duda: 1 });
  t.push('$join', 'edu', { name: 'Edu' });
  assert.equal(t.st.cows.edu, 1, 'entra com as vaquinhas de quem tem mais');
});

test('confirmação vale para o que a pessoa viu: mudou as vaquinhas ou os cercados, recusa', () => {
  const t = table(['Ana', 'Bia', 'Caio'], 'mesa');
  t.act('ana', 'start');
  t.answerAll({ ana: 'x', bia: 'x', caio: 'y' });
  const rev = t.st.rev;
  t.act('bia', 'mark', { player: 'caio', on: true });
  assert.throws(() => t.act('ana', 'close', { rev }), /mudou/);
  t.act('ana', 'close');
  assert.equal(t.st.cows.caio, 1);

  const o = table(['Ana', 'Bia', 'Caio']);
  o.act('ana', 'start');
  o.answerAll({ ana: 'x', bia: 'x', caio: 'y' });
  const r = o.st.rev;
  o.act('caio', 'group', { answer: 'caio', with: 'ana' });
  assert.throws(() => o.act('ana', 'count', { rev: r }), /mexeu/);
});

test('ids forjados não mexem em nada', () => {
  const t = table(['Ana', 'Bia', 'Caio']);
  t.act('ana', 'start');
  t.answerAll({ ana: 'x', bia: 'x', caio: 'y' });
  assert.throws(() => t.act('ana', 'group', { answer: '__proto__', with: 'bia' }), /não encontrada/);
  assert.throws(() => t.act('ana', 'group', { answer: 'ana', with: 'constructor' }), /não encontrada/);
  assert.equal({}.g, undefined);
});

test('resposta só de emoji vale e não é cortada no meio', () => {
  const t = table(['Ana', 'Bia', 'Caio']);
  t.act('ana', 'start');
  t.answerAll({ ana: '🍕', bia: '🍕', caio: '🍔'.repeat(50) });
  assert.equal(t.st.phase, 'compare');
  assert.equal(t.st.answers.ana.g, t.st.answers.bia.g);
  assert.equal(Array.from(t.st.answers.caio.text).length, 40);
  assert.equal(t.st.answers.caio.text, '🍔'.repeat(40));
});

test('chave: letra sozinha no fim conta; plurais em -zes', () => {
  assert.notEqual(answerKey('Letra A'), answerKey('letra E'));
  assert.equal(answerKey('luzes'), answerKey('luz'));
  assert.equal(answerKey('A Bahia'), answerKey('bahia'));
});

test('quem estava ausente no começo ganha uma vaquinha por pergunta que passou', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.push('$away', 'ana', { player: 'duda' });
  t.act('ana', 'start');
  t.answerAll({ ana: 'x', bia: 'x', caio: 'y' });
  t.count();
  t.push('$back', 'duda', {});
  assert.equal(t.st.cows.duda, 1, 'sem ter jogado, não fica na frente');
});

test('encerrada antes da última pergunta, ninguém vence; na última já contada, vale', () => {
  const t = table(['Ana', 'Bia', 'Caio']);
  t.act('ana', 'setRounds', { rounds: 10 });
  const question = () => {
    t.answerAll({ ana: 'x', bia: 'x', caio: 'y' });
    t.count();
  };
  t.act('ana', 'start');
  question();
  t.act('ana', 'finish');
  assert.equal(t.view('bia').early, true);
  assert.equal(t.st.history.length, 1, 'a pergunta contada continua na lista');
  t.act('ana', 'restart');
  for (let r = 1; r < 10; r++) {
    question();
    t.act('bia', 'next');
  }
  question();
  t.act('ana', 'finish');
  assert.equal(t.view('bia').early, false);
});

test('quem entra ou sai depois do fim não muda a classificação', () => {
  const t = table(['Ana', 'Bia', 'Caio', 'Duda']);
  t.act('ana', 'start');
  t.act('ana', 'finish');
  const ranked = () => t.view('bia').ranked.map((p) => p.id).sort();
  const atTheEnd = ranked();
  assert.deepEqual(atTheEnd, [...t.ids].sort());
  t.push('$join', 'zeca', { name: 'Zeca' });
  t.push('$leave', 'ana', { player: 'ana' });
  assert.deepEqual(ranked(), atTheEnd);
  assert.ok(t.view('bia').players.some((p) => p.id === 'zeca'), 'mas já está na sala para a próxima');
});

test('sem limite de pessoas: uma partida inteira com 40, nos dois jeitos', () => {
  const names = Array.from({ length: 40 }, (_, i) => `Pessoa${i}`);
  for (const mode of ['mesa', 'online']) {
    const t = table(names, mode);
    assert.equal(t.d.roster.active().length, 40);
    t.act('pessoa0', 'setRounds', { rounds: 10 });
    t.act('pessoa0', 'start');
    for (let round = 0; round < 10; round++) {
      // três ficam fora da manada, e são sempre os mesmos
      t.answerAll(Object.fromEntries(t.ids.map((id, i) => [id, i < 3 ? `só eu ${i}` : 'pizza'])));
      if (mode === 'online') {
        t.count();
        t.act('pessoa5', 'next');
      } else {
        for (const id of t.ids.slice(0, 3)) t.act('pessoa9', 'mark', { player: id, on: true });
        t.act('pessoa9', 'close');
      }
    }
    assert.equal(t.st.phase, 'end');
    assert.deepEqual(t.view('pessoa0').ranked.map((p) => p.cows), names.map((_, i) => (i < 3 ? 10 : 0)));
  }
});
