// ─────────────────────────────────────────────────────────────
//  Máquina de estados autoritativa de El Continental.
//  applyAction() es PURA respecto a su entrada (clona el estado).
// ─────────────────────────────────────────────────────────────
import type { Action, ActionResult, Card, GameEvent, GameState, GameView, LogEntry, Meld, PlayerState } from './types.ts';
import { SUITS, SUIT_NAME, SUIT_SYMBOL, buildDeck, cardLabel, cardPoints, decksForPlayers, isJoker, isRed, nextRandom, shuffle } from './cards.ts';
import { ROUNDS, TOTAL_ROUNDS, ruleFor } from './rules.ts';
import { attachCards, buildMeld, findSwappableJoker, swapJoker } from './melds.ts';
import {
  MECHA_MS, MODS, PUEDO_QUOTA, allOrNothing, contractLabel, contractOptions, currentMod, drawMods, modDef, modHandPoints,
  puedoPenalty, puedoWindowMs, rulesOf,
} from './modifiers.ts';

export interface NewPlayer {
  id: string;
  name: string;
  isBot?: boolean;
}

export function createGame(
  players: NewPlayer[],
  opts: { seed?: number; now?: number; turnTimeoutMs?: number | null; frenetic?: boolean; forceMod?: string | null } = {},
): GameState {
  const now = opts.now ?? Date.now();
  const state: GameState = {
    version: 0,
    seed: (opts.seed ?? Math.floor(Math.random() * 2 ** 31)) | 0,
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      hand: [],
      laidDown: false,
      score: 0,
      connected: true,
    })),
    round: 1,
    dealerIndex: 0,
    turnIndex: 0,
    phase: 'draw',
    deck: [],
    discard: [],
    discardLive: true,
    melds: [],
    window: null,
    turnDeadline: null,
    meldCounter: 0,
    log: [],
    results: [],
    updatedAt: now,
    decks: decksForPlayers(players.length),
    turnTimeoutMs: opts.turnTimeoutMs ?? null,
    reshuffles: 0,
    lastDrawnId: null,
    mods: null,
  };
  if (opts.frenetic) {
    let seed = state.seed ^ 0x5bd1e995;
    const rnd = () => { const [r, ns] = nextRandom(seed); seed = ns; return r; };
    state.mods = drawMods(players.length, rnd);
    // para pruebas: ?mod=regalo fuerza un modificador en todas las rondas
    const forced = MODS.find((m) => m.id === opts.forceMod);
    if (forced) state.mods = state.mods.map(() => forced.id);
  }
  startRound(state, now);
  return state;
}

function log(s: GameState, text: string, kind: LogEntry['kind'] = 'info', now = Date.now()) {
  s.log.push({ t: now, text, kind });
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}

/** Evita rondas infinitas (p. ej. nadie puede apoyar sus últimas cartas). */
export const MAX_RESHUFFLES = 2;

const nameOf = (s: GameState, id: string) => s.players.find((p) => p.id === id)?.name ?? '?';
const idxOf = (s: GameState, id: string) => s.players.findIndex((p) => p.id === id);

/** Tiempo por turno de esta ronda ("Mecha corta" lo baja a 15 s). */
const turnMs = (s: GameState) => (currentMod(s) === 'mechaCorta' ? MECHA_MS : s.turnTimeoutMs);

/** Mazo de la ronda según el modificador (barajas filtradas se duplican para mantener el nº de cartas). */
function roundDeck(s: GameState, handSize: number): Card[] {
  const mod = currentMod(s);
  const keep = (c: Card): boolean => {
    if (isJoker(c)) return mod !== 'huelga';
    if (mod === 'nocheNegra') return !isRed(c);
    if (mod === 'sangreRoja') return isRed(c);
    if (mod === 'barajaCorta') return c.rank <= 7;
    if (mod === 'realeza') return c.rank >= 7;
    return true;
  };
  const full = buildDeck(s.decks).length;
  let k = s.decks;
  const sized = () => buildDeck(k).filter(keep);
  let deck = sized();
  const need = s.players.length * handSize + 12 + (mod === 'mazoCorto' ? 20 : 0);
  while ((deck.length < full && mod !== 'huelga' && mod !== 'mazoCorto') || deck.length < need) { k++; deck = sized(); }
  if (mod === 'lluviaAses') {
    for (let d = 0; d < k; d++) for (const su of SUITS) for (let i = 0; i < 2; i++) deck.push({ id: `${d}${su}1e${i}`, rank: 1, suit: su });
  }
  if (mod === 'lluviaComodines') for (let i = 0; i < 10; i++) deck.push({ id: `xJ${i}`, rank: 0, suit: 'X' });
  return deck;
}

function startRound(s: GameState, now: number) {
  const rule = ruleFor(s.round);
  const mod = currentMod(s);
  const handSize = rule.cards + (mod === 'manoLlena' ? 3 : 0);
  const [deck, seed] = shuffle(roundDeck(s, handSize), s.seed);
  s.seed = seed;
  s.deck = deck;
  if (mod === 'mazoCorto') s.deck.splice(0, 20);
  s.discard = [];
  s.melds = [];
  s.window = null;
  s.reshuffles = 0;
  s.puedoUsed = {};
  s.reveal = null;
  s.gifts = null;
  s.modSuit = null;
  s.golden = null;
  s.pileRun = 0;
  s.subTurn = 0;
  s.lastBreath = null;
  s.firstDown = null;
  s.extraPts = {};
  s.goldPlaced = {};
  if (mod === 'cartasDoradas') {
    // 6 cartas al azar de toda la baraja de la ronda brillan en dorado
    const ids = s.deck.filter((c) => !isJoker(c)).map((c) => c.id);
    const gold: string[] = [];
    while (gold.length < 6 && ids.length) {
      const [r, ns] = nextRandom(s.seed);
      s.seed = ns;
      gold.push(ids.splice(Math.floor(r * ids.length), 1)[0]);
    }
    s.golden = gold;
  }
  if (mod === 'paloMaldito') {
    const [r, ns] = nextRandom(s.seed);
    s.seed = ns;
    s.modSuit = SUITS[Math.floor(r * 4)];
  }
  for (const p of s.players) {
    p.hand = [];
    p.laidDown = false;
  }
  const n = s.players.length;
  for (let k = 0; k < handSize; k++) {
    for (let i = 1; i <= n; i++) s.players[(s.dealerIndex + i) % n].hand.push(s.deck.pop()!);
  }
  s.discard.push(s.deck.pop()!);
  s.discardLive = true;
  s.turnIndex = (s.dealerIndex + 1) % n;
  s.phase = 'draw';
  s.lastDrawnId = null;
  s.turnDeadline = turnMs(s) ? now + turnMs(s)! : null;
  log(s, `— Ronda ${s.round}: ${contractLabel(s.round, mod)} · ${handSize} cartas —`, 'info', now);
  const def = modDef(mod);
  if (def) {
    log(s, `Modificador · ${def.name}: ${def.desc}`, 'info', now);
    if (mod === 'paloMaldito' && s.modSuit) log(s, `Palo maldito: ${SUIT_NAME[s.modSuit]} ${SUIT_SYMBOL[s.modSuit]} (×3)`, 'info', now);
  }
  if (mod === 'regalo') {
    s.phase = 'gift';
    s.gifts = {};
    s.turnDeadline = s.turnTimeoutMs ? now + Math.max(30_000, s.turnTimeoutMs) : null;
  }
}

/** "Regalo envenenado": cuando todos han elegido, cada uno pasa sus 2 cartas al de su derecha. */
function finishGifts(s: GameState, now: number) {
  const n = s.players.length;
  const gifts = s.gifts ?? {};
  const moving = s.players.map((p) => {
    const ids = gifts[p.id] ?? autoGift(p.hand);
    const set = new Set(ids);
    const cards = p.hand.filter((c) => set.has(c.id));
    p.hand = p.hand.filter((c) => !set.has(c.id));
    return cards;
  });
  s.players.forEach((_, i) => s.players[(i + 1) % n].hand.push(...moving[i]));
  s.gifts = null;
  s.phase = 'draw';
  s.turnDeadline = turnMs(s) ? now + turnMs(s)! : null;
  log(s, 'Regalos entregados: cada uno recibe 2 cartas de su izquierda.', 'info', now);
}

/** Si alguien no elige a tiempo: regala sus 2 cartas de más valor que no sean Jokers. */
const autoGift = (hand: Card[]) =>
  hand.filter((c) => !isJoker(c)).sort((a, b) => cardPoints(b) - cardPoints(a)).concat(hand.filter(isJoker)).slice(0, 2).map((c) => c.id);

/** Roba del mazo; si está vacío baraja el pozo (menos la cima). */
function drawFromDeck(s: GameState): Card | null {
  if (!s.deck.length) {
    if (s.discard.length <= 1 || s.reshuffles >= MAX_RESHUFFLES || currentMod(s) === 'mazoCorto') return null;
    s.reshuffles += 1;
    const top = s.discard.pop()!;
    const [d, seed] = shuffle(s.discard, s.seed);
    s.seed = seed;
    s.deck = d;
    s.discard = [top];
    log(s, 'El mazo se agotó: se baraja el pozo.', 'info');
  }
  return s.deck.pop() ?? null;
}

function beginTurn(s: GameState, index: number, now: number, sameTurn = false) {
  s.turnIndex = index;
  s.phase = 'draw';
  s.lastDrawnId = null;
  s.subTurn = sameTurn ? 1 : 0;
  s.turnDeadline = turnMs(s) ? now + turnMs(s)! : null;
  // "Todos abajo": cada vez que vuelve el turno del primero en bajar, los que no han bajado suman 3
  if (!sameTurn && currentMod(s) === 'todosAbajo' && s.firstDown === s.players[index].id) {
    const late = s.players.filter((p) => !p.laidDown);
    if (late.length) {
      s.extraPts = { ...(s.extraPts ?? {}) };
      for (const p of late) s.extraPts[p.id] = (s.extraPts[p.id] ?? 0) + 3;
      log(s, `Todos abajo: +3 para ${late.map((p) => p.name).join(', ')}.`, 'info', now);
    }
  }
}

/** "Pozo explosivo": a los 6 descartes sin que nadie coja del pozo, se baraja todo y cada uno roba 1. */
function maybeExplode(s: GameState, now: number, events: GameEvent[]) {
  if (currentMod(s) !== 'pozoExplosivo' || (s.pileRun ?? 0) < 6) return;
  const [d, seed] = shuffle([...s.deck, ...s.discard], s.seed);
  s.seed = seed;
  s.deck = d;
  s.discard = [];
  s.pileRun = 0;
  for (const p of s.players) {
    const c = s.deck.pop();
    if (c) p.hand.push(c);
  }
  const top = s.deck.pop();
  if (top) s.discard.push(top);
  s.discardLive = false;
  log(s, '¡El pozo explota! Se baraja en el mazo y todos roban 1 carta.', 'puedo', now);
  events.push('puedo');
}

/** Cierre de ronda; con "Último suspiro" los demás tienen 10 s para meter cartas antes de contar. */
function closeRound(s: GameState, closerId: string, bonus: boolean, now: number, events: GameEvent[]) {
  if (currentMod(s) === 'ultimoSuspiro' && !s.lastBreath) {
    s.phase = 'lastBreath';
    s.window = null;
    s.lastBreath = { closerId, bonus, done: [] };
    s.turnDeadline = now + LAST_BREATH_MS;
    log(s, `${nameOf(s, closerId)} cierra… ¡Último suspiro! 10 s para meter cartas.`, 'close', now);
    events.push('window');
    return;
  }
  endRound(s, closerId, bonus, now);
  events.push(s.phase === 'gameOver' ? 'gameOver' : 'roundEnd');
}

function finishLastBreath(s: GameState, now: number, events: GameEvent[]) {
  const lb = s.lastBreath!;
  s.lastBreath = null;
  endRound(s, lb.closerId, lb.bonus, now);
  events.push(s.phase === 'gameOver' ? 'gameOver' : 'roundEnd');
}

const LAST_BREATH_MS = 10_000;

function endRound(s: GameState, closerId: string | null, bonus: boolean, now: number) {
  const rule = ruleFor(s.round);
  const mod = currentMod(s);
  const bonusPts = rule.bonus * (mod === 'premioGordo' ? 2 : 1);
  const deltas: Record<string, number> = {};
  const gold = new Set(s.golden ?? []);
  for (const p of s.players) {
    let d = p.id === closerId ? (bonus ? bonusPts : 0) : modHandPoints(p.hand, mod, s.modSuit);
    if (mod === 'cartasDoradas') {
      // −10 por cada dorada que hayas puesto en la mesa (en tus combinaciones o en las de otros)
      d -= 10 * (s.goldPlaced?.[p.id] ?? 0);
      // +10 por cada dorada que te pillen en la mano
      d += 10 * p.hand.filter((c) => gold.has(c.id)).length;
    }
    if (mod === 'pedirCaro') d += 5 * (s.puedoUsed?.[p.id] ?? 0);
    d += s.extraPts?.[p.id] ?? 0;
    deltas[p.id] = d;
    p.score += d;
  }
  s.results.push({ round: s.round, closerId, bonus, deltas });
  s.window = null;
  s.turnDeadline = null;
  if (closerId) {
    log(s, bonus ? `¡${nameOf(s, closerId)} cierra SIN descartar! (${bonusPts} pts)` : `${nameOf(s, closerId)} cierra la ronda.`, 'close', now);
  } else {
    log(s, 'Mazo agotado por última vez: la ronda termina sin cierre y todos suman sus cartas.', 'close', now);
  }
  s.phase = s.round >= TOTAL_ROUNDS ? 'gameOver' : 'roundEnd';
  if (s.phase === 'gameOver') {
    const best = Math.min(...s.players.map((p) => p.score));
    const winners = s.players.filter((p) => p.score === best).map((p) => p.name);
    log(s, `🏆 Gana ${winners.join(' y ')} con ${best} puntos`, 'close', now);
  }
}

function resolveWindow(s: GameState, now: number, events: GameEvent[]) {
  const w = s.window!;
  const n = s.players.length;
  const nextIdx = idxOf(s, w.nextId);
  const top = s.discard[s.discard.length - 1];
  s.window = null;
  if (!w.sameTurn && w.claims.includes(w.nextId) && top && top.id === w.card.id) {
    s.pileRun = 0;
    s.discard.pop();
    const p = s.players[nextIdx];
    p.hand.push(top);
    s.turnIndex = nextIdx;
    s.phase = 'play';
    s.lastDrawnId = top.id;
    s.turnDeadline = turnMs(s) ? now + turnMs(s)! : null;
    log(s, `${p.name} coge ${cardLabel(top)} del pozo.`, 'draw', now);
    events.push('draw');
    return;
  }
  if (w.claims.length && top && top.id === w.card.id) {
    // prioridad: el más cercano al jugador del turno, siguiendo el orden de juego
    let winner: PlayerState | null = null;
    let best = -1;
    for (let k = 0; k < n; k++) {
      const p = s.players[(nextIdx + k) % n];
      if (!w.claims.includes(p.id)) continue;
      // "Subasta": gana la puja más alta; si empatan, el más cercano
      const bid = currentMod(s) === 'subasta' ? (w.bids?.[p.id] ?? 1) : 0;
      if (bid > best) { winner = p; best = bid; }
    }
    if (winner) {
      s.pileRun = 0;
      s.discard.pop();
      winner.hand.push(top);
      let pen = puedoPenalty(currentMod(s));
      if (currentMod(s) === 'subasta') pen = best;
      if (currentMod(s) === 'castigoAleatorio') {
        const [r, ns] = nextRandom(s.seed);
        s.seed = ns;
        pen = 1 + Math.floor(r * 3);
      }
      for (let k = 0; k < pen; k++) {
        const extra = drawFromDeck(s);
        if (extra) winner.hand.push(extra);
      }
      s.puedoUsed = { ...(s.puedoUsed ?? {}), [winner.id]: (s.puedoUsed?.[winner.id] ?? 0) + 1 };
      log(s, `¡${winner.name} hizo ¡PUEDO! (+${cardLabel(top)}${pen ? ` y ${pen} de castigo` : ', sin castigo'})`, 'puedo', now);
      events.push('puedo');
    }
  }
  const taken = w.claims.length > 0;
  beginTurn(s, nextIdx, now, !!w.sameTurn);
  // Si nadie la pidió, la carta sigue viva: el jugador del turno puede cogerla durante su turno
  // (en el "Turno doble" es su propio descarte: no puede cogerlo)
  s.discardLive = !taken && !w.sameTurn;
}

/** Jugadores que pueden decir ¡PUEDO! (todos menos quien descarta y quien tiene el turno). */
const windowParticipants = (s: GameState, w: { discarderId: string; nextId: string }) =>
  s.players.filter((p) => p.id !== w.discarderId && p.id !== w.nextId).map((p) => p.id);

/** Avanza temporizadores (ventana ¡PUEDO! y tiempo de turno online). */
function advanceTime(s: GameState, now: number, events: GameEvent[]) {
  if (s.phase === 'gift' && s.turnDeadline && now >= s.turnDeadline) {
    log(s, 'Se acabó el tiempo de elegir regalo: se reparten automáticamente.', 'info', now);
    finishGifts(s, now);
    events.push('gift');
    return;
  }
  if (s.phase === 'lastBreath' && s.turnDeadline && now >= s.turnDeadline) return finishLastBreath(s, now, events);
  if (s.phase === 'window' && s.window && now >= s.window.deadline) resolveWindow(s, now, events);
  if ((s.phase === 'draw' || s.phase === 'play') && s.turnDeadline && now >= s.turnDeadline) {
    const p = s.players[s.turnIndex];
    log(s, `${p.name} agotó su tiempo: juego automático.`, 'info', now);
    if (s.phase === 'draw') {
      maybeExplode(s, now, events);
      const c = drawFromDeck(s);
      if (!c) return endRound(s, null, false, now);
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = 'play';
    }
    const lowest = () => p.hand.filter((c) => !isJoker(c)).sort((a, b) => cardPoints(a) - cardPoints(b))[0];
    const card = (currentMod(s) === 'mechaCorta' ? lowest() : undefined)
      ?? p.hand.find((c) => c.id === s.lastDrawnId) ?? p.hand[p.hand.length - 1];
    doDiscard(s, p, card, now, events);
  }
}

function doDiscard(s: GameState, p: PlayerState, card: Card, now: number, events: GameEvent[]) {
  p.hand = p.hand.filter((c) => c.id !== card.id);
  s.discard.push(card);
  s.pileRun = (s.pileRun ?? 0) + 1;
  events.push('discard');
  log(s, `${p.name} descarta ${cardLabel(card)}.`, 'discard', now);
  if (p.hand.length === 0) {
    closeRound(s, p.id, false, now, events);
    return;
  }
  const n = s.players.length;
  // "Turno doble": tras el primer descarte el turno sigue siendo suyo
  const sameTurn = currentMod(s) === 'turnoDoble' && (s.subTurn ?? 0) === 0;
  const nextIdx = sameTurn ? idxOf(s, p.id) : (idxOf(s, p.id) + 1) % n;
  const nextId = s.players[nextIdx].id;
  if (windowParticipants(s, { discarderId: p.id, nextId }).length === 0 || currentMod(s) === 'silencio') {
    // 2 jugadores (o "Silencio"): nadie más puede decir ¡PUEDO!, pasa directamente al siguiente con la carta viva
    beginTurn(s, nextIdx, now, sameTurn);
    s.discardLive = !sameTurn;
    return;
  }
  s.phase = 'window';
  s.turnDeadline = null;
  s.discardLive = true;
  s.window = {
    discarderId: p.id,
    nextId,
    card,
    deadline: now + puedoWindowMs(currentMod(s)),
    durationMs: puedoWindowMs(currentMod(s)),
    claims: [],
    passes: [],
    ...(sameTurn ? { sameTurn: true } : {}),
    ...(currentMod(s) === 'subasta' ? { bids: {} } : {}),
  };
  events.push('window');
}

/**
 * ¿Se puede cerrar la ventana antes de los 7 s?
 * - Si el jugador del turno coge la carta: sí (tiene prioridad sobre todos).
 * - Si alguien ha pedido ¡PUEDO!, el jugador del turno conserva su derecho: solo se cierra
 *   antes de tiempo si él ha PASADO y todos los demás han respondido.
 * - Si nadie la ha pedido y todos los demás han pasado: sí (la carta sigue viva para el del turno).
 * En cualquier otro caso se espera a que venzan los 7 s, y entonces gana el ¡PUEDO! más cercano en el orden de juego.
 */
function checkWindowComplete(s: GameState, now: number, events: GameEvent[]) {
  const w = s.window!;
  if (!w.sameTurn && w.claims.includes(w.nextId)) return resolveWindow(s, now, events);
  const others = windowParticipants(s, w);
  const allAnswered = others.every((id) => w.claims.includes(id) || w.passes.includes(id));
  if (!allAnswered) return;
  const someoneClaimed = others.some((id) => w.claims.includes(id));
  if (!someoneClaimed || w.sameTurn || w.passes.includes(w.nextId)) resolveWindow(s, now, events);
}

function takeFromHand(p: PlayerState, ids: string[]): Card[] | null {
  const set = new Set(ids);
  if (set.size !== ids.length) return null;
  const cards = p.hand.filter((c) => set.has(c.id));
  return cards.length === ids.length ? cards : null;
}

function afterHandChange(s: GameState, p: PlayerState, now: number, events: GameEvent[]) {
  if (p.hand.length === 0) closeRound(s, p.id, true, now, events);
}

/** "Cartas doradas": apunta las doradas que el jugador pone en la mesa. */
function countGold(s: GameState, p: PlayerState, cards: Card[]) {
  if (!s.golden?.length) return;
  const n = cards.filter((c) => s.golden!.includes(c.id)).length;
  if (n) s.goldPlaced = { ...(s.goldPlaced ?? {}), [p.id]: (s.goldPlaced?.[p.id] ?? 0) + n };
}

/** "Mesa blindada": tras bajar, solo se mete si te quedan 0 o 1 cartas (la de descartar). */
const blindadaBlocks = (s: GameState, p: PlayerState, remaining: number) =>
  currentMod(s) === 'mesaBlindada' && remaining > 1;

export function applyAction(
  input: GameState,
  playerId: string,
  action: Action,
  now: number = Date.now(),
): { state: GameState; result: ActionResult } {
  const s: GameState = structuredClone(input);
  const events: GameEvent[] = [];
  const fail = (error: string) => ({ state: input, result: { ok: false, error } });

  const sig = (x: GameState) =>
    `${x.phase}|${x.turnIndex}|${x.round}|${x.deck.length}|${x.discard.length}|${x.window?.deadline ?? 0}|${x.log[x.log.length - 1]?.t ?? 0}`;
  const before = sig(s);
  advanceTime(s, now, events);
  if (action.type === 'tick' && sig(s) === before) return { state: input, result: { ok: true, noop: true, events } };

  const pIdx = idxOf(s, playerId);
  const p = s.players[pIdx];
  if (!p && action.type !== 'tick') return fail('No estás en esta partida.');
  const myTurn = pIdx === s.turnIndex;
  const rule = ruleFor(s.round);
  const mod = currentMod(s);
  const R = rulesOf(s);
  if (s.phase === 'gift' && action.type !== 'gift' && action.type !== 'tick') return fail('Primero elige las 2 cartas que vas a regalar.');
  if (s.phase === 'lastBreath' && !['attach', 'attachMany', 'pass', 'tick'].includes(action.type)) return fail('Último suspiro: solo puedes meter cartas o pasar.');

  switch (action.type) {
    case 'tick':
      break;

    case 'drawDeck': {
      if (s.phase !== 'draw' || !myTurn) return fail('No es momento de robar.');
      maybeExplode(s, now, events);
      const c = drawFromDeck(s);
      if (!c) {
        endRound(s, null, false, now);
        events.push('roundEnd');
        break;
      }
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = 'play';
      s.discardLive = false;
      events.push('draw');
      if (mod === 'mazoInvertido') {
        s.reveal = { card: c, playerId: p.id, at: now };
        log(s, `${p.name} roba del mazo: ${cardLabel(c)} (a la vista).`, 'draw', now);
      } else log(s, `${p.name} roba del mazo.`, 'draw', now);
      break;
    }

    case 'drawDiscard': {
      // El jugador al que le toca puede coger el descarte ya, sin esperar a que acabe la ventana
      if (s.phase === 'window' && s.window && s.window.nextId === p.id) {
        if (s.window.sameTurn) return fail('No puedes coger tu propio descarte.');
        if (s.window.passes.includes(p.id)) return fail('Ya has pasado esta carta.');
        s.window.claims.push(p.id);
        checkWindowComplete(s, now, events);
        break;
      }
      if (s.phase !== 'draw' || !myTurn) return fail('No es momento de robar.');
      if (!s.discardLive || !s.discard.length) return fail('La carta del pozo ya no está disponible.');
      const c = s.discard.pop()!;
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = 'play';
      s.discardLive = false;
      s.pileRun = 0;
      events.push('draw');
      log(s, `${p.name} coge ${cardLabel(c)} del pozo.`, 'draw', now);
      break;
    }

    case 'layDown': {
      if (s.phase !== 'play' || !myTurn) return fail('Solo puedes bajar en tu turno, tras robar.');
      if (p.laidDown) return fail('Ya has bajado tu jugada en esta ronda.');
      const allIds = action.melds.flat();
      const attachIds = (action.attachments ?? []).flatMap((a) => a.cardIds);
      const cards = takeFromHand(p, [...allIds, ...attachIds]);
      if (!cards) return fail('Cartas no válidas.');
      const byId = new Map(cards.map((c) => [c.id, c]));
      const newMelds: Meld[] = [];
      let trios = 0;
      let escs = 0;
      for (const group of action.melds) {
        const m = buildMeld(group.map((id) => byId.get(id)!), R);
        if (!m) return fail('Alguna combinación no es válida.');
        if (m.type === 'trio') trios++;
        else escs++;
        newMelds.push({ ...m, id: `m${++s.meldCounter}`, ownerId: p.id });
      }
      const extraOk = (mod === 'bajadasExtra' && trios >= rule.trios && escs >= rule.escaleras)
        || contractOptions(s.round, mod).some(([t, e]) => t === trios && e === escs);
      if (!extraOk) {
        return fail(`La jugada de esta ronda es${mod === 'bajadasExtra' ? ' como mínimo' : ' exactamente'}: ${contractLabel(s.round, mod)}.`);
      }
      const melds = [...s.melds, ...newMelds];
      for (const a of action.attachments ?? []) {
        const i = melds.findIndex((m) => m.id === a.meldId);
        if (i < 0) return fail('Combinación de destino no encontrada.');
        const next = attachCards(melds[i], a.cardIds.map((id) => byId.get(id)!), R);
        if (!next) return fail('Alguna carta no encaja donde quieres apoyarla.');
        melds[i] = next;
      }
      const remaining = p.hand.length - cards.length;
      if ((action.attachments ?? []).length && blindadaBlocks(s, p, remaining)) {
        return fail('Mesa blindada: solo puedes meter cartas cuando las colocas todas (menos 1 para descartar).');
      }
      if (allOrNothing(s) && remaining > 0) {
        return fail(`${s.round === TOTAL_ROUNDS ? 'Ronda 7' : 'Todo o nada'}: tienes que bajar TODAS tus cartas ligadas a la vez, sin que te sobre ninguna.`);
      }
      const used = new Set(cards.map((c) => c.id));
      p.hand = p.hand.filter((c) => !used.has(c.id));
      s.melds = melds;
      p.laidDown = true;
      if (!s.firstDown) s.firstDown = p.id;
      countGold(s, p, cards);
      events.push('down');
      log(s, `${p.name} baja su jugada (${contractLabel(s.round, mod)}).`, 'down', now);
      afterHandChange(s, p, now, events);
      break;
    }

    case 'attach':
    case 'attachMany': {
      const items = action.type === 'attach' ? [{ meldId: action.meldId, cardIds: action.cardIds }] : action.items;
      const breath = s.phase === 'lastBreath' && s.lastBreath;
      if (breath) {
        if (s.lastBreath!.closerId === p.id) return fail('Ya has cerrado.');
        if (s.lastBreath!.done.includes(p.id)) return fail('Ya has terminado.');
      } else {
        if (s.phase !== 'play' || !myTurn) return fail('Solo puedes apoyar en tu turno.');
        if (!p.laidDown && mod !== 'teLaMeto') return fail('Primero tienes que bajar tu jugada.');
      }
      const all = takeFromHand(p, items.flatMap((x) => x.cardIds));
      if (!all || !all.length) return fail('Cartas no válidas.');
      if (!breath && blindadaBlocks(s, p, p.hand.length - all.length)) {
        return fail('Mesa blindada: solo puedes meter cartas cuando las colocas todas de golpe (menos 1 para descartar).');
      }
      const byId = new Map(all.map((c) => [c.id, c]));
      for (const it of items) {
        const i = s.melds.findIndex((m) => m.id === it.meldId);
        if (i < 0) return fail('Combinación no encontrada.');
        const next = attachCards(s.melds[i], it.cardIds.map((id) => byId.get(id)!), R);
        if (!next) return fail('Esas cartas no encajan en esa combinación.');
        s.melds[i] = next;
      }
      const used = new Set(all.map((c) => c.id));
      p.hand = p.hand.filter((c) => !used.has(c.id));
      countGold(s, p, all);
      events.push('attach');
      log(s, `${p.name} apoya ${all.map(cardLabel).join(' ')} en la mesa.`, 'down', now);
      if (breath) {
        if (!p.hand.length) s.lastBreath = { ...s.lastBreath!, done: [...s.lastBreath!.done, p.id] };
        if (s.players.every((x) => x.id === s.lastBreath!.closerId || s.lastBreath!.done.includes(x.id))) finishLastBreath(s, now, events);
        break;
      }
      afterHandChange(s, p, now, events);
      break;
    }

    case 'swapJoker': {
      if (s.phase !== 'play' || !myTurn) return fail('Solo puedes cambiar Jokers en tu turno.');
      if (!p.laidDown) return fail('Primero tienes que bajar tu jugada.');
      if (mod === 'mesaBlindada') return fail('Mesa blindada: no se pueden cambiar Jokers.');
      const card = p.hand.find((c) => c.id === action.cardId);
      if (!card || isJoker(card)) return fail('Necesitas la carta natural exacta.');
      const i = s.melds.findIndex((m) => m.id === action.meldId);
      if (i < 0) return fail('Combinación no encontrada.');
      const r = swapJoker(s.melds[i], card, R);
      if (!r) return fail('Esa carta no sustituye a ningún Joker de esa escalera.');
      s.melds[i] = r.meld;
      p.hand = p.hand.filter((c) => c.id !== card.id);
      p.hand.push(r.joker);
      countGold(s, p, [card]);
      events.push('joker');
      log(s, `${p.name} robó un Joker de la mesa con ${cardLabel(card)}.`, 'joker', now);
      break;
    }

    case 'discard': {
      if (s.phase !== 'play' || !myTurn) return fail('Tienes que robar antes de descartar.');
      const card = p.hand.find((c) => c.id === action.cardId);
      if (!card) return fail('Carta no válida.');
      doDiscard(s, p, card, now, events);
      break;
    }

    case 'puedo': {
      if (s.phase !== 'window' || !s.window) return fail('La ventana de ¡PUEDO! está cerrada.');
      const w = s.window;
      if (w.discarderId === p.id) return fail('No puedes coger tu propio descarte.');
      if (w.claims.includes(p.id) || w.passes.includes(p.id)) return fail('Ya has respondido.');
      if (w.nextId === p.id && w.sameTurn) return fail('No puedes coger tu propio descarte.');
      if (w.nextId === p.id) {
        // el jugador del turno no hace ¡PUEDO!: la coge sin castigo
        w.claims.push(p.id);
        checkWindowComplete(s, now, events);
        break;
      }
      if (mod === 'cupo' && (s.puedoUsed?.[p.id] ?? 0) >= PUEDO_QUOTA) return fail(`Cupo limitado: ya has cantado ¡PUEDO! ${PUEDO_QUOTA} veces esta ronda.`);
      w.claims.push(p.id);
      if (mod === 'subasta') {
        const bid = Math.max(1, Math.min(3, Math.round(action.bid ?? 1)));
        w.bids = { ...(w.bids ?? {}), [p.id]: bid };
        log(s, `${p.name} puja ${bid} carta${bid > 1 ? 's' : ''} de castigo.`, 'puedo', now);
      }
      if (p.id !== w.nextId) log(s, `${p.name} grita ¡PUEDO!`, 'puedo', now);
      checkWindowComplete(s, now, events);
      break;
    }

    case 'pass': {
      if (s.phase === 'lastBreath' && s.lastBreath) {
        if (s.lastBreath.closerId === p.id || s.lastBreath.done.includes(p.id)) return fail('Ya has terminado.');
        s.lastBreath = { ...s.lastBreath, done: [...s.lastBreath.done, p.id] };
        if (s.players.every((x) => x.id === s.lastBreath!.closerId || s.lastBreath!.done.includes(x.id))) finishLastBreath(s, now, events);
        break;
      }
      if (s.phase !== 'window' || !s.window) return fail('La ventana de ¡PUEDO! está cerrada.');
      const w = s.window;
      if (w.discarderId === p.id) return fail('Es tu propio descarte.');
      if (w.claims.includes(p.id) || w.passes.includes(p.id)) return fail('Ya has respondido.');
      w.passes.push(p.id);
      checkWindowComplete(s, now, events);
      break;
    }

    case 'gift': {
      if (s.phase !== 'gift' || !s.gifts) return fail('No es momento de regalar.');
      if (s.gifts[p.id]) return fail('Ya has elegido tu regalo.');
      const ids = [...new Set(action.cardIds)];
      if (ids.length !== 2 || !takeFromHand(p, ids)) return fail('Elige exactamente 2 cartas de tu mano.');
      s.gifts = { ...s.gifts, [p.id]: ids };
      log(s, `${p.name} ha preparado su regalo.`, 'info', now);
      if (s.players.every((x) => s.gifts![x.id])) {
        finishGifts(s, now);
        events.push('gift');
      }
      break;
    }

    case 'nextRound': {
      if (s.phase !== 'roundEnd') return fail('La ronda no ha terminado.');
      s.round += 1;
      s.dealerIndex = (s.dealerIndex + 1) % s.players.length;
      startRound(s, now);
      break;
    }

    default:
      return fail('Acción desconocida.');
  }

  s.version += 1;
  s.updatedAt = now;
  return { state: s, result: { ok: true, events } };
}

export function getView(s: GameState, playerId: string, now: number = Date.now()): GameView {
  const me = s.players.find((p) => p.id === playerId);
  return {
    version: s.version,
    meId: playerId,
    hand: me ? me.hand : [],
    players: s.players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: p.isBot,
      handCount: p.hand.length,
      laidDown: p.laidDown,
      score: p.score,
      connected: p.connected,
    })),
    round: s.round,
    dealerIndex: s.dealerIndex,
    turnIndex: s.turnIndex,
    phase: s.phase,
    deckCount: s.deck.length,
    discardTop: s.discard.length ? s.discard[s.discard.length - 1] : null,
    discardCount: s.discard.length,
    discardLive: s.discardLive,
    melds: s.melds,
    window: s.window,
    turnDeadline: s.turnDeadline,
    turnTimeoutMs: s.phase === 'gift' ? (s.turnTimeoutMs ? Math.max(30_000, s.turnTimeoutMs) : null) : turnMs(s),
    log: s.log.slice(-30),
    results: s.results,
    serverNow: now,
    decks: s.decks,
    frenetic: !!s.mods,
    mods: s.mods ? s.mods.slice(0, s.round) : [],
    mod: currentMod(s),
    modSuit: s.modSuit ?? null,
    gift: s.phase === 'gift' && s.gifts ? { done: Object.keys(s.gifts), mine: s.gifts[playerId] ?? null } : null,
    deckTop: currentMod(s) === 'mazoRevelado' && s.deck.length ? s.deck[s.deck.length - 1] : null,
    reveal: s.reveal ?? null,
    puedoLeft: currentMod(s) === 'cupo' ? Math.max(0, PUEDO_QUOTA - (s.puedoUsed?.[playerId] ?? 0)) : null,
    golden: s.golden ?? [],
    pileRun: s.pileRun ?? 0,
    subTurn: s.subTurn ?? 0,
    lastBreath: s.lastBreath ? { closerId: s.lastBreath.closerId, done: s.lastBreath.done } : null,
    extraPts: Object.fromEntries(s.players.map((p) => [
      p.id,
      (s.extraPts?.[p.id] ?? 0) + (currentMod(s) === 'pedirCaro' ? 5 * (s.puedoUsed?.[p.id] ?? 0) : 0)
        - 10 * (s.goldPlaced?.[p.id] ?? 0),
    ])),
  };
}

/** Próximo instante en que el estado cambia solo (para programar 'tick'). */
export function nextDeadline(s: GameState): number | null {
  if (s.phase === 'window' && s.window) return s.window.deadline;
  if ((s.phase === 'draw' || s.phase === 'play' || s.phase === 'gift' || s.phase === 'lastBreath') && s.turnDeadline) return s.turnDeadline;
  return null;
}

export { ROUNDS, findSwappableJoker };
