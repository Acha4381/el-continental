// ─────────────────────────────────────────────────────────────
//  MODO FRENÉTICO: un modificador al azar por ronda, sin repetirse.
// ─────────────────────────────────────────────────────────────
import type { Card, GameState, Suit } from './types.ts';
import { cardPoints, isJoker, isRed } from './cards.ts';
import { PUEDO_WINDOW_MS, ruleFor, type RoundRule } from './rules.ts';

export type ModId =
  // Mazo y reparto
  | 'lluviaComodines' | 'nocheNegra' | 'sangreRoja' | 'huelga' | 'manoLlena' | 'barajaCorta' | 'realeza'
  | 'lluviaAses' | 'mazoCorto' | 'regalo' | 'mazoInvertido' | 'mazoRevelado'
  // Combinaciones y reglas de mesa
  | 'escCortas' | 'escLargas' | 'triosDobles' | 'asesLocos' | 'escPuras' | 'triosPuros' | 'encadenados'
  | 'escColor' | 'brasilena' | 'circular' | 'sinExtremos' | 'teLaMeto' | 'bajadasExtra' | 'todoNada'
  // Puntuación y castigos
  | 'rojasDoble' | 'negrasDoble' | 'paloMaldito' | 'realezaArrolladora' | 'premioGordo' | 'comodinToxico'
  | 'pares' | 'impares' | 'amnistia'
  // ¡PUEDO!, pozo y ritmo
  | 'silencio' | 'barraLibre' | 'reflejos' | 'puedoDoble' | 'cupo' | 'mechaCorta'
  // Segunda tanda
  | 'cartasDoradas' | 'tuBola' | 'mesaBlindada' | 'subasta' | 'pozoExplosivo' | 'turnoDoble'
  | 'ultimoSuspiro' | 'cartasGiradas' | 'pedirCaro' | 'castigoAleatorio' | 'todosAbajo';

export type ModTag = 'suerte' | 'caos' | 'dificil';
export type ModGroup = 'mazo' | 'mesa' | 'puntos' | 'puedo';

export interface ModDef {
  id: ModId;
  name: string;
  tag: ModTag;
  group: ModGroup;
  desc: string;
}

export const TAG_EMOJI: Record<ModTag, string> = { suerte: '🍀', caos: '⚡', dificil: '🔥' };

export const MODS: ModDef[] = [
  { id: 'lluviaComodines', group: 'mazo', tag: 'suerte', name: 'Lluvia de comodines', desc: 'Se juega con 10 Jokers extra en el mazo.' },
  { id: 'nocheNegra', group: 'mazo', tag: 'caos', name: 'Noche negra', desc: 'Solo Picas ♠ y Tréboles ♣ (barajas duplicadas), más los Jokers.' },
  { id: 'sangreRoja', group: 'mazo', tag: 'caos', name: 'Sangre roja', desc: 'Solo Corazones ♥ y Diamantes ♦ (barajas duplicadas), más los Jokers.' },
  { id: 'huelga', group: 'mazo', tag: 'dificil', name: 'Comodines de huelga', desc: 'Se retiran todos los Jokers del mazo.' },
  { id: 'manoLlena', group: 'mazo', tag: 'caos', name: 'Mano llena', desc: 'Se reparten 3 cartas más a cada jugador.' },
  { id: 'barajaCorta', group: 'mazo', tag: 'suerte', name: 'Baraja corta — As al 7', desc: 'Solo cartas del As al 7 (barajas duplicadas), más los Jokers.' },
  { id: 'realeza', group: 'mazo', tag: 'dificil', name: 'Solo realeza — 7 al Rey', desc: 'Solo cartas del 7 al Rey (barajas duplicadas), más los Jokers.' },
  { id: 'lluviaAses', group: 'mazo', tag: 'suerte', name: 'Lluvia de ases', desc: '8 Ases extra por baraja. En la mano solo penalizan 5 puntos.' },
  { id: 'mazoCorto', group: 'mazo', tag: 'dificil', name: 'Mazo corto', desc: 'Se retiran 20 cartas al azar y el pozo no se rebaraja: si se acaba el mazo, todos suman sus puntos.' },
  { id: 'regalo', group: 'mazo', tag: 'caos', name: 'Regalo envenenado', desc: 'Al empezar, cada uno pasa 2 cartas bocabajo al jugador de su derecha.' },
  { id: 'mazoInvertido', group: 'mazo', tag: 'dificil', name: 'Mazo invertido', desc: 'La carta que robas del mazo se enseña a toda la mesa.' },
  { id: 'mazoRevelado', group: 'mazo', tag: 'suerte', name: 'Mazo revelado', desc: 'La carta de arriba del mazo está siempre bocarriba.' },

  { id: 'escCortas', group: 'mesa', tag: 'suerte', name: 'Escaleras cortas', desc: 'Las escaleras valen con 3 cartas en lugar de 4.' },
  { id: 'escLargas', group: 'mesa', tag: 'dificil', name: 'Escaleras largas', desc: 'Todas las escaleras tienen que ser de 5 cartas o más.' },
  { id: 'triosDobles', group: 'mesa', tag: 'dificil', name: 'Tríos dobles', desc: 'Los tríos pasan a ser cuartetos (4 cartas iguales).' },
  { id: 'asesLocos', group: 'mesa', tag: 'suerte', name: 'Ases locos', desc: 'Los Ases también hacen de comodín.' },
  { id: 'escPuras', group: 'mesa', tag: 'dificil', name: 'Escaleras puras', desc: 'No se permiten comodines en las escaleras.' },
  { id: 'triosPuros', group: 'mesa', tag: 'dificil', name: 'Tríos puros', desc: 'No se permiten comodines en los tríos.' },
  { id: 'encadenados', group: 'mesa', tag: 'suerte', name: 'Comodines encadenados', desc: 'Puedes poner 2 o más Jokers seguidos en una escalera.' },
  { id: 'escColor', group: 'mesa', tag: 'suerte', name: 'Escaleras de color', desc: 'Las escaleras no exigen el mismo palo: basta con el mismo color.' },
  { id: 'brasilena', group: 'mesa', tag: 'dificil', name: 'Escalera brasileña', desc: 'Las escaleras alternan colores: rojo, negro, rojo, negro…' },
  { id: 'circular', group: 'mesa', tag: 'suerte', name: 'Escalera infinita', desc: 'Las escaleras pueden dar la vuelta por el As (Q-K-A-2-3).' },
  { id: 'sinExtremos', group: 'mesa', tag: 'dificil', name: 'Sin extremos', desc: 'Prohibido el As en las escaleras (solo vale en tríos).' },
  { id: 'teLaMeto', group: 'mesa', tag: 'suerte', name: 'Te la meto', desc: 'Puedes meter cartas en la mesa antes de bajar tu jugada.' },
  { id: 'bajadasExtra', group: 'mesa', tag: 'suerte', name: 'Bajadas extra', desc: 'Al bajar puedes añadir todos los tríos y escaleras extra que quieras.' },
  { id: 'todoNada', group: 'mesa', tag: 'dificil', name: 'Todo o nada', desc: 'Como en la ronda 7: solo puedes bajar si ligas TODA tu mano a la vez.' },

  { id: 'rojasDoble', group: 'puntos', tag: 'dificil', name: 'El PSOE te roba', desc: 'Las cartas rojas (♥ ♦) que te queden en la mano cuentan el doble.' },
  { id: 'negrasDoble', group: 'puntos', tag: 'dificil', name: 'La noche sale cara', desc: 'Las cartas negras (♠ ♣) que te queden en la mano cuentan el doble.' },
  { id: 'paloMaldito', group: 'puntos', tag: 'dificil', name: 'Palo maldito', desc: 'Las cartas de un palo concreto valen el triple si te pillan con ellas.' },
  { id: 'realezaArrolladora', group: 'puntos', tag: 'dificil', name: 'Realeza arrolladora', desc: 'Las figuras (J, Q, K) valen 25 puntos en lugar de 10.' },
  { id: 'premioGordo', group: 'puntos', tag: 'suerte', name: 'Premio gordo', desc: 'El premio por cerrar sin descartar se duplica.' },
  { id: 'comodinToxico', group: 'puntos', tag: 'dificil', name: 'Comodín tóxico', desc: 'Si te pillan con un Joker en la mano, suma 100 puntos en lugar de 50.' },
  { id: 'pares', group: 'puntos', tag: 'dificil', name: 'La maldición de los pares', desc: 'Cada 2, 4, 6, 8 y 10 que te quede en la mano suma 5 puntos extra.' },
  { id: 'impares', group: 'puntos', tag: 'dificil', name: 'La maldición de los impares', desc: 'Cada A, 3, 5, 7 y 9 que te quede en la mano suma 5 puntos extra.' },
  { id: 'amnistia', group: 'puntos', tag: 'suerte', name: 'Amnistía', desc: 'Las cartas que te queden en la mano valen la mitad.' },

  { id: 'silencio', group: 'puedo', tag: 'dificil', name: 'Silencio', desc: 'No hay ¡PUEDO! en esta ronda: solo el mazo o el descarte del jugador anterior.' },
  { id: 'barraLibre', group: 'puedo', tag: 'suerte', name: 'Barra libre', desc: 'Cantar ¡PUEDO! no lleva carta de castigo.' },
  { id: 'reflejos', group: 'puedo', tag: 'dificil', name: 'Reflejos', desc: 'La ventana de ¡PUEDO! dura solo 3 segundos.' },
  { id: 'puedoDoble', group: 'puedo', tag: 'dificil', name: '¡PUEDO! doble', desc: 'Cantar ¡PUEDO! cuesta 2 cartas de castigo en lugar de 1.' },
  { id: 'cupo', group: 'puedo', tag: 'dificil', name: 'Cupo limitado', desc: 'Cada jugador solo puede cantar ¡PUEDO! 2 veces en la ronda.' },
  { id: 'mechaCorta', group: 'puedo', tag: 'dificil', name: 'Mecha corta', desc: 'Solo 15 s por turno. Si se acaba, se descarta tu carta de menor valor.' },

  { id: 'cartasDoradas', group: 'mazo', tag: 'suerte', name: 'Cartas doradas', desc: '6 cartas brillan en dorado. Cada dorada que bajes o metas en la mesa te resta 10 puntos; cada una que te pillen en la mano suma 10.' },
  { id: 'tuBola', group: 'mesa', tag: 'suerte', name: 'Tú a tu bola', desc: 'La jugada es libre: 2 combinaciones cualesquiera (rondas 1-3) o 3 (rondas 4-7), tríos o escaleras.' },
  { id: 'mesaBlindada', group: 'mesa', tag: 'dificil', name: 'Mesa blindada', desc: 'Tras bajar, solo puedes meter cartas cuando puedas colocarlas todas de golpe (menos 1 para descartar).' },
  { id: 'subasta', group: 'puedo', tag: 'caos', name: '¡PUEDO! Subasta', desc: 'Si varios cantan ¡PUEDO!, se la lleva quien acepte más cartas de castigo (hasta 3).' },
  { id: 'pozoExplosivo', group: 'puedo', tag: 'dificil', name: 'Pozo explosivo', desc: 'Si se acumulan 6 descartes sin que nadie coja del pozo, explota: se baraja en el mazo y todos roban 1.' },
  { id: 'turnoDoble', group: 'puedo', tag: 'caos', name: 'Turno doble', desc: 'Cada jugador roba y descarta 2 veces seguidas antes de pasar el turno.' },
  { id: 'ultimoSuspiro', group: 'puntos', tag: 'suerte', name: 'Último suspiro', desc: 'Cuando alguien cierra, los demás tienen 10 s para meter cartas sueltas en la mesa antes de contar.' },
  { id: 'cartasGiradas', group: 'mazo', tag: 'dificil', name: 'Cartas giradas', desc: 'Al empezar tu turno solo ves 2 s las cartas de los extremos; luego toda tu mano queda bocabajo hasta los 5 s.' },
  { id: 'pedirCaro', group: 'puntos', tag: 'dificil', name: 'Pedir sale caro', desc: 'Cada ¡PUEDO! que hagas te suma 5 puntos al final de la ronda.' },
  { id: 'castigoAleatorio', group: 'puedo', tag: 'caos', name: 'Castigo aleatorio', desc: 'Al hacer ¡PUEDO! robas 1, 2 o 3 cartas de castigo, al azar.' },
  { id: 'todosAbajo', group: 'puntos', tag: 'dificil', name: 'Todos abajo', desc: 'Cuando alguien baja, cada vez que vuelve su turno los que aún no han bajado suman 3 puntos.' },
];

export const modDef = (id: ModId | null | undefined): ModDef | null => (id ? MODS.find((m) => m.id === id) ?? null : null);

// ── Reglas de combinaciones ─────────────────────────────────
export interface MeldRules {
  minRun: number;
  trioMin: number;
  runWild: boolean;
  trioWild: boolean;
  /** se permiten comodines seguidos en escaleras */
  chain: boolean;
  runMode: 'suit' | 'color' | 'alt';
  circular: boolean;
  noAceRuns: boolean;
  wildAces: boolean;
}

export const BASE_RULES: MeldRules = {
  minRun: 4, trioMin: 3, runWild: true, trioWild: true, chain: false,
  runMode: 'suit', circular: false, noAceRuns: false, wildAces: false,
};

export function meldRules(mod?: ModId | null): MeldRules {
  const R = { ...BASE_RULES };
  switch (mod) {
    case 'escCortas': R.minRun = 3; break;
    case 'escLargas': R.minRun = 5; break;
    case 'triosDobles': R.trioMin = 4; break;
    case 'asesLocos': R.wildAces = true; break;
    case 'escPuras': R.runWild = false; break;
    case 'triosPuros': R.trioWild = false; break;
    case 'encadenados': R.chain = true; break;
    case 'escColor': R.runMode = 'color'; break;
    case 'brasilena': R.runMode = 'alt'; break;
    case 'circular': R.circular = true; break;
    case 'sinExtremos': R.noAceRuns = true; break;
  }
  return R;
}

/** Modificador activo en la ronda actual (null en modo normal). */
export const currentMod = (s: Pick<GameState, 'mods' | 'round'>): ModId | null => s.mods?.[s.round - 1] ?? null;
export const rulesOf = (s: Pick<GameState, 'mods' | 'round'>) => meldRules(currentMod(s));

/** ¿Hay que ligar toda la mano de golpe? (ronda 7 o "Todo o nada") */
export const allOrNothing = (s: Pick<GameState, 'mods' | 'round'>) => s.round >= 7 || currentMod(s) === 'todoNada';

// ── ¡PUEDO! y tiempo ────────────────────────────────────────
export const puedoWindowMs = (mod: ModId | null) => (mod === 'reflejos' ? 3000 : PUEDO_WINDOW_MS);
export const puedoPenalty = (mod: ModId | null) => (mod === 'barraLibre' ? 0 : mod === 'puedoDoble' ? 2 : 1);
export const PUEDO_QUOTA = 2;
export const MECHA_MS = 15_000;

// ── Puntuación ──────────────────────────────────────────────
export function modCardPoints(c: Card, mod: ModId | null, cursed?: Suit | null): number {
  let p = cardPoints(c);
  if (mod === 'lluviaAses' && c.rank === 1) p = 5;
  if (mod === 'realezaArrolladora' && c.rank >= 11) p = 25;
  if (mod === 'comodinToxico' && isJoker(c)) p = 100;
  if (!isJoker(c)) {
    if (mod === 'rojasDoble' && isRed(c)) p *= 2;
    if (mod === 'negrasDoble' && !isRed(c)) p *= 2;
    if (mod === 'paloMaldito' && cursed && c.suit === cursed) p *= 3;
    if (mod === 'pares' && [2, 4, 6, 8, 10].includes(c.rank)) p += 5;
    if (mod === 'impares' && [1, 3, 5, 7, 9].includes(c.rank)) p += 5;
  }
  return p;
}

export function modHandPoints(hand: Card[], mod: ModId | null, cursed?: Suit | null): number {
  const t = hand.reduce((s, c) => s + modCardPoints(c, mod, cursed), 0);
  return mod === 'amnistia' ? Math.ceil(t / 2) : t;
}

// ── Sorteo ──────────────────────────────────────────────────
/** ¿Tiene sentido este modificador en esta ronda? */
export function eligible(id: ModId, rule: RoundRule, players: number): boolean {
  const hasEsc = rule.escaleras > 0;
  const hasTrio = rule.trios > 0;
  const fits = (trioMin: number, minRun: number) => rule.trios * trioMin + rule.escaleras * minRun <= rule.cards + 1;
  switch (id) {
    case 'escCortas': case 'escPuras': case 'encadenados': case 'escColor':
    case 'brasilena': case 'circular': case 'sinExtremos':
      return hasEsc;
    case 'escLargas': return hasEsc && fits(3, 5);
    case 'triosDobles': return hasTrio && fits(4, 4);
    case 'triosPuros': return hasTrio;
    case 'todoNada': case 'bajadasExtra': case 'teLaMeto': return rule.round < 7;
    case 'silencio': case 'barraLibre': case 'reflejos': case 'puedoDoble': case 'cupo':
    case 'subasta': case 'pedirCaro': case 'castigoAleatorio':
      return players >= 3; // con 2 jugadores no hay ventana de ¡PUEDO!
    case 'mesaBlindada': return rule.round < 7;
    default: return true;
  }
}

/** Elige los 7 modificadores de la partida (uno por ronda, sin repetir). */
export function drawMods(players: number, rnd: () => number): (ModId | null)[] {
  const used = new Set<ModId>();
  const out: (ModId | null)[] = [];
  for (let r = 1; r <= 7; r++) {
    const pool = MODS.filter((m) => !used.has(m.id) && eligible(m.id, ruleFor(r), players));
    const pick = pool.length ? pool[Math.floor(rnd() * pool.length)].id : null;
    if (pick) used.add(pick);
    out.push(pick);
  }
  return out;
}

/** Nº de combinaciones de la jugada libre ("Tú a tu bola"). */
export const freePieces = (round: number) => (round <= 3 ? 2 : 3);

/** Jugadas válidas de la ronda como pares [tríos, escaleras]. */
export function contractOptions(round: number, mod: ModId | null): [number, number][] {
  const r = ruleFor(round);
  if (mod !== 'tuBola') return [[r.trios, r.escaleras]];
  const k = freePieces(round);
  // en la ronda 7 hay que poder ligar toda la mano: probamos primero lo que pide la ronda
  const out: [number, number][] = [[r.trios, r.escaleras]];
  for (let t = k; t >= 0; t--) if (!(t === r.trios && k - t === r.escaleras)) out.push([t, k - t]);
  return out.filter(([t, e]) => t + e === k);
}

/** Texto de la jugada teniendo en cuenta el modificador (cuartetos, escaleras de 3/5…). */
export function contractLabel(round: number, mod: ModId | null): string {
  if (mod === 'tuBola') return `${freePieces(round)} combinaciones libres${round >= 7 ? ' (bajada total)' : ''}`;
  const r = ruleFor(round);
  const R = meldRules(mod);
  const parts: string[] = [];
  if (r.trios) parts.push(`${r.trios} ${R.trioMin === 4 ? (r.trios > 1 ? 'Cuartetos' : 'Cuarteto') : r.trios > 1 ? 'Tríos' : 'Trío'}`);
  if (r.escaleras) parts.push(`${r.escaleras} ${r.escaleras > 1 ? 'Escaleras' : 'Escalera'}${R.minRun !== 4 ? ` de ${R.minRun}+` : ''}`);
  return parts.join(' + ') + (allOrNothing({ round, mods: mod ? [...Array(round - 1).fill(null), mod] : null }) ? ' (bajada total)' : '');
}
