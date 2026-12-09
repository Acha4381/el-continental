// ─────────────────────────────────────────────────────────────
//  El Continental · Tipos del motor (compartido cliente/servidor)
//  Este directorio NO tiene dependencias: lo usan Vite (modo Solo)
//  y la Edge Function de Supabase (modo online, autoritativo).
// ─────────────────────────────────────────────────────────────

import type { ModId } from './modifiers.ts';

export type Suit = 'S' | 'H' | 'D' | 'C' | 'X'; // X = Joker
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 0; // 1 = As, 0 = Joker

export interface Card {
  id: string; // único en toda la partida (incluye nº de baraja)
  rank: Rank;
  suit: Suit;
}

export type MeldType = 'trio' | 'escalera';

/** Una posición dentro de una combinación. En escaleras `value` es el valor que
 *  representa esa posición (1..14, 14 = As alto). En tríos `value` es el rango. */
export interface MeldSlot {
  card: Card;
  value: number;
}

export interface Meld {
  id: string;
  ownerId: string;
  type: MeldType;
  suit?: Suit; // escaleras
  /** escaleras de color (modo Frenético) */
  color?: 'R' | 'B';
  /** escalera brasileña: la posición v es roja si v % 2 === alt */
  alt?: 0 | 1;
  rank?: Rank; // tríos
  slots: MeldSlot[]; // en escaleras: ordenado ascendente por value
}

export type Phase = 'gift' | 'draw' | 'play' | 'window' | 'lastBreath' | 'roundEnd' | 'gameOver';

export interface PuedoWindow {
  discarderId: string;
  nextId: string; // jugador al que le toca: su "coger" es robo normal
  card: Card;
  deadline: number; // epoch ms
  durationMs?: number;
  /** "Turno doble": primer descarte, el turno sigue siendo del mismo jugador */
  sameTurn?: boolean;
  /** "¡PUEDO! Subasta": cartas de castigo que acepta cada uno */
  bids?: Record<string, number>;
  claims: string[]; // jugadores que pulsaron ¡PUEDO! / COGER
  passes: string[];
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  hand: Card[];
  laidDown: boolean;
  score: number;
  connected: boolean;
}

export interface RoundResult {
  round: number;
  closerId: string | null;
  bonus: boolean; // cerró sin descartar
  deltas: Record<string, number>;
}

export interface LogEntry {
  t: number;
  text: string;
  kind?: 'puedo' | 'joker' | 'down' | 'close' | 'info' | 'draw' | 'discard';
}

export interface GameState {
  version: number;
  seed: number;
  players: PlayerState[]; // orden = sentido de las agujas del reloj
  round: number; // 1..7
  dealerIndex: number;
  turnIndex: number;
  phase: Phase;
  deck: Card[];
  discard: Card[]; // último = cima
  discardLive: boolean; // la cima puede cogerse como robo normal
  melds: Meld[];
  window: PuedoWindow | null;
  turnDeadline: number | null;
  meldCounter: number;
  log: LogEntry[];
  results: RoundResult[];
  updatedAt: number;
  decks: number;
  /** null en modo Solo: sin límite de tiempo por turno */
  turnTimeoutMs: number | null;
  /** veces que se ha rebarajado el pozo en esta ronda (máx. 2 → la ronda acaba sin cierre) */
  reshuffles: number;
  /** cartas robadas en el turno actual (para auto-jugar si alguien se desconecta) */
  lastDrawnId: string | null;
  /** Modo Frenético: modificador de cada ronda (null = partida normal) */
  mods?: (ModId | null)[] | null;
  /** palo elegido para "Palo maldito" */
  modSuit?: Suit | null;
  /** "Regalo envenenado": cartas elegidas por cada jugador */
  gifts?: Record<string, string[]> | null;
  /** veces que cada jugador ha cantado ¡PUEDO! en la ronda ("Cupo limitado") */
  puedoUsed?: Record<string, number>;
  /** "Mazo invertido": última carta robada del mazo, enseñada a todos */
  reveal?: { card: Card; playerId: string; at: number } | null;
  /** "Cartas doradas" */
  golden?: string[] | null;
  /** "Pozo explosivo": descartes seguidos sin que nadie coja del pozo */
  pileRun?: number;
  /** "Turno doble": 0 = primera mitad del turno, 1 = segunda */
  subTurn?: number;
  /** "Último suspiro": cierre pendiente de contar */
  lastBreath?: { closerId: string; bonus: boolean; done: string[] } | null;
  /** "Todos abajo": primer jugador en bajar y puntos acumulados */
  firstDown?: string | null;
  extraPts?: Record<string, number>;
  /** "Cartas doradas": doradas que ha colocado cada jugador en la mesa */
  goldPlaced?: Record<string, number>;
}

// ── Acciones ────────────────────────────────────────────────
export type Action =
  | { type: 'drawDeck' }
  | { type: 'drawDiscard' }
  | { type: 'layDown'; melds: string[][]; attachments?: { meldId: string; cardIds: string[] }[] }
  | { type: 'attach'; meldId: string; cardIds: string[] }
  | { type: 'swapJoker'; meldId: string; cardId: string }
  | { type: 'discard'; cardId: string }
  | { type: 'puedo'; bid?: number } // también "COGER" del jugador siguiente
  | { type: 'pass' }
  | { type: 'gift'; cardIds: string[] }
  | { type: 'attachMany'; items: { meldId: string; cardIds: string[] }[] }
  | { type: 'nextRound' }
  | { type: 'tick' };

// ── Vista que recibe cada jugador (sin manos ajenas) ────────
export interface PublicPlayer {
  id: string;
  name: string;
  isBot: boolean;
  handCount: number;
  laidDown: boolean;
  score: number;
  connected: boolean;
}

export interface GameView {
  version: number;
  meId: string;
  hand: Card[];
  players: PublicPlayer[];
  round: number;
  dealerIndex: number;
  turnIndex: number;
  phase: Phase;
  deckCount: number;
  discardTop: Card | null;
  discardCount: number;
  discardLive: boolean;
  melds: Meld[];
  window: PuedoWindow | null;
  turnDeadline: number | null;
  turnTimeoutMs?: number | null;
  log: LogEntry[];
  results: RoundResult[];
  serverNow: number;
  decks: number;
  /** Modo Frenético */
  frenetic?: boolean;
  /** modificadores ya anunciados (hasta la ronda actual) */
  mods?: (ModId | null)[];
  mod?: ModId | null;
  modSuit?: Suit | null;
  gift?: { done: string[]; mine: string[] | null } | null;
  /** "Mazo revelado": carta de arriba del mazo */
  deckTop?: Card | null;
  reveal?: { card: Card; playerId: string; at: number } | null;
  /** ¡PUEDO! que me quedan en la ronda ("Cupo limitado"); null = sin límite */
  puedoLeft?: number | null;
  golden?: string[];
  pileRun?: number;
  subTurn?: number;
  lastBreath?: { closerId: string; done: string[] } | null;
  /** puntos extra acumulados en la ronda ("Pedir sale caro", "Todos abajo") */
  extraPts?: Record<string, number>;
}

export interface ActionResult {
  ok: boolean;
  /** true si la acción (p. ej. 'tick') no ha cambiado nada: no hace falta guardar */
  noop?: boolean;
  error?: string;
  events?: GameEvent[];
}

/** Eventos para efectos de sonido/animación en el cliente */
export type GameEvent =
  | 'draw'
  | 'discard'
  | 'puedo'
  | 'down'
  | 'attach'
  | 'joker'
  | 'roundEnd'
  | 'gameOver'
  | 'window'
  | 'gift';
