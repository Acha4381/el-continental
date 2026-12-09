// IA heurística para el modo Solo. Solo mira su propia mano + la mesa pública.
import type { Action, Card, GameState, Meld } from './types.ts';
import { cardPoints, isJoker } from './cards.ts';
import { ruleFor, TOTAL_ROUNDS } from './rules.ts';
import { attachCard, findContract, findSwappableJoker, partialContract, partitionExact } from './melds.ts';
import { applyAction } from './game.ts';

/** Utilidad de una carta respecto a una mano (más alto = más valiosa). */
export function usefulness(card: Card, hand: Card[], melds: Meld[] = [], laidDown = false, round = 1): number {
  if (isJoker(card)) return 100;
  // Tras bajar, solo importa poder apoyar la carta
  if (laidDown) return melds.some((m) => attachCard(m, card)) ? 10 : 0;
  const rule = ruleFor(round);
  const trioW = rule.trios > 0 ? 3 : 0.3;
  const escW = rule.escaleras > 0 ? 1 : 0.2;
  let u = 0;
  let sameRank = 0;
  const others = hand.filter((c) => c.id !== card.id && !isJoker(c));
  for (const o of others) {
    if (o.rank === card.rank) u += ++sameRank <= 2 ? trioW : trioW / 3;
    if (o.suit === card.suit) {
      const vals = card.rank === 1 ? [1, 14] : [card.rank as number];
      const ovals = o.rank === 1 ? [1, 14] : [o.rank as number];
      let best = 99;
      for (const a of vals) for (const b of ovals) best = Math.min(best, Math.abs(a - b));
      if (best === 1) u += 2 * escW;
      else if (best === 2) u += 1 * escW;
      else if (best === 0) u -= 0.5; // duplicada: no sirve para la misma escalera
    }
  }
  return u;
}

function completesContract(hand: Card[], card: Card, round: number): boolean {
  const r = ruleFor(round);
  if (round === TOTAL_ROUNDS) return !round7Plan(hand) && !!round7Plan([...hand, card]);
  return !findContract(hand, r.trios, r.escaleras) && !!findContract([...hand, card], r.trios, r.escaleras);
}

function round7Plan(hand: Card[]): string[][] | null {
  // Ronda 7: hay que ligar TODA la mano a la vez, sin que sobre ninguna carta
  const r = ruleFor(TOTAL_ROUNDS);
  return partitionExact(hand, r.trios, r.escaleras);
}

/** Cartas que, de llegar, ayudarían (mismo valor o vecinas del mismo palo). */
function candidateOuts(hand: Card[]): Card[] {
  const seen = new Set<string>();
  const out: Card[] = [];
  const add = (suit: Card['suit'], rank: number) => {
    if (rank < 1 || rank > 13) return;
    const k = `${suit}${rank}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ id: `out_${k}`, suit, rank: rank as Card['rank'] });
  };
  for (const c of hand) {
    if (isJoker(c)) continue;
    for (const s of ['S', 'H', 'D', 'C'] as const) add(s, c.rank);
    for (const d of [-2, -1, 1, 2]) add(c.suit, ((c.rank - 1 + d + 13) % 13) + 1);
  }
  return out;
}

/** Potencial de una mano respecto a la jugada de la ronda. */
function potential(hand: Card[], round: number): number {
  const r = ruleFor(round);
  const p = partialContract(hand, r.trios, r.escaleras);
  const got = p.trios + p.escaleras;
  let score = got * 1000;
  if (got === r.trios + r.escaleras) return score + 5000;
  if (got === r.trios + r.escaleras - 1) {
    let outs = 0;
    for (const c of candidateOuts(hand)) if (findContract([...hand, c], r.trios, r.escaleras)) outs++;
    score += outs * 40;
  }
  for (const c of hand) score += usefulness(c, hand, [], false, round);
  return score;
}

export function chooseDiscard(hand: Card[], melds: Meld[], laidDown: boolean, round: number): Card {
  const naturals = hand.filter((c) => !isJoker(c));
  if (!naturals.length) return hand[0];
  if (!laidDown && round < TOTAL_ROUNDS) {
    let best = naturals[0];
    let bestScore = -Infinity;
    for (const c of naturals) {
      const rest = hand.filter((x) => x.id !== c.id);
      const sc = potential(rest, round) + cardPoints(c) / 10;
      if (sc > bestScore) { bestScore = sc; best = c; }
    }
    return best;
  }
  let best = naturals[0];
  let bestScore = Infinity;
  for (const c of naturals) {
    const sc = usefulness(c, hand, melds, laidDown, round) * 10 - cardPoints(c) / 5;
    if (sc < bestScore) { bestScore = sc; best = c; }
  }
  return best;
}

/** ¿Se quedaría el bot con la carta (no sería su descarte inmediato)? Evita bucles coger/tirar. */
function wouldKeep(card: Card, hand: Card[], s: GameState, laidDown: boolean): boolean {
  if (isJoker(card)) return true;
  return chooseDiscard([...hand, card], s.melds, laidDown, s.round).id !== card.id;
}

/** Devuelve la siguiente acción del bot o null si no le toca hacer nada. */
export function botAction(s: GameState, botId: string, rnd: () => number = Math.random): Action | null {
  const idx = s.players.findIndex((p) => p.id === botId);
  const me = s.players[idx];
  if (!me) return null;
  const hand = me.hand;

  if (s.phase === 'window' && s.window) {
    const w = s.window;
    if (w.discarderId === botId || w.claims.includes(botId) || w.passes.includes(botId)) return null;
    const card = w.card;
    const isNext = w.nextId === botId;
    if (isNext) {
      // el del turno no participa en la ventana: si le interesa la coge ya (robo normal); si no, espera a su turno
      if (isJoker(card)) return { type: 'drawDiscard' };
      if (!wouldKeep(card, hand, s, me.laidDown)) return null;
      const u0 = usefulness(card, hand, s.melds, me.laidDown, s.round);
      return u0 >= 3 || (!me.laidDown && completesContract(hand, card, s.round)) ? { type: 'drawDiscard' } : null;
    }
    if (isJoker(card)) return { type: 'puedo' };
    if (!wouldKeep(card, hand, s, me.laidDown)) return { type: 'pass' };
    const u = usefulness(card, hand, s.melds, me.laidDown, s.round);
    const completes = !me.laidDown && completesContract(hand, card, s.round);
    // ¡PUEDO! cuesta una carta de castigo: solo si merece mucho la pena
    if (completes && rnd() < 0.85) return { type: 'puedo' };
    if (!me.laidDown && u >= 6 && hand.length < 12 && rnd() < 0.35) return { type: 'puedo' };
    return { type: 'pass' };
  }

  if (idx !== s.turnIndex) return null;

  if (s.phase === 'draw') {
    const top = s.discard[s.discard.length - 1];
    if (s.discardLive && top) {
      const u = usefulness(top, hand, s.melds, me.laidDown, s.round);
      if (wouldKeep(top, hand, s, me.laidDown) && (isJoker(top) || u >= 3 || (!me.laidDown && completesContract(hand, top, s.round)))) {
        return { type: 'drawDiscard' };
      }
    }
    return { type: 'drawDeck' };
  }

  if (s.phase !== 'play') return null;
  const rule = ruleFor(s.round);

  if (!me.laidDown) {
    const plan = s.round === TOTAL_ROUNDS ? round7Plan(hand) : findContract(hand, rule.trios, rule.escaleras);
    if (plan) return { type: 'layDown', melds: plan };
  } else {
    // 1) robar Jokers de la mesa
    for (const m of s.melds) {
      if (m.type !== 'escalera') continue;
      for (const c of hand) if (findSwappableJoker(m, c) >= 0) return { type: 'swapJoker', meldId: m.id, cardId: c.id };
    }
    // 2) apoyar cartas (naturales primero)
    const ordered = hand.slice().sort((a, b) => Number(isJoker(a)) - Number(isJoker(b)));
    for (const c of ordered) {
      // no apoyar la última carta si cerrar sin descartar no es posible: sí es posible (bonus), adelante
      for (const m of s.melds) if (attachCard(m, c)) return { type: 'attach', meldId: m.id, cardIds: [c.id] };
    }
  }

  const d = chooseDiscard(hand, s.melds, me.laidDown, s.round);
  return { type: 'discard', cardId: d.id };
}

/**
 * Online: una IA juega por los jugadores ausentes mientras no vuelvan.
 * Marca `connected` en el estado y ejecuta las acciones que les tocan (turno o ventana ¡PUEDO!).
 */
export function runAbsentBots(
  input: GameState,
  absent: Set<string>,
  now: number,
  maxSteps = 60,
): { state: GameState; changed: boolean } {
  let s = input;
  let changed = false;
  if (s.players.some((p) => p.connected === absent.has(p.id))) {
    s = structuredClone(s);
    for (const p of s.players) p.connected = !absent.has(p.id);
    changed = true;
  }
  if (!absent.size) return { state: s, changed };
  for (let step = 0; step < maxSteps; step++) {
    let acted = false;
    for (const id of absent) {
      const a = botAction(s, id);
      if (!a) continue;
      const r = applyAction(s, id, a, now);
      if (r.result.ok && !r.result.noop) {
        s = r.state;
        changed = true;
        acted = true;
        break;
      }
    }
    if (!acted) break;
  }
  return { state: s, changed };
}
