// IA heurística para el modo Solo. Solo mira su propia mano + la mesa pública.
import type { Action, Card, GameState, Meld } from './types.ts';
import { cardPoints, isJoker } from './cards.ts';
import { ruleFor, TOTAL_ROUNDS } from './rules.ts';
import { attachCard, findContract, findSwappableJoker, partialContract, partitionExact, planAttachAll } from './melds.ts';
import { applyAction } from './game.ts';
import { BASE_RULES, PUEDO_QUOTA, allOrNothing, contractOptions, currentMod, rulesOf, type MeldRules, type ModId } from './modifiers.ts';

const colorOf = (c: Card) => (c.suit === 'H' || c.suit === 'D' ? 'R' : 'B');
/** ¿Pueden ir juntas en una escalera a esa distancia? (palo, color o colores alternos) */
function runFamily(a: Card, b: Card, dist: number, R: MeldRules): boolean {
  if (R.runMode === 'suit') return a.suit === b.suit;
  if (R.runMode === 'color') return colorOf(a) === colorOf(b);
  return (colorOf(a) === colorOf(b)) === (dist % 2 === 0);
}

/** Utilidad de una carta respecto a una mano (más alto = más valiosa). */
export function usefulness(card: Card, hand: Card[], melds: Meld[] = [], laidDown = false, round = 1, R: MeldRules = BASE_RULES): number {
  if (isJoker(card) || (R.wildAces && card.rank === 1)) return 100;
  // Tras bajar, solo importa poder apoyar la carta
  if (laidDown) return melds.some((m) => attachCard(m, card, R)) ? 10 : 0;
  const rule = ruleFor(round);
  const trioW = rule.trios > 0 ? 3 : 0.3;
  const escW = rule.escaleras > 0 ? 1 : 0.2;
  let u = 0;
  let sameRank = 0;
  const others = hand.filter((c) => c.id !== card.id && !isJoker(c));
  for (const o of others) {
    if (o.rank === card.rank) u += ++sameRank <= 2 ? trioW : trioW / 3;
    {
      const vals = card.rank === 1 ? [1, 14] : [card.rank as number];
      const ovals = o.rank === 1 ? [1, 14] : [o.rank as number];
      let best = 99;
      for (const a of vals) for (const b of ovals) best = Math.min(best, Math.abs(a - b));
      if (R.circular) best = Math.min(best, 13 - best);
      if (R.noAceRuns && (card.rank === 1 || o.rank === 1)) best = 99;
      if (best === 0 && o.suit === card.suit) u -= 0.5; // duplicada: no sirve para la misma escalera
      else if (best <= 2 && runFamily(card, o, best, R)) u += (best === 1 ? 2 : 1) * escW;
    }
  }
  return u;
}

interface Ctx { round: number; R: MeldRules; aon: boolean; mod: ModId | null }
const ctxOf = (s: GameState): Ctx => ({ round: s.round, R: rulesOf(s), aon: allOrNothing(s), mod: currentMod(s) });

/** Busca la jugada de la ronda (con "Tú a tu bola" prueba todas las mezclas). */
export function findAnyContract(hand: Card[], round: number, mod: ModId | null, R: MeldRules): string[][] | null {
  for (const [t, e] of contractOptions(round, mod)) {
    const p = findContract(hand, t, e, R);
    if (p) return p;
  }
  return null;
}

function completesContract(hand: Card[], card: Card, c: Ctx): boolean {
  if (c.aon) return !fullPlan(hand, c) && !!fullPlan([...hand, card], c);
  return !findAnyContract(hand, c.round, c.mod, c.R) && !!findAnyContract([...hand, card], c.round, c.mod, c.R);
}

function fullPlan(hand: Card[], c: Ctx): string[][] | null {
  // Ronda 7 / "Todo o nada": hay que ligar TODA la mano a la vez, sin que sobre ninguna carta
  for (const [t, e] of contractOptions(c.round, c.mod)) {
    const p = partitionExact(hand, t, e, c.R);
    if (p) return p;
  }
  return null;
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
function potential(hand: Card[], round: number, R: MeldRules, mod: ModId | null = null): number {
  const [rt, re] = contractOptions(round, mod)[0];
  const r = { ...ruleFor(round), trios: rt, escaleras: re };
  const p = partialContract(hand, r.trios, r.escaleras, R);
  const got = p.trios + p.escaleras;
  let score = got * 1000;
  if (got === r.trios + r.escaleras) return score + 5000;
  if (got === r.trios + r.escaleras - 1) {
    let outs = 0;
    for (const c of candidateOuts(hand)) if (findContract([...hand, c], r.trios, r.escaleras, R)) outs++;
    score += outs * 40;
  }
  for (const c of hand) score += usefulness(c, hand, [], false, round, R);
  return score;
}

export function chooseDiscard(hand: Card[], melds: Meld[], laidDown: boolean, round: number, R: MeldRules = BASE_RULES, aon = round >= TOTAL_ROUNDS, golden: string[] = []): Card {
  const naturals = hand.filter((c) => !isJoker(c) && !(R.wildAces && c.rank === 1));
  if (!naturals.length) return hand.find((c) => !isJoker(c)) ?? hand[0];
  if (!laidDown && !aon) {
    let best = naturals[0];
    let bestScore = -Infinity;
    for (const c of naturals) {
      const rest = hand.filter((x) => x.id !== c.id);
      const sc = potential(rest, round, R) + cardPoints(c) / 10 + (golden.includes(c.id) ? 1 : 0);
      if (sc > bestScore) { bestScore = sc; best = c; }
    }
    return best;
  }
  let best = naturals[0];
  let bestScore = Infinity;
  for (const c of naturals) {
    const sc = usefulness(c, hand, melds, laidDown, round, R) * 10 - cardPoints(c) / 5;
    if (sc < bestScore) { bestScore = sc; best = c; }
  }
  return best;
}

/** ¿Se quedaría el bot con la carta (no sería su descarte inmediato)? Evita bucles coger/tirar. */
function wouldKeep(card: Card, hand: Card[], s: GameState, laidDown: boolean): boolean {
  if (isJoker(card)) return true;
  const c = ctxOf(s);
  return chooseDiscard([...hand, card], s.melds, laidDown, s.round, c.R, c.aon).id !== card.id;
}

/** Devuelve la siguiente acción del bot o null si no le toca hacer nada. */
export function botAction(s: GameState, botId: string, rnd: () => number = Math.random): Action | null {
  const idx = s.players.findIndex((p) => p.id === botId);
  const me = s.players[idx];
  if (!me) return null;
  const hand = me.hand;
  const cx = ctxOf(s);
  const R = cx.R;
  const mod = currentMod(s);

  if (s.phase === 'lastBreath' && s.lastBreath) {
    if (s.lastBreath.closerId === botId || s.lastBreath.done.includes(botId)) return null;
    const plan = planAttachAll(hand, s.melds, R);
    return plan.items.length ? { type: 'attachMany', items: plan.items } : { type: 'pass' };
  }

  if (s.phase === 'gift') {
    if (!s.gifts || s.gifts[botId]) return null;
    const first = chooseDiscard(hand, s.melds, false, s.round, R, cx.aon);
    const rest = hand.filter((c) => c.id !== first.id);
    const second = chooseDiscard(rest, s.melds, false, s.round, R, cx.aon);
    return { type: 'gift', cardIds: [first.id, second.id] };
  }

  if (s.phase === 'window' && s.window) {
    const w = s.window;
    if (w.discarderId === botId || w.claims.includes(botId) || w.passes.includes(botId)) return null;
    const card = w.card;
    const isNext = w.nextId === botId;
    if (isNext) {
      // el del turno tiene prioridad: si le interesa la coge ya (sin castigo); si no, pasa
      if (isJoker(card)) return { type: 'drawDiscard' };
      if (!wouldKeep(card, hand, s, me.laidDown)) return { type: 'pass' };
      const u0 = usefulness(card, hand, s.melds, me.laidDown, s.round, R);
      return u0 >= 3 || (!me.laidDown && completesContract(hand, card, cx)) ? { type: 'drawDiscard' } : { type: 'pass' };
    }
    if (mod === 'cupo' && (s.puedoUsed?.[botId] ?? 0) >= PUEDO_QUOTA) return { type: 'pass' };
    const bid = (strong: boolean) => (mod === 'subasta' ? (strong ? 2 + Math.floor(rnd() * 2) : 1) : undefined);
    if (isJoker(card)) return { type: 'puedo', bid: bid(true) };
    if (!wouldKeep(card, hand, s, me.laidDown)) return { type: 'pass' };
    const u = usefulness(card, hand, s.melds, me.laidDown, s.round, R);
    const completes = !me.laidDown && completesContract(hand, card, cx);
    // ¡PUEDO! cuesta una carta de castigo: solo si merece mucho la pena
    const eager = mod === 'barraLibre' ? 0.75 : mod === 'puedoDoble' ? 0.12 : 0.35;
    if (completes && rnd() < (mod === 'puedoDoble' ? 0.6 : 0.85)) return { type: 'puedo', bid: bid(true) };
    if (mod === 'pedirCaro' && !completes) return { type: 'pass' };
    if (!me.laidDown && u >= (mod === 'barraLibre' ? 3 : 6) && hand.length < 12 && rnd() < eager) return { type: 'puedo', bid: bid(false) };
    return { type: 'pass' };
  }

  if (idx !== s.turnIndex) return null;

  if (s.phase === 'draw') {
    const top = s.discard[s.discard.length - 1];
    if (s.discardLive && top) {
      const u = usefulness(top, hand, s.melds, me.laidDown, s.round, R);
      if (wouldKeep(top, hand, s, me.laidDown) && (isJoker(top) || u >= 3 || (!me.laidDown && completesContract(hand, top, cx)))) {
        return { type: 'drawDiscard' };
      }
    }
    return { type: 'drawDeck' };
  }

  if (s.phase !== 'play') return null;
  const rule = ruleFor(s.round);

  if (!me.laidDown) {
    const plan = cx.aon ? fullPlan(hand, cx) : findAnyContract(hand, s.round, mod, R);
    if (plan) {
      if (mod === 'bajadasExtra') {
        // bajar también los tríos y escaleras que sobren
        const used = new Set(plan.flat());
        let rest = hand.filter((c) => !used.has(c.id));
        for (let k = 0; k < 4; k++) {
          const extra = findContract(rest, 1, 0, R) ?? findContract(rest, 0, 1, R);
          if (!extra || extra[0].length >= rest.length) break;
          plan.push(extra[0]);
          const u2 = new Set(extra[0]);
          rest = rest.filter((c) => !u2.has(c.id));
        }
      }
      return { type: 'layDown', melds: plan };
    }
    if (mod === 'teLaMeto') {
      // meter en la mesa cartas que no le sirven para su jugada
      for (const c of hand) {
        if (isJoker(c) || usefulness(c, hand, [], false, s.round, R) >= 2) continue;
        for (const m of s.melds) if (attachCard(m, c, R)) return { type: 'attach', meldId: m.id, cardIds: [c.id] };
      }
    }
  } else if (mod === 'mesaBlindada') {
    // solo se mete si se pueden colocar todas (menos 1 para descartar)
    const plan = planAttachAll(hand, s.melds, R);
    if (plan.items.length && plan.left.length <= 1) return { type: 'attachMany', items: plan.items };
  } else {
    // 1) robar Jokers de la mesa
    for (const m of s.melds) {
      if (m.type !== 'escalera') continue;
      for (const c of hand) if (findSwappableJoker(m, c, R) >= 0) return { type: 'swapJoker', meldId: m.id, cardId: c.id };
    }
    // 2) apoyar cartas (naturales primero)
    const ordered = hand.slice().sort((a, b) => Number(isJoker(a)) - Number(isJoker(b)));
    for (const c of ordered) {
      // no apoyar la última carta si cerrar sin descartar no es posible: sí es posible (bonus), adelante
      for (const m of s.melds) if (attachCard(m, c, R)) return { type: 'attach', meldId: m.id, cardIds: [c.id] };
    }
  }

  const d = chooseDiscard(hand, s.melds, me.laidDown, s.round, R, cx.aon, s.golden ?? []);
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
      // Un ausente no grita ¡PUEDO! ni pasa por su cuenta: la ventana espera sus 7 s completos
      if (s.phase === 'window' && s.window && s.window.nextId !== id) continue;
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
