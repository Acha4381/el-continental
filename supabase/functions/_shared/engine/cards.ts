import type { Card, Rank, Suit } from './types.ts';

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣', X: '★' };
export const SUIT_NAME: Record<Suit, string> = { S: 'Picas', H: 'Corazones', D: 'Diamantes', C: 'Tréboles', X: 'Joker' };
export const RANK_LABEL: Record<number, string> = {
  0: 'JK', 1: 'A', 2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

export const isJoker = (c: Card) => c.suit === 'X';
export const isRed = (c: Card) => c.suit === 'H' || c.suit === 'D';

export function cardLabel(c: Card): string {
  return isJoker(c) ? 'Joker' : `${RANK_LABEL[c.rank]}${SUIT_SYMBOL[c.suit]}`;
}

/** Puntos de penalización por carta que queda en la mano:
 *  2–9 = su número · 10, J, Q, K = 10 · As = 20 · Joker = 50 */
export function cardPoints(c: Card): number {
  if (isJoker(c)) return 50;
  if (c.rank === 1) return 20;
  if (c.rank >= 10) return 10;
  return c.rank;
}

export const handPoints = (hand: Card[]) => hand.reduce((s, c) => s + cardPoints(c), 0);

/** 1 baraja de 54 cartas por cada 2 jugadores, redondeando hacia arriba */
export const decksForPlayers = (n: number) => Math.max(1, Math.ceil(n / 2));

export function buildDeck(decks: number): Card[] {
  const out: Card[] = [];
  for (let d = 0; d < decks; d++) {
    for (const s of SUITS) {
      for (let r = 1; r <= 13; r++) out.push({ id: `${d}${s}${r}`, rank: r as Rank, suit: s });
    }
    out.push({ id: `${d}X1`, rank: 0, suit: 'X' });
    out.push({ id: `${d}X2`, rank: 0, suit: 'X' });
  }
  return out;
}

// RNG determinista (mulberry32) — el estado se guarda en GameState.seed
export function nextRandom(seed: number): [number, number] {
  let t = (seed + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  const r = ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  return [r, (seed + 0x6d2b79f5) | 0];
}

export function shuffle<T>(arr: T[], seed: number): [T[], number] {
  const a = arr.slice();
  let s = seed;
  for (let i = a.length - 1; i > 0; i--) {
    const [r, ns] = nextRandom(s);
    s = ns;
    const j = Math.floor(r * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return [a, s];
}

// ── Orden de la mano ────────────────────────────────────────
const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3, X: 4 };
export function sortByValue(cards: Card[]): Card[] {
  return cards.slice().sort((a, b) => {
    const ra = isJoker(a) ? 99 : a.rank === 1 ? 14 : a.rank;
    const rb = isJoker(b) ? 99 : b.rank === 1 ? 14 : b.rank;
    return ra - rb || SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || a.id.localeCompare(b.id);
  });
}
export function sortBySuit(cards: Card[]): Card[] {
  return cards.slice().sort((a, b) => {
    const ra = isJoker(a) ? 99 : a.rank;
    const rb = isJoker(b) ? 99 : b.rank;
    return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || ra - rb || a.id.localeCompare(b.id);
  });
}
