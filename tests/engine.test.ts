// Ejecutar: npx tsx tests/engine.test.ts
import assert from 'node:assert/strict';
import {
  buildTrio, buildEscalera, attachCard, swapJoker, findContract, partitionExact,
  createGame, applyAction, botAction, getView, type Card, type GameState,
} from '../supabase/functions/_shared/engine/index.ts';

let n = 0;
const C = (s: string): Card => {
  if (s === 'JK') return { id: `jk${n++}`, rank: 0, suit: 'X' };
  const suit = s.slice(-1) as Card['suit'];
  const r = s.slice(0, -1);
  const rank = ({ A: 1, J: 11, Q: 12, K: 13 } as Record<string, number>)[r] ?? Number(r);
  return { id: `${s}_${n++}`, rank: rank as Card['rank'], suit };
};
const cs = (str: string) => str.split(' ').map(C);

// Tríos
assert.ok(buildTrio(cs('8S 8H 8D')));
assert.ok(buildTrio(cs('8S 8H JK')));
assert.equal(buildTrio(cs('8S JK JK')), null, '1 joker por cada 2 naturales');
assert.ok(buildTrio(cs('8S 8H 8D 8C JK JK')));
assert.equal(buildTrio(cs('8S 8H 8D JK JK')), null);
assert.equal(buildTrio(cs('8S 9H 8D')), null);
assert.equal(buildTrio(cs('2S 2H')), null);

// Escaleras
assert.ok(buildEscalera(cs('4S 5S 6S 7S')));
assert.ok(buildEscalera(cs('AS 2S 3S 4S')));
assert.ok(buildEscalera(cs('JS QS KS AS')));
assert.equal(buildEscalera(cs('KS AS 2S 3S')), null, 'sin dar la vuelta');
assert.equal(buildEscalera(cs('4S 5H 6S 7S')), null, 'mismo palo');
assert.ok(buildEscalera(cs('4S JK 6S JK 8S')));
assert.equal(buildEscalera(cs('4S JK JK 7S')), null, 'jokers consecutivos');
assert.equal(buildEscalera(cs('4S 5S 6S')), null, 'mínimo 4');
assert.ok(buildEscalera(cs('4S 5S 6S JK')));
assert.ok(buildEscalera(cs('JK 5S 6S JK')));
assert.equal(buildEscalera(cs('4S 4S 5S 6S')), null);
const e = buildEscalera(cs('QS KS AS JK'))!; // As alto → joker debe ir abajo (J)
assert.equal(e.slots[0].value, 11);

// Apoyar
const run = buildEscalera(cs('4S 5S 6S 7S'))!;
assert.ok(attachCard(run, C('8S')));
assert.ok(attachCard(run, C('3S')));
assert.equal(attachCard(run, C('9S')), null);
assert.ok(attachCard(buildTrio(cs('8S 8H 8D'))!, C('JK')));
assert.equal(attachCard(buildTrio(cs('8S 8H JK'))!, C('JK')), null);

// Robo de Joker
const withJ = buildEscalera(cs('4S JK 6S 7S'))!;
const sw = swapJoker(withJ, C('5S'));
assert.ok(sw && sw.joker.suit === 'X');
assert.equal(swapJoker(withJ, C('5H')), null);

// Buscadores
assert.ok(findContract(cs('8S 8H 8D 3C 3D JK 9H'), 2, 0));
assert.equal(findContract(cs('8S 8H 8D 3C 4D KH 9H'), 2, 0), null);
assert.ok(findContract(cs('4S 5S 6S 7S 9H 9D 9C KH'), 1, 1));
const hand7 = cs('AS 2S 3S 4S 5H 6H 7H 8H 9D 10D JD QD KD');
assert.ok(partitionExact(hand7, 0, 3));
assert.equal(partitionExact(cs('AS 2S 3S 4S 5H 6H 7H 8H 9D 10D JD QD KC'), 0, 3), null);
assert.ok(partitionExact(cs('AS 2S JK 4S 5H 6H JK 8H 9D 10D JD QD KD'), 0, 3));
console.log('✓ reglas de combinaciones');

// Simulación de partidas completas bot vs bot
function total(s: GameState) {
  return s.deck.length + s.discard.length + s.players.reduce((a, p) => a + p.hand.length, 0) + s.melds.reduce((a, m) => a + m.slots.length, 0);
}
let games = 0;
let puedos = 0;
let jokerSwaps = 0;
let bonuses = 0;
for (let players = 2; players <= 8; players++) {
  for (let seed = 1; seed <= 6; seed++) {
    let now = 1_000_000;
    let s = createGame(Array.from({ length: players }, (_, i) => ({ id: `p${i}`, name: `Bot${i}`, isBot: true })), { seed: seed * 977 + players, now });
    const expected = total(s);
    let steps = 0;
    let rs = seed;
    const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
    while (s.phase !== 'gameOver') {
      if (++steps > 40000) throw new Error(`partida atascada ${players}j seed ${seed} fase ${s.phase} ronda ${s.round}`);
      now += 50;
      if (s.phase === 'roundEnd') {
        s = applyAction(s, 'p0', { type: 'nextRound' }, now).state;
        assert.equal(total(s), expected);
        continue;
      }
      let acted = false;
      for (const p of s.players) {
        const a = botAction(s, p.id, rnd);
        if (!a) continue;
        const r = applyAction(s, p.id, a, now);
        if (!r.result.ok) throw new Error(`acción rechazada ${JSON.stringify(a)}: ${r.result.error}`);
        if (r.result.events?.includes('puedo')) puedos++;
        if (r.result.events?.includes('joker')) jokerSwaps++;
        s = r.state;
        acted = true;
        break;
      }
      if (!acted) { now += 5000; s = applyAction(s, 'p0', { type: 'tick' }, now).state; }
      assert.equal(total(s), expected, 'conservación de cartas');
      getView(s, 'p0');
    }
    bonuses += s.results.filter((r) => r.bonus).length;
    assert.equal(s.results.length, 7);
    games++;
  }
}
console.log(`✓ ${games} partidas simuladas (2-8 jugadores) · ${puedos} ¡PUEDO! · ${jokerSwaps} robos de Joker · ${bonuses} cierres sin descarte`);

// Ventana ¡PUEDO!: prioridad y castigo
{
  let now = 0;
  let s = createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }, { id: 'd', name: 'D' }], { seed: 42, now });
  const t = s.players[s.turnIndex].id;
  s = applyAction(s, t, { type: 'drawDeck' }, now).state;
  const card = s.players[s.turnIndex].hand[0];
  s = applyAction(s, t, { type: 'discard', cardId: card.id }, now).state;
  assert.equal(s.phase, 'window');
  const order = s.players.map((p) => p.id);
  const ti = order.indexOf(t);
  const next = order[(ti + 1) % 4], second = order[(ti + 2) % 4], third = order[(ti + 3) % 4];
  const before = s.players.find((p) => p.id === second)!.hand.length;
  s = applyAction(s, third, { type: 'puedo' }, now).state;
  s = applyAction(s, second, { type: 'puedo' }, now).state;
  s = applyAction(s, next, { type: 'pass' }, now).state; // todos respondieron → resuelve
  assert.equal(s.phase, 'draw');
  assert.equal(s.players[s.turnIndex].id, next, 'el turno vuelve al jugador original');
  assert.equal(s.players.find((p) => p.id === second)!.hand.length, before + 2, 'carta + castigo para el más cercano');
  // ventana que expira
  s = applyAction(s, next, { type: 'drawDeck' }, now).state;
  s = applyAction(s, next, { type: 'discard', cardId: s.players[s.turnIndex].hand[0].id }, now).state;
  assert.equal(s.phase, 'window');
  s = applyAction(s, next, { type: 'tick' }, now + 4001).state;
  assert.equal(s.phase, 'draw');
  assert.equal(s.discardLive, false);
  // "coger" del siguiente = robo normal sin castigo
  const n2 = s.players[s.turnIndex].id;
  s = applyAction(s, n2, { type: 'drawDeck' }, now).state;
  s = applyAction(s, n2, { type: 'discard', cardId: s.players[s.turnIndex].hand[0].id }, now).state;
  const nx = s.window!.nextId;
  const h = s.players.find((p) => p.id === nx)!.hand.length;
  s = applyAction(s, nx, { type: 'puedo' }, now).state;
  assert.equal(s.phase, 'play');
  assert.equal(s.players.find((p) => p.id === nx)!.hand.length, h + 1);
  console.log('✓ ventana ¡PUEDO! (prioridad horaria, castigo, coger normal, expiración)');
}

// Ronda 7: hay que bajar TODAS las cartas, sin cierre por descarte
{
  const base = createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { seed: 7, now: 0 });
  const setup = (hand: Card[]) => {
    const s: GameState = structuredClone(base);
    s.round = 7;
    s.phase = 'play';
    s.turnIndex = 0;
    s.players[0].hand = hand;
    return s;
  };
  const full = cs('AS 2S 3S 4S 5H 6H 7H 8H 9D 10D JD QD KD 8C');
  const plan = partitionExact(full.slice(0, 13), 0, 3)!;
  let r = applyAction(setup(full), 'a', { type: 'layDown', melds: plan }, 1);
  assert.equal(r.result.ok, false, 'no se puede bajar dejando 1 carta');
  const all14 = cs('AS 2S 3S 4S 5H 6H 7H 8H 9D 10D JD QD KD AD');
  const plan14 = partitionExact(all14, 0, 3)!;
  r = applyAction(setup(all14), 'a', { type: 'layDown', melds: plan14 }, 1);
  assert.ok(r.result.ok, r.result.error);
  assert.equal(r.state.phase, 'gameOver');
  assert.equal(r.state.results.at(-1)!.deltas.a, -70);
  console.log('✓ ronda 7: bajada total obligatoria (−70)');
}
