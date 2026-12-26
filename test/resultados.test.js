// Como a partida acabou, para o perfil de cada pessoa (a opção `results` do base.js).
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../game.js');

const end = (cows, more) => ({ phase: 'end', early: false, history: [1], ranked: Object.keys(cows), cows, ...more });

test('menos vaquinhas vence, e no topo dá para empatar', () => {
  assert.deepEqual(G.results(end({ a: 0, b: 2, c: 1 })), { by: { a: 'won', b: 'lost', c: 'lost' } });
  assert.deepEqual(G.results(end({ a: 1, b: 2, c: 1 })), { by: { a: 'tied', b: 'lost', c: 'tied' } });
  assert.deepEqual(G.results(end({ a: 0, b: 2 }, { early: true })), null);
  assert.deepEqual(G.results(end({ a: 0, b: 0 }, { history: [] })), null);
});
