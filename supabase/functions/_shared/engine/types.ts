// ─────────────────────────────────────────────────────────────
//  El Continental · Tipos del motor (compartido cliente/servidor)
//  Este directorio NO tiene dependencias: lo usan Vite (modo Solo)
//  y la Edge Function de Supabase (modo online, autoritativo).
// ─────────────────────────────────────────────────────────────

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
  rank?: Rank; // tríos
  slots: MeldSlot[]; // en escaleras: ordenado ascendente por value
}

export type Phase = 'draw' | 'play' | 'window' | 'roundEnd' | 'gameOver';

export interface PuedoWindow {
  discarderId: string;
  nextId: string; // jugador al que le toca: su "coger" es robo normal
  card: Card;
  deadline: number; // epoch ms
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
}

// ── Acciones ────────────────────────────────────────────────
export type Action =
  | { type: 'drawDeck' }
  | { type: 'drawDiscard' }
  | { type: 'layDown'; melds: string[][]; attachments?: { meldId: string; cardIds: string[] }[] }
  | { type: 'attach'; meldId: string; cardIds: string[] }
  | { type: 'swapJoker'; meldId: string; cardId: string }
  | { type: 'discard'; cardId: string }
  | { type: 'puedo' } // también "COGER" del jugador siguiente
  | { type: 'pass' }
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
  log: LogEntry[];
  results: RoundResult[];
  serverNow: number;
  decks: number;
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
  | 'window';
