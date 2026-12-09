export interface RoundRule {
  round: number;
  trios: number;
  escaleras: number;
  cards: number;
  bonus: number; // puntos que se restan al cerrar sin descartar
  label: string;
}

export const ROUNDS: RoundRule[] = [
  { round: 1, trios: 2, escaleras: 0, cards: 7, bonus: -10, label: '2 Tríos' },
  { round: 2, trios: 1, escaleras: 1, cards: 8, bonus: -20, label: '1 Trío + 1 Escalera' },
  { round: 3, trios: 0, escaleras: 2, cards: 9, bonus: -30, label: '2 Escaleras' },
  { round: 4, trios: 3, escaleras: 0, cards: 10, bonus: -40, label: '3 Tríos' },
  { round: 5, trios: 2, escaleras: 1, cards: 11, bonus: -50, label: '2 Tríos + 1 Escalera' },
  { round: 6, trios: 1, escaleras: 2, cards: 12, bonus: -60, label: '1 Trío + 2 Escaleras' },
  { round: 7, trios: 0, escaleras: 3, cards: 13, bonus: -70, label: '3 Escaleras (bajada total)' },
];

export const TOTAL_ROUNDS = 7;
export const PUEDO_WINDOW_MS = 7000;
export const TURN_TIMEOUT_MS = 90_000; // valor por defecto online
/** Opciones de tiempo por turno que puede elegir el anfitrión (segundos; 0 = sin límite) */
export const TURN_OPTIONS = [30, 60, 90, 120, 180, 0] as const;
export const turnLabel = (sec: number) => (sec > 0 ? `${sec} s` : 'Sin límite');
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

export const ruleFor = (round: number) => ROUNDS[Math.min(Math.max(round, 1), 7) - 1];
