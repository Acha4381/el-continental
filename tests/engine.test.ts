// Ejecutar: npx tsx tests/engine.test.ts
import assert from 'node:assert/strict';
import {
  buildTrio, buildEscalera, attachCard, swapJoker, findContract, partitionExact,
  createGame, applyAction, botAction, getView, cardPoints, type Card, type GameState,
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
assert.ok(buildTrio(cs('8S JK JK')), 'un 6 y 2 comodines son tres seises');
assert.equal(buildTrio(cs('JK JK JK')), null, 'al menos una carta natural');
assert.ok(buildTrio(cs('8S 8H 8D 8C JK JK')));
assert.ok(buildTrio(cs('8S 8H 8D JK JK')));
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
assert.ok(attachCard(buildTrio(cs('8S 8H JK'))!, C('JK')));
assert.ok(findContract(cs('8S JK JK 3C 3D 3H 9H'), 2, 0), 'trío con 1 natural + 2 comodines');
assert.ok(partitionExact(cs('8S JK JK 3C 3D 3H'), 2, 0));
assert.equal(swapJoker(buildTrio(cs('8S 8H JK'))! as any, C('8D')), null, 'a los tríos no se les roba el comodín');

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

// Ventana ¡PUEDO!: prioridad, castigo, carta viva para el del turno
{
  let now = 0;
  let s = createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }, { id: 'd', name: 'D' }], { seed: 42, now });
  const t = s.players[s.turnIndex].id;
  s = applyAction(s, t, { type: 'drawDeck' }, now).state;
  s = applyAction(s, t, { type: 'discard', cardId: s.players[s.turnIndex].hand[0].id }, now).state;
  assert.equal(s.phase, 'window');
  const order = s.players.map((p) => p.id);
  const ti = order.indexOf(t);
  const next = order[(ti + 1) % 4], second = order[(ti + 2) % 4], third = order[(ti + 3) % 4];
  const before = s.players.find((p) => p.id === second)!.hand.length;
  s = applyAction(s, third, { type: 'puedo' }, now).state; // el más lejano grita primero
  s = applyAction(s, second, { type: 'puedo' }, now).state;
  assert.equal(s.phase, 'window', 'el jugador del turno aún no ha decidido: no se cierra antes de tiempo');
  s = applyAction(s, next, { type: 'tick' }, now + 3000).state;
  assert.equal(s.phase, 'window', 'a los 3 s sigue abierta');
  s = applyAction(s, next, { type: 'pass' }, now + 3500).state; // el del turno la rechaza → ya han respondido todos
  assert.equal(s.phase, 'draw');
  assert.equal(s.players[s.turnIndex].id, next, 'el turno vuelve al jugador original');
  assert.equal(s.players.find((p) => p.id === second)!.hand.length, before + 2, 'carta + castigo para el más cercano');
  assert.equal(s.discardLive, false);

  // nadie la pide → el del turno puede cogerla en su turno (no caduca para él)
  s = applyAction(s, next, { type: 'drawDeck' }, now).state;
  const disc = s.players[s.turnIndex].hand[0];
  s = applyAction(s, next, { type: 'discard', cardId: disc.id }, now).state;
  const n2 = s.window!.nextId;
  s = applyAction(s, n2, { type: 'tick' }, now + 7001).state;
  assert.equal(s.phase, 'draw');
  assert.equal(s.discardLive, true, 'la carta sigue disponible para el del turno');
  const h2 = s.players.find((p) => p.id === n2)!.hand.length;
  s = applyAction(s, n2, { type: 'drawDiscard' }, now + 60000).state;
  assert.equal(s.phase, 'play');
  assert.equal(s.players.find((p) => p.id === n2)!.hand.length, h2 + 1);

  // el del turno puede cogerla durante la ventana sin esperar (robo normal, sin castigo)
  s = applyAction(s, n2, { type: 'discard', cardId: s.players[s.turnIndex].hand[0].id }, now).state;
  const n3 = s.window!.nextId;
  const h3 = s.players.find((p) => p.id === n3)!.hand.length;
  s = applyAction(s, n3, { type: 'drawDiscard' }, now + 100).state;
  assert.equal(s.phase, 'play');
  assert.equal(s.players.find((p) => p.id === n3)!.hand.length, h3 + 1);
  // con ¡PUEDO! pendientes, el del turno puede quitársela a todos (prioridad) sin castigo
  s = applyAction(s, n3, { type: 'discard', cardId: s.players[s.turnIndex].hand[0].id }, now).state;
  const n4 = s.window!.nextId;
  const others4 = s.players.map((p) => p.id).filter((id) => id !== n3 && id !== n4);
  for (const id of others4) s = applyAction(s, id, { type: 'puedo' }, now + 10).state;
  assert.equal(s.phase, 'window');
  const h4 = s.players.find((p) => p.id === n4)!.hand.length;
  s = applyAction(s, n4, { type: 'drawDiscard' }, now + 2000).state;
  assert.equal(s.phase, 'play');
  assert.equal(s.players.find((p) => p.id === n4)!.hand.length, h4 + 1, 'el del turno la coge sin castigo');

  // al vencer los 7 s gana el más cercano en el orden de juego, aunque pulsara el último
  s = applyAction(s, n4, { type: 'discard', cardId: s.players[s.turnIndex].hand[0].id }, now + 3000).state;
  const ord = s.players.map((p) => p.id);
  const i5 = ord.indexOf(n4);
  const nx = ord[(i5 + 1) % 4], near = ord[(i5 + 2) % 4], far = ord[(i5 + 3) % 4];
  const hn = s.players.find((p) => p.id === near)!.hand.length;
  s = applyAction(s, far, { type: 'puedo' }, now + 3100).state;
  s = applyAction(s, near, { type: 'puedo' }, now + 9000).state;
  assert.equal(s.phase, 'window');
  assert.equal(applyAction(s, nx, { type: 'tick' }, now + 9999).state.phase, 'window', 'no vence antes de 7 s');
  s = applyAction(s, nx, { type: 'tick' }, now + 3000 + 7001).state;
  assert.equal(s.phase, 'draw');
  assert.equal(s.players.find((p) => p.id === near)!.hand.length, hn + 2, 'gana el más cercano, no el más rápido');
  console.log('✓ ventana ¡PUEDO! de 7 s (prioridad del turno y del más cercano, castigo, carta viva)');
}
{
  // 2 jugadores: sin ventana, el siguiente roba con la carta viva
  let s = createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], { seed: 3, now: 0 });
  const t = s.players[s.turnIndex].id;
  s = applyAction(s, t, { type: 'drawDeck' }, 0).state;
  s = applyAction(s, t, { type: 'discard', cardId: s.players[s.turnIndex].hand[0].id }, 0).state;
  assert.equal(s.phase, 'draw');
  assert.equal(s.discardLive, true);
  console.log('✓ 2 jugadores: el descarte pasa directo al siguiente');
}
{
  const pts = (r: number) => cardPoints({ id: 'x', rank: r as Card['rank'], suit: 'S' });
  assert.deepEqual([2, 5, 9, 10, 11, 12, 13, 1].map(pts), [2, 5, 9, 10, 10, 10, 10, 20]);
  assert.equal(cardPoints({ id: 'j', rank: 0, suit: 'X' }), 50);
  console.log('✓ puntuación: 2–9 su número, figuras 10, As 20, Joker 50');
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
{
  // Un jugador se va: la IA juega por él hasta que vuelve
  const { runAbsentBots } = await import('../supabase/functions/_shared/engine/index.ts');
  let s = createGame([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }], { seed: 11, now: 0 });
  const away = s.players[s.turnIndex].id;
  const r = runAbsentBots(s, new Set([away]), 10);
  assert.ok(r.changed);
  assert.equal(r.state.players.find((p) => p.id === away)!.connected, false);
  assert.notEqual(r.state.players[r.state.turnIndex].id === away && r.state.phase !== 'window', true, 'la IA ha jugado su turno');
  const back = runAbsentBots(r.state, new Set(), 20);
  assert.equal(back.state.players.find((p) => p.id === away)!.connected, true);
  console.log('✓ IA sustituta para jugadores ausentes');
}

// ═════════════ MODO FRENÉTICO ═════════════
{
  const { MODS, meldRules, eligible, drawMods, modHandPoints, ruleFor: rf } = await import('../supabase/functions/_shared/engine/index.ts');
  const M = (id: any) => meldRules(id);
  // combinaciones
  assert.ok(buildEscalera(cs('4S 5S 6S'), M('escCortas')), 'escalera de 3');
  assert.equal(buildEscalera(cs('4S 5S 6S'), M(null)), null);
  assert.equal(buildEscalera(cs('4S 5S 6S 7S'), M('escLargas')), null, 'largas: mínimo 5');
  assert.ok(buildEscalera(cs('4S 5S 6S 7S 8S'), M('escLargas')));
  assert.equal(buildTrio(cs('8S 8H 8D'), M('triosDobles')), null, 'cuartetos');
  assert.ok(buildTrio(cs('8S 8H 8D 8C'), M('triosDobles')));
  assert.ok(buildTrio(cs('8S 8H AD'), M('asesLocos')), 'el As hace de comodín');
  assert.ok(buildEscalera(cs('4S AH 6S 7S'), M('asesLocos')));
  assert.ok(buildTrio(cs('AS AH AD'), M('asesLocos')), 'trío de Ases sigue valiendo');
  assert.equal(buildEscalera(cs('4S JK 6S 7S'), M('escPuras')), null, 'escaleras puras');
  assert.equal(buildTrio(cs('8S 8H JK'), M('triosPuros')), null, 'tríos puros');
  assert.ok(buildEscalera(cs('4S JK JK 7S'), M('encadenados')), 'jokers seguidos');
  assert.ok(buildEscalera(cs('4S 5C 6S 7C'), M('escColor')), 'mismo color');
  assert.equal(buildEscalera(cs('4S 5H 6S 7C'), M('escColor')), null);
  assert.ok(buildEscalera(cs('4S 5H 6C 7D'), M('brasilena')), 'rojo-negro alterno');
  assert.equal(buildEscalera(cs('4S 5C 6H 7D'), M('brasilena')), null);
  assert.ok(buildEscalera(cs('QS KS AS 2S 3S'), M('circular')), 'Q-K-A-2-3');
  assert.equal(buildEscalera(cs('QS KS AS 2S 3S'), M(null)), null);
  assert.equal(buildEscalera(cs('AS 2S 3S 4S'), M('sinExtremos')), null, 'sin As en escaleras');
  assert.ok(buildTrio(cs('AS AH AD'), M('sinExtremos')));
  const circ = buildEscalera(cs('JS QS KS AS'), M('circular'))!;
  assert.ok(attachCard(circ, C('2S'), M('circular')), 'apoyar dando la vuelta');
  assert.ok(findContract(cs('4S 5C 6S 9H 9D 9C'), 1, 1, M('escCortas')) === null, 'escCortas exige mismo palo');
  assert.ok(findContract(cs('4S 5S 6S 9H 9D 9C'), 1, 1, M('escCortas')));
  assert.ok(findContract(cs('4S 5C 6S 7C 9H 9D 9C'), 1, 1, M('escColor')));
  assert.ok(findContract(cs('4S 5H 6C 7D 9H 9D 9C'), 1, 1, M('brasilena')));
  assert.ok(partitionExact(cs('QS KS AS 2S 5H 6H 7H 8H 9D 10D JD QD KD'), 0, 3, M('circular')));
  assert.ok(findContract(cs('8S 8H AD 3C 3D AH'), 2, 0, M('asesLocos')), 'tríos con Ases de comodín');
  // puntuación
  const H = cs('5H 5S KS JK');
  assert.equal(modHandPoints(H, 'rojasDoble'), 10 + 5 + 10 + 50);
  assert.equal(modHandPoints(H, 'negrasDoble'), 5 + 10 + 20 + 50);
  assert.equal(modHandPoints(H, 'paloMaldito', 'S'), 5 + 15 + 30 + 50);
  assert.equal(modHandPoints(H, 'realezaArrolladora'), 5 + 5 + 25 + 50);
  assert.equal(modHandPoints(H, 'comodinToxico'), 5 + 5 + 10 + 100);
  assert.equal(modHandPoints(cs('2S 3S 10S KS'), 'pares'), 2 + 5 + 3 + 10 + 5 + 10);
  assert.equal(modHandPoints(cs('AS 3S KS'), 'impares'), 25 + 8 + 10);
  assert.equal(modHandPoints(cs('AS 3S'), 'lluviaAses'), 8);
  assert.equal(modHandPoints(cs('AS 3S'), 'amnistia'), 12);
  // sorteo: 7 distintos y válidos para su ronda
  for (let seed = 1; seed < 200; seed++) {
    let x = seed;
    const rnd = () => ((x = (x * 16807) % 2147483647) / 2147483647);
    const players = 2 + (seed % 7);
    const mods = drawMods(players, rnd);
    assert.equal(new Set(mods).size, 7, 'sin repetir');
    mods.forEach((m, i) => assert.ok(m && eligible(m, rf(i + 1), players), `${m} en ronda ${i + 1}`));
  }
  assert.equal(MODS.length, 52);
  console.log('✓ Frenético: reglas de combinaciones, puntuación y sorteo');

  // ¡PUEDO! modificado
  const forced = (mod: any, n = 4, seed = 5) => {
    const g = createGame(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `P${i}` })), { seed, now: 0, frenetic: true });
    g.mods = Array(7).fill(mod);
    g.round = 2;
    g.phase = 'roundEnd';
    return applyAction(g, 'p0', { type: 'nextRound' }, 0).state; // ronda 3 con el modificador
  };
  let g = forced('silencio');
  let t = g.players[g.turnIndex].id;
  g = applyAction(g, t, { type: 'drawDeck' }, 0).state;
  g = applyAction(g, t, { type: 'discard', cardId: g.players[g.turnIndex].hand[0].id }, 0).state;
  assert.equal(g.phase, 'draw', 'Silencio: sin ventana');
  g = forced('reflejos');
  t = g.players[g.turnIndex].id;
  g = applyAction(g, t, { type: 'drawDeck' }, 0).state;
  g = applyAction(g, t, { type: 'discard', cardId: g.players[g.turnIndex].hand[0].id }, 0).state;
  assert.equal(g.window!.deadline, 3000, 'Reflejos: 3 s');
  g = forced('puedoDoble');
  t = g.players[g.turnIndex].id;
  g = applyAction(g, t, { type: 'drawDeck' }, 0).state;
  g = applyAction(g, t, { type: 'discard', cardId: g.players[g.turnIndex].hand[0].id }, 0).state;
  const claimer = g.players.find((p) => p.id !== t && p.id !== g.window!.nextId)!.id;
  const hc = g.players.find((p) => p.id === claimer)!.hand.length;
  g = applyAction(g, claimer, { type: 'puedo' }, 10).state;
  g = applyAction(g, claimer, { type: 'tick' }, 8000).state;
  assert.equal(g.players.find((p) => p.id === claimer)!.hand.length, hc + 3, '¡PUEDO! doble: carta + 2 de castigo');
  // regalo envenenado
  g = forced('regalo', 3);
  assert.equal(g.phase, 'gift');
  const before = g.players.map((p) => p.hand.length);
  const gifted = g.players.map((p) => [p.hand[0].id, p.hand[1].id]);
  g.players.forEach((p, i) => { g = applyAction(g, p.id, { type: 'gift', cardIds: gifted[i] }, 0).state; });
  assert.equal(g.phase, 'draw');
  assert.deepEqual(g.players.map((p) => p.hand.length), before, 'cada uno sigue con las mismas cartas');
  assert.ok(g.players[1].hand.some((c) => c.id === gifted[0][0]), 'el regalo va al jugador de la derecha');
  // barajas
  assert.ok(forced('nocheNegra').deck.every((c) => c.suit === 'X' || c.suit === 'S' || c.suit === 'C'));
  assert.ok(forced('barajaCorta').deck.every((c) => c.suit === 'X' || c.rank <= 7));
  assert.ok(forced('realeza').deck.every((c) => c.suit === 'X' || c.rank >= 7));
  assert.ok(forced('huelga').deck.every((c) => c.suit !== 'X'));
  assert.equal(forced('manoLlena').players[0].hand.length, 12, 'ronda 3: 9 + 3 cartas');
  console.log('✓ Frenético: ¡PUEDO!, regalos y barajas');

  // ── segunda tanda ──
  const disc = (x: GameState, t0 = 0) => { const id = x.players[x.turnIndex].id; x = applyAction(x, id, { type: 'drawDeck' }, t0).state; return applyAction(x, id, { type: 'discard', cardId: x.players[x.turnIndex].hand[0].id }, t0).state; };
  // subasta: gana la puja más alta aunque esté más lejos
  g = forced('subasta', 4);
  g = disc(g);
  { const w = g.window!; const ord = g.players.map((p) => p.id); const i = ord.indexOf(w.nextId);
    const near = ord[(i + 1) % 4], far = ord[(i + 2) % 4];
    const hf = g.players.find((p) => p.id === far)!.hand.length;
    g = applyAction(g, near, { type: 'puedo', bid: 1 }, 10).state;
    g = applyAction(g, far, { type: 'puedo', bid: 3 }, 20).state;
    g = applyAction(g, w.nextId, { type: 'pass' }, 30).state;
    assert.equal(g.players.find((p) => p.id === far)!.hand.length, hf + 4, 'subasta: gana el que puja 3 (+1 carta +3 castigo)'); }
  // pozo explosivo
  g = forced('pozoExplosivo', 2);
  { const handsBefore = () => g.players.map((p) => p.hand.length);
    for (let k = 0; k < 6; k++) g = disc(g, k);
    assert.equal(g.pileRun, 6 + 0, '6 descartes seguidos');
    const hb = handsBefore();
    const t = g.players[g.turnIndex].id;
    g = applyAction(g, t, { type: 'drawDeck' }, 100).state;
    assert.equal(g.pileRun, 0, 'explota');
    assert.ok(g.log.some((l) => l.text.includes('explota')));
    assert.deepEqual(g.players.map((p, i) => p.hand.length - hb[i]), g.players.map((p) => (p.id === t ? 2 : 1)), 'todos roban 1'); }
  // turno doble
  g = forced('turnoDoble', 4);
  { const t = g.players[g.turnIndex].id;
    g = disc(g);
    assert.equal(g.window!.sameTurn, true);
    g = applyAction(g, t, { type: 'tick' }, 8000).state;
    assert.equal(g.players[g.turnIndex].id, t, 'sigue siendo su turno');
    assert.equal(g.subTurn, 1);
    g = disc(g, 9000);
    g = applyAction(g, t, { type: 'tick' }, 17000).state;
    assert.notEqual(g.players[g.turnIndex].id, t, 'tras el 2.º descarte pasa el turno'); }
  // tú a tu bola: 1 trío + 1 escalera vale en la ronda 3 (que pide 2 escaleras)
  g = forced('tuBola', 2);
  { const t = g.players[g.turnIndex];
    t.hand = cs('8S 8H 8D 4C 5C 6C 7C 2H 9S KD');
    g = applyAction(g, t.id, { type: 'drawDeck' }, 0).state;
    const h = g.players[g.turnIndex].hand;
    const ids = (q: string) => q.split(' ').map((x) => h.find((c) => `${c.rank === 1 ? 'A' : c.rank === 11 ? 'J' : c.rank === 12 ? 'Q' : c.rank === 13 ? 'K' : c.rank}${c.suit}` === x)!.id);
    const r = applyAction(g, t.id, { type: 'layDown', melds: [ids('8S 8H 8D'), ids('4C 5C 6C 7C')] }, 0);
    assert.ok(r.result.ok, r.result.error); }
  // último suspiro + cartas doradas
  g = forced('ultimoSuspiro', 3);
  { const t = g.players[g.turnIndex];
    t.hand = cs('8S 8H 8D 4C 5C 6C 7C 9C 10C JC');
    g.deck.push(C('QC'));
    g = applyAction(g, t.id, { type: 'drawDeck' }, 0).state;
    const h = g.players[g.turnIndex].hand;
    const r = applyAction(g, t.id, { type: 'layDown', melds: [h.filter((c) => c.suit === 'C').slice(0, 4).map((c) => c.id), h.filter((c) => c.suit === 'C').slice(4).map((c) => c.id)], attachments: [] }, 0);
    assert.ok(!r.result.ok || r.state.phase !== 'lastBreath'); }
  console.log('✓ Frenético 2: subasta, pozo explosivo, turno doble, tú a tu bola');

  // Partidas completas bot contra bot con cada modificador en todas las rondas donde encaja
  let fg = 0;
  for (const def of MODS) {
    for (const n of [2, 4, 7]) {
      let now = 1_000_000;
      let s = createGame(Array.from({ length: n }, (_, i) => ({ id: `p${i}`, name: `B${i}`, isBot: true })), { seed: n * 131 + def.id.length, now, frenetic: true });
      s.mods = Array.from({ length: 7 }, (_, i) => (eligible(def.id, rf(i + 1), n) ? def.id : null));
      s.round = 0; s.phase = 'roundEnd';
      s = applyAction(s, 'p0', { type: 'nextRound' }, now).state;
      const sum = (x: GameState) => total(x);
      let expected = sum(s);
      let round = s.round;
      let steps = 0;
      let rs = n + 3;
      const rnd = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
      while (s.phase !== 'gameOver') {
        if (++steps > 40000) throw new Error(`atascada: ${def.id} ${n}j ronda ${s.round} fase ${s.phase}`);
        now += 50;
        if (s.phase === 'roundEnd') { s = applyAction(s, 'p0', { type: 'nextRound' }, now).state; expected = sum(s); round = s.round; continue; }
        let acted = false;
        for (const p of s.players) {
          const a = botAction(s, p.id, rnd);
          if (!a) continue;
          const r = applyAction(s, p.id, a, now);
          if (!r.result.ok) throw new Error(`${def.id}: acción rechazada ${JSON.stringify(a).slice(0, 120)}: ${r.result.error}`);
          s = r.state; acted = true; break;
        }
        if (!acted) { now += 16000; s = applyAction(s, 'p0', { type: 'tick' }, now).state; }
        if (s.round === round && s.phase !== 'roundEnd' && s.phase !== 'gameOver') assert.equal(sum(s), expected, `${def.id}: conservación de cartas`);
        getView(s, 'p0');
      }
      fg++;
    }
  }
  console.log(`✓ Frenético: ${fg} partidas completas de bots (52 modificadores × 2, 4 y 7 jugadores)`);
  // sorteo real de punta a punta
  for (let seed = 1; seed <= 10; seed++) {
    let now = 0;
    let s = createGame(Array.from({ length: 4 }, (_, i) => ({ id: `p${i}`, name: `B${i}`, isBot: true })), { seed, now, frenetic: true });
    let steps = 0;
    while (s.phase !== 'gameOver') {
      if (++steps > 40000) throw new Error('atascada');
      now += 50;
      if (s.phase === 'roundEnd') { s = applyAction(s, 'p0', { type: 'nextRound' }, now).state; continue; }
      let acted = false;
      for (const p of s.players) { const a = botAction(s, p.id); if (!a) continue; const r = applyAction(s, p.id, a, now); assert.ok(r.result.ok, r.result.error); s = r.state; acted = true; break; }
      if (!acted) { now += 16000; s = applyAction(s, 'p0', { type: 'tick' }, now).state; }
    }
    assert.equal(s.results.length, 7);
  }
  console.log('✓ Frenético: 10 partidas con sorteo real');
}
