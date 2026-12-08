// Validación de combinaciones, apoyos, robo de Joker y buscador de jugadas.
import type { Card, Meld, MeldSlot, Rank, Suit } from './types.ts';
import { isJoker } from './cards.ts';

export type MeldDraft = Omit<Meld, 'id' | 'ownerId'>;

const MAX_RUN = 13;

// ── TRÍOS ───────────────────────────────────────────────────
// 3+ cartas del mismo valor. Máximo 1 Joker por cada 2 naturales.
export function buildTrio(cards: Card[]): MeldDraft | null {
  if (cards.length < 3) return null;
  const naturals = cards.filter((c) => !isJoker(c));
  const jokers = cards.filter(isJoker);
  if (naturals.length < 2) return null;
  const rank = naturals[0].rank;
  if (naturals.some((c) => c.rank !== rank)) return null;
  if (jokers.length > Math.floor(naturals.length / 2)) return null;
  return {
    type: 'trio',
    rank,
    slots: [...naturals, ...jokers].map((card) => ({ card, value: rank })),
  };
}

// ── ESCALERAS ───────────────────────────────────────────────
// 4+ consecutivas del mismo palo. As bajo (A-2-3-4) o alto (J-Q-K-A), sin vuelta.
// Prohibidos 2 Jokers consecutivos.
export function buildEscalera(cards: Card[]): MeldDraft | null {
  if (cards.length < 4 || cards.length > MAX_RUN) return null;
  const naturals = cards.filter((c) => !isJoker(c));
  const jokers = cards.filter(isJoker);
  if (naturals.length < 2) return null;
  const suit = naturals[0].suit;
  if (naturals.some((c) => c.suit !== suit)) return null;
  const hasAce = naturals.some((c) => c.rank === 1);
  const options = hasAce ? [false, true] : [false];
  for (const aceHigh of options) {
    const r = tryRun(naturals, jokers, suit, aceHigh);
    if (r) return r;
  }
  return null;
}

function tryRun(naturals: Card[], jokers: Card[], suit: Suit, aceHigh: boolean): MeldDraft | null {
  const withVal = naturals
    .map((c) => ({ card: c, value: c.rank === 1 && aceHigh ? 14 : (c.rank as number) }))
    .sort((a, b) => a.value - b.value);
  for (let i = 1; i < withVal.length; i++) if (withVal[i].value === withVal[i - 1].value) return null;
  const slots: MeldSlot[] = [];
  const jk = jokers.slice();
  for (let i = 0; i < withVal.length; i++) {
    if (i > 0) {
      const gap = withVal[i].value - withVal[i - 1].value - 1;
      if (gap > 1) return null; // necesitaría 2 jokers seguidos
      if (gap === 1) {
        const j = jk.shift();
        if (!j) return null;
        slots.push({ card: j, value: withVal[i].value - 1 });
      }
    }
    slots.push(withVal[i]);
  }
  // Jokers sobrantes: uno por el extremo alto y otro por el bajo como máximo
  if (jk.length > 2) return null;
  while (jk.length) {
    const hi = slots[slots.length - 1].value;
    const lo = slots[0].value;
    const j = jk.shift()!;
    if (hi + 1 <= 14 && !isJoker(slots[slots.length - 1].card)) slots.push({ card: j, value: hi + 1 });
    else if (lo - 1 >= 1 && !isJoker(slots[0].card)) slots.unshift({ card: j, value: lo - 1 });
    else return null;
  }
  if (slots.length < 4 || slots.length > MAX_RUN) return null;
  return { type: 'escalera', suit, slots };
}

export function buildMeld(cards: Card[]): MeldDraft | null {
  return buildTrio(cards) ?? buildEscalera(cards);
}

export function validateMeldSlots(m: MeldDraft): boolean {
  if (m.type === 'trio') return !!buildTrio(m.slots.map((s) => s.card));
  // escalera: valores consecutivos, palo, sin jokers seguidos
  if (m.slots.length < 4 || m.slots.length > MAX_RUN) return false;
  for (let i = 0; i < m.slots.length; i++) {
    const s = m.slots[i];
    if (s.value < 1 || s.value > 14) return false;
    if (i > 0 && s.value !== m.slots[i - 1].value + 1) return false;
    if (i > 0 && isJoker(s.card) && isJoker(m.slots[i - 1].card)) return false;
    if (!isJoker(s.card)) {
      if (s.card.suit !== m.suit) return false;
      const v = s.card.rank === 1 ? [1, 14] : [s.card.rank];
      if (!v.includes(s.value)) return false;
    }
  }
  return true;
}

// ── APOYAR CARTAS ───────────────────────────────────────────
export function attachCard<M extends MeldDraft>(meld: M, card: Card): M | null {
  if (meld.type === 'trio') {
    const naturals = meld.slots.filter((s) => !isJoker(s.card)).length;
    const jokers = meld.slots.length - naturals;
    if (isJoker(card)) {
      if (jokers + 1 > Math.floor(naturals / 2)) return null;
      return { ...meld, slots: [...meld.slots, { card, value: meld.rank! }] };
    }
    if (card.rank !== meld.rank) return null;
    return { ...meld, slots: [...meld.slots, { card, value: meld.rank! }] };
  }
  // escalera
  if (meld.slots.length >= MAX_RUN) return null;
  const first = meld.slots[0];
  const last = meld.slots[meld.slots.length - 1];
  if (isJoker(card)) {
    if (last.value + 1 <= 14 && !isJoker(last.card)) return { ...meld, slots: [...meld.slots, { card, value: last.value + 1 }] };
    if (first.value - 1 >= 1 && !isJoker(first.card)) return { ...meld, slots: [{ card, value: first.value - 1 }, ...meld.slots] };
    return null;
  }
  if (card.suit !== meld.suit) return null;
  const vals = card.rank === 1 ? [1, 14] : [card.rank as number];
  for (const v of vals) {
    if (v === last.value + 1) return { ...meld, slots: [...meld.slots, { card, value: v }] };
    if (v === first.value - 1) return { ...meld, slots: [{ card, value: v }, ...meld.slots] };
  }
  return null;
}

/** Apoya varias cartas (en cualquier orden que funcione). */
export function attachCards<M extends MeldDraft>(meld: M, cards: Card[]): M | null {
  let cur = meld;
  let pending = cards.slice();
  while (pending.length) {
    let progressed = false;
    // primero naturales, luego jokers (para no bloquear extremos)
    pending.sort((a, b) => Number(isJoker(a)) - Number(isJoker(b)));
    for (let i = 0; i < pending.length; i++) {
      const next = attachCard(cur, pending[i]);
      if (next) {
        cur = next;
        pending.splice(i, 1);
        progressed = true;
        break;
      }
    }
    if (!progressed) return null;
  }
  return cur;
}

// ── ROBO DE JOKER ───────────────────────────────────────────
export function findSwappableJoker(meld: MeldDraft, card: Card): number {
  if (meld.type !== 'escalera' || isJoker(card) || card.suit !== meld.suit) return -1;
  return meld.slots.findIndex(
    (s) => isJoker(s.card) && (s.value === card.rank || (card.rank === 1 && s.value === 14)),
  );
}

export function swapJoker<M extends MeldDraft>(meld: M, card: Card): { meld: M; joker: Card } | null {
  const idx = findSwappableJoker(meld, card);
  if (idx < 0) return null;
  const slots = meld.slots.slice();
  const joker = slots[idx].card;
  slots[idx] = { card, value: slots[idx].value };
  return { meld: { ...meld, slots }, joker };
}

// ── BUSCADOR DE JUGADAS ───────────────────────────────────
// Trabaja sobre multiconjuntos (las cartas iguales de distintas barajas son intercambiables).

interface Pool {
  jokers: Card[];
  byKey: Map<string, Card[]>; // `${suit}${rank}`
}

function makePool(cards: Card[]): Pool {
  const p: Pool = { jokers: [], byKey: new Map() };
  for (const c of cards) {
    if (isJoker(c)) p.jokers.push(c);
    else {
      const k = `${c.suit}${c.rank}`;
      if (!p.byKey.has(k)) p.byKey.set(k, []);
      p.byKey.get(k)!.push(c);
    }
  }
  return p;
}

const rankCount = (p: Pool, rank: number) => {
  let n = 0;
  for (const s of ['S', 'H', 'D', 'C']) n += p.byKey.get(`${s}${rank}`)?.length ?? 0;
  return n;
};

function takeRank(p: Pool, rank: number, n: number): Card[] | null {
  const out: Card[] = [];
  for (const s of ['S', 'H', 'D', 'C']) {
    const arr = p.byKey.get(`${s}${rank}`);
    while (arr && arr.length && out.length < n) out.push(arr.pop()!);
  }
  if (out.length < n) {
    giveBack(p, out);
    return null;
  }
  return out;
}

function giveBack(p: Pool, cards: Card[]) {
  for (const c of cards) {
    if (isJoker(c)) p.jokers.push(c);
    else p.byKey.get(`${c.suit}${c.rank}`)!.push(c);
  }
}

interface Spec {
  kind: 'trio' | 'esc';
  rank?: number;
  nat?: number;
  jok: number;
  suit?: Suit;
  values?: (number | null)[]; // null = joker
}

function trioSpecs(p: Pool): Spec[] {
  const out: Spec[] = [];
  for (let r = 1; r <= 13; r++) {
    const n = rankCount(p, r);
    if (n >= 3) out.push({ kind: 'trio', rank: r, nat: 3, jok: 0 });
    if (n >= 2) out.push({ kind: 'trio', rank: r, nat: 2, jok: 1 });
  }
  return out.sort((a, b) => a.jok - b.jok);
}

function escSpecs(p: Pool, minLen = 4, maxLen = 4): Spec[] {
  const out: Spec[] = [];
  const jokers = p.jokers.length;
  for (const suit of ['S', 'H', 'D', 'C'] as Suit[]) {
    const has = (v: number) => (p.byKey.get(`${suit}${v === 14 ? 1 : v}`)?.length ?? 0) > 0;
    for (let len = minLen; len <= maxLen; len++) {
      for (let lo = 1; lo + len - 1 <= 14; lo++) {
        const values: (number | null)[] = [];
        let jk = 0;
        let ok = true;
        let nat = 0;
        for (let v = lo; v < lo + len; v++) {
          if (has(v)) {
            values.push(v);
            nat++;
          } else {
            if (values.length && values[values.length - 1] === null) { ok = false; break; }
            values.push(null);
            jk++;
          }
        }
        if (!ok || jk > jokers || nat < 2) continue;
        // un mismo As no puede ser 1 y 14 a la vez
        if (values.includes(1) && values.includes(14)) continue;
        out.push({ kind: 'esc', suit, jok: jk, values });
      }
    }
  }
  return out.sort((a, b) => a.jok - b.jok);
}

function takeSpec(p: Pool, s: Spec): Card[] | null {
  if (p.jokers.length < s.jok) return null;
  let cards: Card[] = [];
  if (s.kind === 'trio') {
    const nat = takeRank(p, s.rank!, s.nat!);
    if (!nat) return null;
    cards = nat;
  } else {
    for (const v of s.values!) {
      if (v === null) continue;
      const arr = p.byKey.get(`${s.suit}${v === 14 ? 1 : v}`);
      if (!arr || !arr.length) {
        giveBack(p, cards);
        return null;
      }
      cards.push(arr.pop()!);
    }
  }
  for (let i = 0; i < s.jok; i++) cards.push(p.jokers.pop()!);
  return cards;
}

/** Busca la jugada de la ronda (no necesariamente usando todas las cartas). Devuelve grupos de ids. */
export function findContract(cards: Card[], trios: number, escaleras: number): string[][] | null {
  const pool = makePool(cards);
  const tSpecs = trioSpecs(pool);
  const eSpecs = escSpecs(pool);
  const out: Card[][] = [];
  let budget = 20000;
  const rec = (t: number, e: number, ti: number, ei: number): boolean => {
    if (--budget < 0) return false;
    if (t === 0 && e === 0) return true;
    if (t > 0) {
      for (let i = ti; i < tSpecs.length; i++) {
        const taken = takeSpec(pool, tSpecs[i]);
        if (!taken) continue;
        out.push(taken);
        if (rec(t - 1, e, i, ei)) return true;
        out.pop();
        giveBack(pool, taken);
      }
      return false;
    }
    for (let i = ei; i < eSpecs.length; i++) {
      const taken = takeSpec(pool, eSpecs[i]);
      if (!taken) continue;
      out.push(taken);
      if (rec(t, e - 1, ti, i)) return true;
      out.pop();
      giveBack(pool, taken);
    }
    return false;
  };
  return rec(trios, escaleras, 0, 0) ? out.map((g) => g.map((c) => c.id)) : null;
}

/** ¿Cuántas piezas de la jugada se pueden formar a la vez? (para los checks del HUD) */
export function partialContract(cards: Card[], trios: number, escaleras: number): { trios: number; escaleras: number } {
  const combos: [number, number][] = [];
  for (let a = trios; a >= 0; a--) for (let b = escaleras; b >= 0; b--) combos.push([a, b]);
  combos.sort((x, y) => y[0] + y[1] - (x[0] + x[1]));
  for (const [a, b] of combos) if (a + b === 0 || findContract(cards, a, b)) return { trios: a, escaleras: b };
  return { trios: 0, escaleras: 0 };
}

/** Partición EXACTA: usa todas las cartas en exactamente `trios` tríos y `escaleras` escaleras. */
export function partitionExact(cards: Card[], trios: number, escaleras: number): string[][] | null {
  const pool = makePool(cards);
  const out: Card[][] = [];
  let budget = 60000;
  const total = () => {
    let n = pool.jokers.length;
    for (const a of pool.byKey.values()) n += a.length;
    return n;
  };
  const firstNatural = (): Card | null => {
    const keys = [...pool.byKey.keys()].filter((k) => pool.byKey.get(k)!.length).sort();
    return keys.length ? pool.byKey.get(keys[0])![0] : null;
  };
  const rec = (t: number, e: number): boolean => {
    if (--budget < 0) return false;
    const left = total();
    if (t === 0 && e === 0) return left === 0;
    if (left < t * 3 + e * 4) return false;
    const c = firstNatural();
    if (!c) return false;
    // c debe estar en un trío...
    if (t > 0) {
      const n = rankCount(pool, c.rank);
      for (let nat = Math.min(n, 12); nat >= 2; nat--) {
        for (let jok = Math.min(Math.floor(nat / 2), pool.jokers.length); jok >= 0; jok--) {
          if (nat + jok < 3) continue;
          const taken = takeSpec(pool, { kind: 'trio', rank: c.rank, nat, jok });
          if (!taken) continue;
          out.push(taken);
          if (rec(t - 1, e)) return true;
          out.pop();
          giveBack(pool, taken);
        }
      }
    }
    // ...o en una escalera
    if (e > 0) {
      const vals = c.rank === 1 ? [1, 14] : [c.rank as number];
      for (const v of vals) {
        for (let lo = Math.max(1, v - 12); lo <= v; lo++) {
          for (let hi = Math.max(v, lo + 3); hi <= Math.min(14, lo + 12); hi++) {
            if (lo === 1 && hi === 14) continue;
            // cada posición: natural si existe, si no joker. Probamos también joker en lugar de natural
            const variants = escVariants(pool, c.suit, lo, hi, v);
            for (const values of variants) {
              const jok = values.filter((x) => x === null).length;
              const taken = takeSpec(pool, { kind: 'esc', suit: c.suit, jok, values });
              if (!taken) continue;
              out.push(taken);
              if (rec(t, e - 1)) return true;
              out.pop();
              giveBack(pool, taken);
            }
          }
        }
      }
    }
    return false;
  };
  return rec(trios, escaleras) ? out.map((g) => g.map((x) => x.id)) : null;
}

function escVariants(p: Pool, suit: Suit, lo: number, hi: number, mustValue: number): (number | null)[][] {
  const jokers = p.jokers.length;
  const res: (number | null)[][] = [];
  const cur: (number | null)[] = [];
  const has = (v: number) => (p.byKey.get(`${suit}${v === 14 ? 1 : v}`)?.length ?? 0) > 0;
  const go = (v: number, jk: number) => {
    if (res.length > 24) return;
    if (v > hi) {
      if (cur.filter((x) => x !== null).length >= 2) res.push(cur.slice());
      return;
    }
    const prevJ = cur.length > 0 && cur[cur.length - 1] === null;
    if (has(v)) {
      cur.push(v);
      go(v + 1, jk);
      cur.pop();
    }
    if (v !== mustValue && !prevJ && jk < jokers) {
      cur.push(null);
      go(v + 1, jk + 1);
      cur.pop();
    }
  };
  go(lo, 0);
  return res;
}

export const rankOf = (r: Rank) => r;
