// Validación de combinaciones, apoyos, robo de Joker y buscador de jugadas.
// Todas las funciones aceptan unas reglas (MeldRules) para los modificadores del modo Frenético.
import type { Card, Meld, MeldSlot, Suit } from './types.ts';
import { isJoker } from './cards.ts';
import { BASE_RULES, type MeldRules } from './modifiers.ts';

export type MeldDraft = Omit<Meld, 'id' | 'ownerId'>;
export type { MeldRules };

const MAX_RUN = 13;
const SUITS4: Suit[] = ['S', 'H', 'D', 'C'];
type Color = 'R' | 'B';
const colorOf = (s: Suit): Color => (s === 'H' || s === 'D' ? 'R' : 'B');
const SUITS_OF: Record<Color, Suit[]> = { R: ['H', 'D'], B: ['S', 'C'] };
/** Rango de una posición de escalera (14 = As alto; en escaleras circulares 15 = 2, etc.) */
export const rankAt = (v: number) => ((v - 1) % 13) + 1;
const altColor = (v: number, alt: number): Color => (v % 2 === alt ? 'R' : 'B');

/** ¿Puede esta carta hacer de comodín? */
export const isWild = (c: Card, R: MeldRules = BASE_RULES) => isJoker(c) || (R.wildAces && c.rank === 1);

interface Anchor { suit?: Suit; color?: Color; alt?: 0 | 1 }

/** Palos admitidos en la posición v de una escalera con ese ancla. */
function suitsAt(v: number, a: Anchor, R: MeldRules): Suit[] {
  if (R.noAceRuns && rankAt(v) === 1) return [];
  if (R.runMode === 'suit') return a.suit ? [a.suit] : [];
  if (R.runMode === 'color') return a.color ? SUITS_OF[a.color] : [];
  return SUITS_OF[altColor(v, a.alt ?? 0)];
}

const naturalAt = (c: Card, v: number, a: Anchor, R: MeldRules) =>
  !isJoker(c) && c.rank === rankAt(v) && suitsAt(v, a, R).includes(c.suit);

// ── TRÍOS ───────────────────────────────────────────────────
// 3+ cartas del mismo valor (4+ con "Tríos dobles"). Basta con 1 natural: un 6 + 2 comodines son tres seises.
export function buildTrio(cards: Card[], R: MeldRules = BASE_RULES): MeldDraft | null {
  if (cards.length < R.trioMin) return null;
  let naturals = cards.filter((c) => !isJoker(c));
  let wilds = cards.filter(isJoker);
  if (R.wildAces) {
    const nonAce = naturals.filter((c) => c.rank !== 1);
    if (nonAce.length) {
      wilds = [...wilds, ...naturals.filter((c) => c.rank === 1)];
      naturals = nonAce;
    }
  }
  if (!naturals.length) return null;
  const rank = naturals[0].rank;
  if (naturals.some((c) => c.rank !== rank)) return null;
  if (wilds.length && !R.trioWild) return null;
  return { type: 'trio', rank, slots: [...naturals, ...wilds].map((card) => ({ card, value: rank })) };
}

// ── ESCALERAS ───────────────────────────────────────────────
// 4+ consecutivas del mismo palo. As bajo (A-2-3-4) o alto (J-Q-K-A), sin vuelta (salvo "Escalera infinita").
// Prohibidos 2 comodines seguidos (salvo "Comodines encadenados").
function anchorOf(m: MeldDraft): Anchor {
  return { suit: m.suit, color: m.color, alt: m.alt };
}

export function validateRun(slots: MeldSlot[], a: Anchor, R: MeldRules = BASE_RULES): boolean {
  if (slots.length < R.minRun || slots.length > MAX_RUN) return false;
  let nat = 0;
  let prevWild = false;
  for (let i = 0; i < slots.length; i++) {
    const { card, value: v } = slots[i];
    if (i > 0 && v !== slots[i - 1].value + 1) return false;
    if (v < 1 || v > (R.circular ? 26 : 14)) return false;
    if (naturalAt(card, v, a, R)) {
      nat++;
      prevWild = false;
    } else {
      if (!isWild(card, R) || !R.runWild) return false;
      if (prevWild && !R.chain) return false;
      prevWild = true;
    }
  }
  return nat >= 2;
}

function anchorsFor(cards: Card[], R: MeldRules): Anchor[] {
  if (R.runMode === 'color') return [{ color: 'R' }, { color: 'B' }];
  if (R.runMode === 'alt') return [{ alt: 0 }, { alt: 1 }];
  const suits = [...new Set(cards.filter((c) => !isJoker(c) && !(R.wildAces && c.rank === 1)).map((c) => c.suit))];
  if (!suits.length) suits.push(...new Set(cards.filter((c) => !isJoker(c)).map((c) => c.suit)));
  return suits.map((suit) => ({ suit }));
}

export function buildEscalera(cards: Card[], R: MeldRules = BASE_RULES): MeldDraft | null {
  const L = cards.length;
  if (L < R.minRun || L > MAX_RUN) return null;
  const maxLo = R.circular ? 13 : 14 - L + 1;
  // naturales primero; las cartas que pueden ser comodín (Ases locos) al final
  const ordered = cards.slice().sort((x, y) => Number(isWild(x, R)) - Number(isWild(y, R)));
  for (const a of anchorsFor(cards, R)) {
    for (let lo = maxLo; lo >= 1; lo--) {
      const slots: (MeldSlot | null)[] = Array(L).fill(null);
      const wilds: Card[] = [];
      let ok = true;
      for (const c of ordered) {
        if (isJoker(c)) { wilds.push(c); continue; }
        let placed = false;
        for (let k = 0; k < L; k++) {
          if (!slots[k] && naturalAt(c, lo + k, a, R)) { slots[k] = { card: c, value: lo + k }; placed = true; break; }
        }
        if (!placed) {
          if (isWild(c, R)) wilds.push(c);
          else { ok = false; break; }
        }
      }
      if (!ok) continue;
      for (let k = 0; k < L; k++) if (!slots[k]) slots[k] = { card: wilds.shift()!, value: lo + k };
      const full = slots as MeldSlot[];
      if (validateRun(full, a, R)) {
        const firstNat = full.find((s) => !isJoker(s.card))!.card;
        return { type: 'escalera', suit: a.suit ?? firstNat.suit, color: a.color, alt: a.alt, slots: full };
      }
    }
  }
  return null;
}

export function buildMeld(cards: Card[], R: MeldRules = BASE_RULES): MeldDraft | null {
  return buildTrio(cards, R) ?? buildEscalera(cards, R);
}

export function validateMeldSlots(m: MeldDraft, R: MeldRules = BASE_RULES): boolean {
  if (m.type === 'trio') return !!buildTrio(m.slots.map((s) => s.card), R);
  return validateRun(m.slots, anchorOf(m), R);
}

// ── APOYAR CARTAS ───────────────────────────────────────────
export function attachCard<M extends MeldDraft>(meld: M, card: Card, R: MeldRules = BASE_RULES): M | null {
  if (meld.type === 'trio') {
    if (!isJoker(card) && card.rank === meld.rank) return { ...meld, slots: [...meld.slots, { card, value: meld.rank! }] };
    if (isWild(card, R) && R.trioWild) return { ...meld, slots: [...meld.slots, { card, value: meld.rank! }] };
    return null;
  }
  if (meld.slots.length >= MAX_RUN) return null;
  const a = anchorOf(meld);
  const tries: MeldSlot[][] = [];
  const last = meld.slots[meld.slots.length - 1].value;
  tries.push([...meld.slots, { card, value: last + 1 }]);
  let base = meld.slots;
  if (base[0].value - 1 < 1 && R.circular) base = base.map((s) => ({ ...s, value: s.value + 13 }));
  tries.push([{ card, value: base[0].value - 1 }, ...base]);
  // primero donde la carta encaja como natural; si no, como comodín (preferiblemente arriba)
  for (const sl of tries) {
    const pos = sl.findIndex((s) => s.card === card);
    if (naturalAt(card, sl[pos].value, a, R) && validateRun(sl, a, R)) return { ...meld, slots: sl };
  }
  for (const sl of tries) if (validateRun(sl, a, R)) return { ...meld, slots: sl };
  return null;
}

/** Apoya varias cartas (en cualquier orden que funcione). */
export function attachCards<M extends MeldDraft>(meld: M, cards: Card[], R: MeldRules = BASE_RULES): M | null {
  let cur = meld;
  const pending = cards.slice();
  while (pending.length) {
    let progressed = false;
    // primero naturales, luego comodines (para no bloquear extremos)
    pending.sort((a, b) => Number(isWild(a, R)) - Number(isWild(b, R)));
    for (let i = 0; i < pending.length; i++) {
      const next = attachCard(cur, pending[i], R);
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

// ── ROBO DE JOKER (solo en escaleras) ───────────────────────
export function findSwappableJoker(meld: MeldDraft, card: Card, R: MeldRules = BASE_RULES): number {
  if (meld.type !== 'escalera' || isJoker(card)) return -1;
  const a = anchorOf(meld);
  return meld.slots.findIndex((s) => isJoker(s.card) && naturalAt(card, s.value, a, R));
}

export function swapJoker<M extends MeldDraft>(meld: M, card: Card, R: MeldRules = BASE_RULES): { meld: M; joker: Card } | null {
  const idx = findSwappableJoker(meld, card, R);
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

const keyCount = (p: Pool, s: Suit, r: number) => p.byKey.get(`${s}${r}`)?.length ?? 0;
const rankCount = (p: Pool, rank: number) => SUITS4.reduce((n, s) => n + keyCount(p, s, rank), 0);
const wildCount = (p: Pool, R: MeldRules) => p.jokers.length + (R.wildAces ? rankCount(p, 1) : 0);

function giveBack(p: Pool, cards: Card[]) {
  for (const c of cards) {
    if (isJoker(c)) p.jokers.push(c);
    else {
      const k = `${c.suit}${c.rank}`;
      if (!p.byKey.has(k)) p.byKey.set(k, []);
      p.byKey.get(k)!.push(c);
    }
  }
}

function takeNatural(p: Pool, rank: number, suits: Suit[]): Card | null {
  for (const s of suits) {
    const arr = p.byKey.get(`${s}${rank}`);
    if (arr && arr.length) return arr.pop()!;
  }
  return null;
}

function takeWild(p: Pool, R: MeldRules): Card | null {
  if (p.jokers.length) return p.jokers.pop()!;
  if (R.wildAces) return takeNatural(p, 1, SUITS4);
  return null;
}

/** Requisito de una posición: natural de ese rango en esos palos, o comodín (null). */
type Req = { rank: number; suits: Suit[] } | null;
interface Spec { kind: 'trio' | 'esc'; reqs: Req[]; first?: Card }

function takeSpec(p: Pool, s: Spec, R: MeldRules): Card[] | null {
  const out: Card[] = [];
  const fail = () => { giveBack(p, out); return null; };
  // naturales primero para que los comodines (Ases locos) no se coman cartas que hacen falta
  const order = s.reqs.map((r, i) => i).sort((a, b) => Number(s.reqs[a] === null) - Number(s.reqs[b] === null));
  const got: (Card | null)[] = Array(s.reqs.length).fill(null);
  for (const i of order) {
    const r = s.reqs[i];
    let c: Card | null = null;
    if (r === null) c = takeWild(p, R);
    else if (i === 0 && s.first && r.suits.includes(s.first.suit)) c = takeNatural(p, r.rank, [s.first.suit, ...r.suits]);
    else c = takeNatural(p, r.rank, r.suits);
    if (!c) return fail();
    out.push(c);
    got[i] = c;
  }
  return got as Card[];
}

function trioSpecs(p: Pool, R: MeldRules): Spec[] {
  const out: Spec[] = [];
  const W = wildCount(p, R);
  for (let r = 1; r <= 13; r++) {
    const n = rankCount(p, r);
    if (!n) continue;
    for (let jok = 0; jok <= (R.trioWild ? Math.min(W, R.trioMin - 1) : 0); jok++) {
      const nat = R.trioMin - jok;
      if (nat > n || nat < 1) continue;
      out.push({ kind: 'trio', reqs: [...Array(nat).fill({ rank: r, suits: SUITS4 }), ...Array(jok).fill(null)] });
    }
  }
  return out.sort((a, b) => a.reqs.filter((x) => !x).length - b.reqs.filter((x) => !x).length);
}

function runAnchors(R: MeldRules): Anchor[] {
  if (R.runMode === 'color') return [{ color: 'R' }, { color: 'B' }];
  if (R.runMode === 'alt') return [{ alt: 0 }, { alt: 1 }];
  return SUITS4.map((suit) => ({ suit }));
}

/** Escaleras de longitud mínima: en cada posición natural si la hay, si no comodín. */
function escSpecs(p: Pool, R: MeldRules): Spec[] {
  const out: Spec[] = [];
  const W = wildCount(p, R);
  const L = R.minRun;
  const maxLo = R.circular ? 13 : 14 - L + 1;
  for (const a of runAnchors(R)) {
    for (let lo = 1; lo <= maxLo; lo++) {
      const reqs: Req[] = [];
      let wild = 0, nat = 0, ok = true, prevWild = false;
      for (let v = lo; v < lo + L; v++) {
        const suits = suitsAt(v, a, R);
        if (suits.some((s) => keyCount(p, s, rankAt(v)) > 0)) {
          reqs.push({ rank: rankAt(v), suits });
          nat++;
          prevWild = false;
        } else {
          if (prevWild && !R.chain) { ok = false; break; }
          reqs.push(null);
          wild++;
          prevWild = true;
        }
      }
      if (!ok || nat < 2 || wild > W || (wild && !R.runWild)) continue;
      out.push({ kind: 'esc', reqs });
    }
  }
  return out.sort((a, b) => a.reqs.filter((x) => !x).length - b.reqs.filter((x) => !x).length);
}

/** Busca la jugada de la ronda (no necesariamente usando todas las cartas). Devuelve grupos de ids. */
export function findContract(cards: Card[], trios: number, escaleras: number, R: MeldRules = BASE_RULES): string[][] | null {
  const pool = makePool(cards);
  const tSpecs = trios ? trioSpecs(pool, R) : [];
  const eSpecs = escaleras ? escSpecs(pool, R) : [];
  const out: Card[][] = [];
  let budget = 20000;
  const rec = (t: number, e: number, ti: number, ei: number): boolean => {
    if (--budget < 0) return false;
    if (t === 0 && e === 0) return true;
    if (t > 0) {
      for (let i = ti; i < tSpecs.length; i++) {
        const taken = takeSpec(pool, tSpecs[i], R);
        if (!taken) continue;
        out.push(taken);
        if (rec(t - 1, e, i, ei)) return true;
        out.pop();
        giveBack(pool, taken);
      }
      return false;
    }
    for (let i = ei; i < eSpecs.length; i++) {
      const taken = takeSpec(pool, eSpecs[i], R);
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
export function partialContract(cards: Card[], trios: number, escaleras: number, R: MeldRules = BASE_RULES): { trios: number; escaleras: number } {
  const combos: [number, number][] = [];
  for (let a = trios; a >= 0; a--) for (let b = escaleras; b >= 0; b--) combos.push([a, b]);
  combos.sort((x, y) => y[0] + y[1] - (x[0] + x[1]));
  for (const [a, b] of combos) if (a + b === 0 || findContract(cards, a, b, R)) return { trios: a, escaleras: b };
  return { trios: 0, escaleras: 0 };
}

/** Partición EXACTA: usa todas las cartas en exactamente `trios` tríos y `escaleras` escaleras. */
export function partitionExact(cards: Card[], trios: number, escaleras: number, R: MeldRules = BASE_RULES): string[][] | null {
  const pool = makePool(cards);
  const out: Card[][] = [];
  let budget = 60000;
  const total = () => {
    let n = pool.jokers.length;
    for (const a of pool.byKey.values()) n += a.length;
    return n;
  };
  /** Primera carta que tiene que ir como natural (los Ases locos pueden ir de comodín). */
  const firstNatural = (): Card | null => {
    const keys = [...pool.byKey.keys()].filter((k) => pool.byKey.get(k)!.length).sort();
    const pick = keys.find((k) => !(R.wildAces && k.endsWith('1') && !k.endsWith('11'))) ?? keys[0];
    return pick ? pool.byKey.get(pick)![0] : null;
  };
  const rec = (t: number, e: number): boolean => {
    if (--budget < 0) return false;
    const left = total();
    if (t === 0 && e === 0) return left === 0;
    if (left < t * R.trioMin + e * R.minRun) return false;
    const c = firstNatural();
    if (!c) return false;
    const W = wildCount(pool, R);
    // c debe estar en un trío...
    if (t > 0) {
      const n = rankCount(pool, c.rank);
      for (let nat = Math.min(n, 12); nat >= 1; nat--) {
        for (let jok = R.trioWild ? Math.min(4, W) : 0; jok >= 0; jok--) {
          if (nat + jok < R.trioMin) continue;
          const reqs: Req[] = [...Array(nat).fill({ rank: c.rank, suits: SUITS4 }), ...Array(jok).fill(null)];
          const taken = takeSpec(pool, { kind: 'trio', reqs, first: c }, R);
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
      for (const a of runAnchors(R)) {
        const maxV = R.circular ? 26 : 14;
        for (let v = 1; v <= maxV; v++) {
          if (rankAt(v) !== c.rank || !suitsAt(v, a, R).includes(c.suit)) continue;
          for (let lo = Math.max(1, v - 12); lo <= v; lo++) {
            if (R.circular && lo > 13) continue;
            for (let hi = Math.max(v, lo + R.minRun - 1); hi <= Math.min(maxV, lo + 12); hi++) {
              if (!R.circular && lo === 1 && hi === 14) continue;
              for (const reqs of escVariants(pool, a, lo, hi, v, R, W)) {
                const first = reqs[v - lo];
                const ordered = [first, ...reqs.slice(0, v - lo), ...reqs.slice(v - lo + 1)];
                const taken = takeSpec(pool, { kind: 'esc', reqs: ordered, first: c }, R);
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
    }
    return false;
  };
  return rec(trios, escaleras) ? out.map((g) => g.map((x) => x.id)) : null;
}

function escVariants(p: Pool, a: Anchor, lo: number, hi: number, mustValue: number, R: MeldRules, W: number): Req[][] {
  const res: Req[][] = [];
  const cur: Req[] = [];
  const go = (v: number, jk: number, nat: number) => {
    if (res.length > 24) return;
    if (v > hi) {
      if (nat >= 2) res.push(cur.slice());
      return;
    }
    const prevJ = cur.length > 0 && cur[cur.length - 1] === null;
    const suits = suitsAt(v, a, R);
    if (suits.some((s) => keyCount(p, s, rankAt(v)) > 0)) {
      cur.push({ rank: rankAt(v), suits });
      go(v + 1, jk, nat + 1);
      cur.pop();
    }
    if (v !== mustValue && (!prevJ || R.chain) && jk < W && R.runWild) {
      cur.push(null);
      go(v + 1, jk + 1, nat);
      cur.pop();
    }
  };
  go(lo, 0, 0);
  return res;
}

/** Reparte todas las cartas posibles de la mano en la mesa (para "Mesa blindada" y "Último suspiro"). */
export function planAttachAll<M extends MeldDraft & { id: string }>(hand: Card[], melds: M[], R: MeldRules = BASE_RULES): { items: { meldId: string; cardIds: string[] }[]; left: Card[] } {
  const cur = melds.map((m) => ({ ...m }));
  const items = new Map<string, string[]>();
  let left = hand.slice().sort((a, b) => Number(isWild(a, R)) - Number(isWild(b, R)));
  let progressed = true;
  while (progressed && left.length) {
    progressed = false;
    for (let i = 0; i < left.length; i++) {
      const c = left[i];
      const k = cur.findIndex((m) => attachCard(m, c, R));
      if (k < 0) continue;
      cur[k] = attachCard(cur[k], c, R)!;
      items.set(cur[k].id, [...(items.get(cur[k].id) ?? []), c.id]);
      left = left.filter((x) => x !== c);
      progressed = true;
      break;
    }
  }
  return { items: [...items.entries()].map(([meldId, cardIds]) => ({ meldId, cardIds })), left };
}
