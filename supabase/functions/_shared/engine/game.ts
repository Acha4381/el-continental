// ─────────────────────────────────────────────────────────────
//  Máquina de estados autoritativa de El Continental.
//  applyAction() es PURA respecto a su entrada (clona el estado).
// ─────────────────────────────────────────────────────────────
import type { Action, ActionResult, Card, GameEvent, GameState, GameView, LogEntry, Meld, PlayerState } from './types.ts';
import { buildDeck, cardLabel, decksForPlayers, handPoints, isJoker, shuffle } from './cards.ts';
import { ROUNDS, PUEDO_WINDOW_MS, TOTAL_ROUNDS, ruleFor } from './rules.ts';
import { attachCards, buildMeld, findSwappableJoker, swapJoker } from './melds.ts';

export interface NewPlayer {
  id: string;
  name: string;
  isBot?: boolean;
}

export function createGame(
  players: NewPlayer[],
  opts: { seed?: number; now?: number; turnTimeoutMs?: number | null } = {},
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
  };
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

function startRound(s: GameState, now: number) {
  const rule = ruleFor(s.round);
  const [deck, seed] = shuffle(buildDeck(s.decks), s.seed);
  s.seed = seed;
  s.deck = deck;
  s.discard = [];
  s.melds = [];
  s.window = null;
  s.reshuffles = 0;
  for (const p of s.players) {
    p.hand = [];
    p.laidDown = false;
  }
  const n = s.players.length;
  for (let k = 0; k < rule.cards; k++) {
    for (let i = 1; i <= n; i++) s.players[(s.dealerIndex + i) % n].hand.push(s.deck.pop()!);
  }
  s.discard.push(s.deck.pop()!);
  s.discardLive = true;
  s.turnIndex = (s.dealerIndex + 1) % n;
  s.phase = 'draw';
  s.lastDrawnId = null;
  s.turnDeadline = s.turnTimeoutMs ? now + s.turnTimeoutMs : null;
  log(s, `— Ronda ${s.round}: ${rule.label} · ${rule.cards} cartas —`, 'info', now);
}

/** Roba del mazo; si está vacío baraja el pozo (menos la cima). */
function drawFromDeck(s: GameState): Card | null {
  if (!s.deck.length) {
    if (s.discard.length <= 1 || s.reshuffles >= MAX_RESHUFFLES) return null;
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

function beginTurn(s: GameState, index: number, now: number) {
  s.turnIndex = index;
  s.phase = 'draw';
  s.lastDrawnId = null;
  s.turnDeadline = s.turnTimeoutMs ? now + s.turnTimeoutMs : null;
}

function endRound(s: GameState, closerId: string | null, bonus: boolean, now: number) {
  const rule = ruleFor(s.round);
  const deltas: Record<string, number> = {};
  for (const p of s.players) {
    const d = p.id === closerId ? (bonus ? rule.bonus : 0) : handPoints(p.hand);
    deltas[p.id] = d;
    p.score += d;
  }
  s.results.push({ round: s.round, closerId, bonus, deltas });
  s.window = null;
  s.turnDeadline = null;
  if (closerId) {
    log(s, bonus ? `¡${nameOf(s, closerId)} cierra SIN descartar! (${rule.bonus} pts)` : `${nameOf(s, closerId)} cierra la ronda.`, 'close', now);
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
  if (w.claims.includes(w.nextId) && top && top.id === w.card.id) {
    s.discard.pop();
    const p = s.players[nextIdx];
    p.hand.push(top);
    s.turnIndex = nextIdx;
    s.phase = 'play';
    s.lastDrawnId = top.id;
    s.turnDeadline = s.turnTimeoutMs ? now + s.turnTimeoutMs : null;
    log(s, `${p.name} coge ${cardLabel(top)} del pozo.`, 'draw', now);
    events.push('draw');
    return;
  }
  if (w.claims.length && top && top.id === w.card.id) {
    // prioridad: el más cercano al jugador del turno, siguiendo el orden de juego
    let winner: PlayerState | null = null;
    for (let k = 0; k < n; k++) {
      const p = s.players[(nextIdx + k) % n];
      if (w.claims.includes(p.id)) { winner = p; break; }
    }
    if (winner) {
      s.discard.pop();
      winner.hand.push(top);
      const extra = drawFromDeck(s);
      if (extra) winner.hand.push(extra);
      log(s, `¡${winner.name} hizo ¡PUEDO! (+${cardLabel(top)} y 1 de castigo)`, 'puedo', now);
      events.push('puedo');
    }
  }
  const taken = w.claims.length > 0;
  beginTurn(s, nextIdx, now);
  // Si nadie la pidió, la carta sigue viva: el jugador del turno puede cogerla durante su turno
  s.discardLive = !taken;
}

/** Jugadores que pueden decir ¡PUEDO! (todos menos quien descarta y quien tiene el turno). */
const windowParticipants = (s: GameState, w: { discarderId: string; nextId: string }) =>
  s.players.filter((p) => p.id !== w.discarderId && p.id !== w.nextId).map((p) => p.id);

/** Avanza temporizadores (ventana ¡PUEDO! y tiempo de turno online). */
function advanceTime(s: GameState, now: number, events: GameEvent[]) {
  if (s.phase === 'window' && s.window && now >= s.window.deadline) resolveWindow(s, now, events);
  if ((s.phase === 'draw' || s.phase === 'play') && s.turnDeadline && now >= s.turnDeadline) {
    const p = s.players[s.turnIndex];
    log(s, `${p.name} agotó su tiempo: juego automático.`, 'info', now);
    if (s.phase === 'draw') {
      const c = drawFromDeck(s);
      if (!c) return endRound(s, null, false, now);
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = 'play';
    }
    const card = p.hand.find((c) => c.id === s.lastDrawnId) ?? p.hand[p.hand.length - 1];
    doDiscard(s, p, card, now, events);
  }
}

function doDiscard(s: GameState, p: PlayerState, card: Card, now: number, events: GameEvent[]) {
  p.hand = p.hand.filter((c) => c.id !== card.id);
  s.discard.push(card);
  events.push('discard');
  log(s, `${p.name} descarta ${cardLabel(card)}.`, 'discard', now);
  if (p.hand.length === 0) {
    endRound(s, p.id, false, now);
    events.push(s.phase === 'gameOver' ? 'gameOver' : 'roundEnd');
    return;
  }
  const n = s.players.length;
  const nextIdx = (idxOf(s, p.id) + 1) % n;
  const nextId = s.players[nextIdx].id;
  if (windowParticipants(s, { discarderId: p.id, nextId }).length === 0) {
    // 2 jugadores: nadie más puede decir ¡PUEDO!, pasa directamente al siguiente con la carta viva
    beginTurn(s, nextIdx, now);
    s.discardLive = true;
    return;
  }
  s.phase = 'window';
  s.turnDeadline = null;
  s.discardLive = true;
  s.window = {
    discarderId: p.id,
    nextId,
    card,
    deadline: now + PUEDO_WINDOW_MS,
    claims: [],
    passes: [],
  };
  events.push('window');
}

function checkWindowComplete(s: GameState, now: number, events: GameEvent[]) {
  const w = s.window!;
  if (w.claims.includes(w.nextId)) return resolveWindow(s, now, events);
  const others = windowParticipants(s, w);
  if (others.every((id) => w.claims.includes(id) || w.passes.includes(id))) resolveWindow(s, now, events);
}

function takeFromHand(p: PlayerState, ids: string[]): Card[] | null {
  const set = new Set(ids);
  if (set.size !== ids.length) return null;
  const cards = p.hand.filter((c) => set.has(c.id));
  return cards.length === ids.length ? cards : null;
}

function afterHandChange(s: GameState, p: PlayerState, now: number, events: GameEvent[]) {
  if (p.hand.length === 0) {
    endRound(s, p.id, true, now);
    events.push(s.phase === 'gameOver' ? 'gameOver' : 'roundEnd');
  }
}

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

  switch (action.type) {
    case 'tick':
      break;

    case 'drawDeck': {
      if (s.phase !== 'draw' || !myTurn) return fail('No es momento de robar.');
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
      log(s, `${p.name} roba del mazo.`, 'draw', now);
      break;
    }

    case 'drawDiscard': {
      // El jugador al que le toca puede coger el descarte ya, sin esperar a que acabe la ventana
      if (s.phase === 'window' && s.window && s.window.nextId === p.id) {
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
        const m = buildMeld(group.map((id) => byId.get(id)!));
        if (!m) return fail('Alguna combinación no es válida.');
        if (m.type === 'trio') trios++;
        else escs++;
        newMelds.push({ ...m, id: `m${++s.meldCounter}`, ownerId: p.id });
      }
      if (trios !== rule.trios || escs !== rule.escaleras) {
        return fail(`La jugada de esta ronda es exactamente: ${rule.label}.`);
      }
      const melds = [...s.melds, ...newMelds];
      for (const a of action.attachments ?? []) {
        const i = melds.findIndex((m) => m.id === a.meldId);
        if (i < 0) return fail('Combinación de destino no encontrada.');
        const next = attachCards(melds[i], a.cardIds.map((id) => byId.get(id)!));
        if (!next) return fail('Alguna carta no encaja donde quieres apoyarla.');
        melds[i] = next;
      }
      const remaining = p.hand.length - cards.length;
      if (s.round === TOTAL_ROUNDS && remaining > 0) {
        return fail('Ronda 7: tienes que bajar TODAS tus cartas ligadas a la vez, sin que te sobre ninguna.');
      }
      const used = new Set(cards.map((c) => c.id));
      p.hand = p.hand.filter((c) => !used.has(c.id));
      s.melds = melds;
      p.laidDown = true;
      events.push('down');
      log(s, `${p.name} baja su jugada (${rule.label}).`, 'down', now);
      afterHandChange(s, p, now, events);
      break;
    }

    case 'attach': {
      if (s.phase !== 'play' || !myTurn) return fail('Solo puedes apoyar en tu turno.');
      if (!p.laidDown) return fail('Primero tienes que bajar tu jugada.');
      const cards = takeFromHand(p, action.cardIds);
      if (!cards || !cards.length) return fail('Cartas no válidas.');
      const i = s.melds.findIndex((m) => m.id === action.meldId);
      if (i < 0) return fail('Combinación no encontrada.');
      const next = attachCards(s.melds[i], cards);
      if (!next) return fail('Esas cartas no encajan en esa combinación.');
      s.melds[i] = next;
      const used = new Set(action.cardIds);
      p.hand = p.hand.filter((c) => !used.has(c.id));
      events.push('attach');
      log(s, `${p.name} apoya ${cards.map(cardLabel).join(' ')} en la mesa.`, 'down', now);
      afterHandChange(s, p, now, events);
      break;
    }

    case 'swapJoker': {
      if (s.phase !== 'play' || !myTurn) return fail('Solo puedes cambiar Jokers en tu turno.');
      if (!p.laidDown) return fail('Primero tienes que bajar tu jugada.');
      const card = p.hand.find((c) => c.id === action.cardId);
      if (!card || isJoker(card)) return fail('Necesitas la carta natural exacta.');
      const i = s.melds.findIndex((m) => m.id === action.meldId);
      if (i < 0) return fail('Combinación no encontrada.');
      const r = swapJoker(s.melds[i], card);
      if (!r) return fail('Esa carta no sustituye a ningún Joker de esa escalera.');
      s.melds[i] = r.meld;
      p.hand = p.hand.filter((c) => c.id !== card.id);
      p.hand.push(r.joker);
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
      w.claims.push(p.id);
      if (p.id !== w.nextId) log(s, `${p.name} grita ¡PUEDO!`, 'puedo', now);
      checkWindowComplete(s, now, events);
      break;
    }

    case 'pass': {
      if (s.phase !== 'window' || !s.window) return fail('La ventana de ¡PUEDO! está cerrada.');
      const w = s.window;
      if (w.discarderId === p.id) return fail('Es tu propio descarte.');
      if (w.claims.includes(p.id) || w.passes.includes(p.id)) return fail('Ya has respondido.');
      w.passes.push(p.id);
      checkWindowComplete(s, now, events);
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
    log: s.log.slice(-30),
    results: s.results,
    serverNow: now,
    decks: s.decks,
  };
}

/** Próximo instante en que el estado cambia solo (para programar 'tick'). */
export function nextDeadline(s: GameState): number | null {
  if (s.phase === 'window' && s.window) return s.window.deadline;
  if ((s.phase === 'draw' || s.phase === 'play') && s.turnDeadline) return s.turnDeadline;
  return null;
}

export { ROUNDS, findSwappableJoker };
