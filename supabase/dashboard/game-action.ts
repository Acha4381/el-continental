// @ts-nocheck
// ARCHIVO ÚNICO para pegar en Supabase → Edge Functions → Deploy a new function → Via Editor.
// Nombre de la función: game-action. Generado a partir de supabase/functions (motor incluido).


// ../../home/claude/continental/supabase/functions/game-action/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// ../../home/claude/continental/supabase/functions/_shared/engine/cards.ts
var SUITS = ["S", "H", "D", "C"];
var SUIT_SYMBOL = { S: "\u2660", H: "\u2665", D: "\u2666", C: "\u2663", X: "\u2605" };
var SUIT_NAME = { S: "Picas", H: "Corazones", D: "Diamantes", C: "Tr\xE9boles", X: "Joker" };
var RANK_LABEL = {
  0: "JK",
  1: "A",
  2: "2",
  3: "3",
  4: "4",
  5: "5",
  6: "6",
  7: "7",
  8: "8",
  9: "9",
  10: "10",
  11: "J",
  12: "Q",
  13: "K",
  14: "A"
};
var isJoker = (c) => c.suit === "X";
var isRed = (c) => c.suit === "H" || c.suit === "D";
function cardLabel(c) {
  return isJoker(c) ? "Joker" : `${RANK_LABEL[c.rank]}${SUIT_SYMBOL[c.suit]}`;
}
function cardPoints(c) {
  if (isJoker(c)) return 50;
  if (c.rank === 1) return 20;
  if (c.rank >= 10) return 10;
  return c.rank;
}
var decksForPlayers = (n) => Math.max(1, Math.ceil(n / 2));
function buildDeck(decks) {
  const out = [];
  for (let d = 0; d < decks; d++) {
    for (const s of SUITS) {
      for (let r = 1; r <= 13; r++) out.push({ id: `${d}${s}${r}`, rank: r, suit: s });
    }
    out.push({ id: `${d}X1`, rank: 0, suit: "X" });
    out.push({ id: `${d}X2`, rank: 0, suit: "X" });
  }
  return out;
}
function nextRandom(seed) {
  let t = seed + 1831565813 | 0;
  t = Math.imul(t ^ t >>> 15, t | 1);
  t ^= t + Math.imul(t ^ t >>> 7, t | 61);
  const r = ((t ^ t >>> 14) >>> 0) / 4294967296;
  return [r, seed + 1831565813 | 0];
}
function shuffle(arr, seed) {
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

// ../../home/claude/continental/supabase/functions/_shared/engine/rules.ts
var ROUNDS = [
  { round: 1, trios: 2, escaleras: 0, cards: 7, bonus: -10, label: "2 Tr\xEDos" },
  { round: 2, trios: 1, escaleras: 1, cards: 8, bonus: -20, label: "1 Tr\xEDo + 1 Escalera" },
  { round: 3, trios: 0, escaleras: 2, cards: 9, bonus: -30, label: "2 Escaleras" },
  { round: 4, trios: 3, escaleras: 0, cards: 10, bonus: -40, label: "3 Tr\xEDos" },
  { round: 5, trios: 2, escaleras: 1, cards: 11, bonus: -50, label: "2 Tr\xEDos + 1 Escalera" },
  { round: 6, trios: 1, escaleras: 2, cards: 12, bonus: -60, label: "1 Tr\xEDo + 2 Escaleras" },
  { round: 7, trios: 0, escaleras: 3, cards: 13, bonus: -70, label: "3 Escaleras (bajada total)" }
];
var TOTAL_ROUNDS = 7;
var PUEDO_WINDOW_MS = 7e3;
var MIN_PLAYERS = 2;
var ruleFor = (round) => ROUNDS[Math.min(Math.max(round, 1), 7) - 1];

// ../../home/claude/continental/supabase/functions/_shared/engine/modifiers.ts
var TAG_EMOJI = { suerte: "\u{1F340}", caos: "\u26A1", dificil: "\u{1F525}" };
var MODS = [
  { id: "lluviaComodines", group: "mazo", tag: "suerte", name: "Lluvia de comodines", desc: "Se juega con 10 Jokers extra en el mazo." },
  { id: "nocheNegra", group: "mazo", tag: "caos", name: "Noche negra", desc: "Solo Picas \u2660 y Tr\xE9boles \u2663 (barajas duplicadas), m\xE1s los Jokers." },
  { id: "sangreRoja", group: "mazo", tag: "caos", name: "Sangre roja", desc: "Solo Corazones \u2665 y Diamantes \u2666 (barajas duplicadas), m\xE1s los Jokers." },
  { id: "huelga", group: "mazo", tag: "dificil", name: "Comodines de huelga", desc: "Se retiran todos los Jokers del mazo." },
  { id: "manoLlena", group: "mazo", tag: "caos", name: "Mano llena", desc: "Se reparten 3 cartas m\xE1s a cada jugador." },
  { id: "barajaCorta", group: "mazo", tag: "suerte", name: "Baraja corta \u2014 As al 7", desc: "Solo cartas del As al 7 (barajas duplicadas), m\xE1s los Jokers." },
  { id: "realeza", group: "mazo", tag: "dificil", name: "Solo realeza \u2014 7 al Rey", desc: "Solo cartas del 7 al Rey (barajas duplicadas), m\xE1s los Jokers." },
  { id: "lluviaAses", group: "mazo", tag: "suerte", name: "Lluvia de ases", desc: "8 Ases extra por baraja. En la mano solo penalizan 5 puntos." },
  { id: "mazoCorto", group: "mazo", tag: "dificil", name: "Mazo corto", desc: "Se retiran 20 cartas al azar y el pozo no se rebaraja: si se acaba el mazo, todos suman sus puntos." },
  { id: "regalo", group: "mazo", tag: "caos", name: "Regalo envenenado", desc: "Al empezar, cada uno pasa 2 cartas bocabajo al jugador de su derecha." },
  { id: "mazoInvertido", group: "mazo", tag: "dificil", name: "Mazo invertido", desc: "La carta que robas del mazo se ense\xF1a a toda la mesa." },
  { id: "mazoRevelado", group: "mazo", tag: "suerte", name: "Mazo revelado", desc: "La carta de arriba del mazo est\xE1 siempre bocarriba." },
  { id: "escCortas", group: "mesa", tag: "suerte", name: "Escaleras cortas", desc: "Las escaleras valen con 3 cartas en lugar de 4." },
  { id: "escLargas", group: "mesa", tag: "dificil", name: "Escaleras largas", desc: "Todas las escaleras tienen que ser de 5 cartas o m\xE1s." },
  { id: "triosDobles", group: "mesa", tag: "dificil", name: "Tr\xEDos dobles", desc: "Los tr\xEDos pasan a ser cuartetos (4 cartas iguales)." },
  { id: "asesLocos", group: "mesa", tag: "suerte", name: "Ases locos", desc: "Los Ases tambi\xE9n hacen de comod\xEDn." },
  { id: "escPuras", group: "mesa", tag: "dificil", name: "Escaleras puras", desc: "No se permiten comodines en las escaleras." },
  { id: "triosPuros", group: "mesa", tag: "dificil", name: "Tr\xEDos puros", desc: "No se permiten comodines en los tr\xEDos." },
  { id: "encadenados", group: "mesa", tag: "suerte", name: "Comodines encadenados", desc: "Puedes poner 2 o m\xE1s Jokers seguidos en una escalera." },
  { id: "escColor", group: "mesa", tag: "suerte", name: "Escaleras de color", desc: "Las escaleras no exigen el mismo palo: basta con el mismo color." },
  { id: "brasilena", group: "mesa", tag: "dificil", name: "Escalera brasile\xF1a", desc: "Las escaleras alternan colores: rojo, negro, rojo, negro\u2026" },
  { id: "circular", group: "mesa", tag: "suerte", name: "Escalera infinita", desc: "Las escaleras pueden dar la vuelta por el As (Q-K-A-2-3)." },
  { id: "sinExtremos", group: "mesa", tag: "dificil", name: "Sin extremos", desc: "Prohibido el As en las escaleras (solo vale en tr\xEDos)." },
  { id: "teLaMeto", group: "mesa", tag: "suerte", name: "Te la meto", desc: "Puedes meter cartas en la mesa antes de bajar tu jugada." },
  { id: "bajadasExtra", group: "mesa", tag: "suerte", name: "Bajadas extra", desc: "Al bajar puedes a\xF1adir todos los tr\xEDos y escaleras extra que quieras." },
  { id: "todoNada", group: "mesa", tag: "dificil", name: "Todo o nada", desc: "Como en la ronda 7: solo puedes bajar si ligas TODA tu mano a la vez." },
  { id: "rojasDoble", group: "puntos", tag: "dificil", name: "El PSOE te roba", desc: "Las cartas rojas (\u2665 \u2666) que te queden en la mano cuentan el doble." },
  { id: "negrasDoble", group: "puntos", tag: "dificil", name: "La noche sale cara", desc: "Las cartas negras (\u2660 \u2663) que te queden en la mano cuentan el doble." },
  { id: "paloMaldito", group: "puntos", tag: "dificil", name: "Palo maldito", desc: "Las cartas de un palo concreto valen el triple si te pillan con ellas." },
  { id: "realezaArrolladora", group: "puntos", tag: "dificil", name: "Realeza arrolladora", desc: "Las figuras (J, Q, K) valen 25 puntos en lugar de 10." },
  { id: "premioGordo", group: "puntos", tag: "suerte", name: "Premio gordo", desc: "El premio por cerrar sin descartar se duplica." },
  { id: "comodinToxico", group: "puntos", tag: "dificil", name: "Comod\xEDn t\xF3xico", desc: "Si te pillan con un Joker en la mano, suma 100 puntos en lugar de 50." },
  { id: "pares", group: "puntos", tag: "dificil", name: "La maldici\xF3n de los pares", desc: "Cada 2, 4, 6, 8 y 10 que te quede en la mano suma 5 puntos extra." },
  { id: "impares", group: "puntos", tag: "dificil", name: "La maldici\xF3n de los impares", desc: "Cada A, 3, 5, 7 y 9 que te quede en la mano suma 5 puntos extra." },
  { id: "amnistia", group: "puntos", tag: "suerte", name: "Amnist\xEDa", desc: "Las cartas que te queden en la mano valen la mitad." },
  { id: "silencio", group: "puedo", tag: "dificil", name: "Silencio", desc: "No hay \xA1PUEDO! en esta ronda: solo el mazo o el descarte del jugador anterior." },
  { id: "barraLibre", group: "puedo", tag: "suerte", name: "Barra libre", desc: "Cantar \xA1PUEDO! no lleva carta de castigo." },
  { id: "reflejos", group: "puedo", tag: "dificil", name: "Reflejos", desc: "La ventana de \xA1PUEDO! dura solo 3 segundos." },
  { id: "puedoDoble", group: "puedo", tag: "dificil", name: "\xA1PUEDO! doble", desc: "Cantar \xA1PUEDO! cuesta 2 cartas de castigo en lugar de 1." },
  { id: "cupo", group: "puedo", tag: "dificil", name: "Cupo limitado", desc: "Cada jugador solo puede cantar \xA1PUEDO! 2 veces en la ronda." },
  { id: "mechaCorta", group: "puedo", tag: "dificil", name: "Mecha corta", desc: "Solo 15 s por turno. Si se acaba, se descarta tu carta de menor valor." },
  { id: "cartasDoradas", group: "mazo", tag: "suerte", name: "Cartas doradas", desc: "6 cartas brillan en dorado. Si cierras con alguna en tus combinaciones, \u221210 extra; cada dorada que te pillen en la mano suma 10." },
  { id: "tuBola", group: "mesa", tag: "suerte", name: "T\xFA a tu bola", desc: "La jugada es libre: 2 combinaciones cualesquiera (rondas 1-3) o 3 (rondas 4-7), tr\xEDos o escaleras." },
  { id: "mesaBlindada", group: "mesa", tag: "dificil", name: "Mesa blindada", desc: "Tras bajar, solo puedes meter cartas cuando puedas colocarlas todas de golpe (menos 1 para descartar)." },
  { id: "subasta", group: "puedo", tag: "caos", name: "\xA1PUEDO! Subasta", desc: "Si varios cantan \xA1PUEDO!, se la lleva quien acepte m\xE1s cartas de castigo (hasta 3)." },
  { id: "pozoExplosivo", group: "puedo", tag: "dificil", name: "Pozo explosivo", desc: "Si se acumulan 6 descartes sin que nadie coja del pozo, explota: se baraja en el mazo y todos roban 1." },
  { id: "turnoDoble", group: "puedo", tag: "caos", name: "Turno doble", desc: "Cada jugador roba y descarta 2 veces seguidas antes de pasar el turno." },
  { id: "ultimoSuspiro", group: "puntos", tag: "suerte", name: "\xDAltimo suspiro", desc: "Cuando alguien cierra, los dem\xE1s tienen 10 s para meter cartas sueltas en la mesa antes de contar." },
  { id: "cartasGiradas", group: "mazo", tag: "dificil", name: "Cartas giradas", desc: "Los primeros 5 s de tu turno ves tu mano bocabajo, menos las 2 de los extremos." },
  { id: "pedirCaro", group: "puntos", tag: "dificil", name: "Pedir sale caro", desc: "Cada \xA1PUEDO! que hagas te suma 5 puntos al final de la ronda." },
  { id: "castigoAleatorio", group: "puedo", tag: "caos", name: "Castigo aleatorio", desc: "Al hacer \xA1PUEDO! robas 1, 2 o 3 cartas de castigo, al azar." },
  { id: "todosAbajo", group: "puntos", tag: "dificil", name: "Todos abajo", desc: "Cuando alguien baja, cada vez que vuelve su turno los que a\xFAn no han bajado suman 3 puntos." }
];
var modDef = (id) => id ? MODS.find((m) => m.id === id) ?? null : null;
var BASE_RULES = {
  minRun: 4,
  trioMin: 3,
  runWild: true,
  trioWild: true,
  chain: false,
  runMode: "suit",
  circular: false,
  noAceRuns: false,
  wildAces: false
};
function meldRules(mod) {
  const R = { ...BASE_RULES };
  switch (mod) {
    case "escCortas":
      R.minRun = 3;
      break;
    case "escLargas":
      R.minRun = 5;
      break;
    case "triosDobles":
      R.trioMin = 4;
      break;
    case "asesLocos":
      R.wildAces = true;
      break;
    case "escPuras":
      R.runWild = false;
      break;
    case "triosPuros":
      R.trioWild = false;
      break;
    case "encadenados":
      R.chain = true;
      break;
    case "escColor":
      R.runMode = "color";
      break;
    case "brasilena":
      R.runMode = "alt";
      break;
    case "circular":
      R.circular = true;
      break;
    case "sinExtremos":
      R.noAceRuns = true;
      break;
  }
  return R;
}
var currentMod = (s) => s.mods?.[s.round - 1] ?? null;
var rulesOf = (s) => meldRules(currentMod(s));
var allOrNothing = (s) => s.round >= 7 || currentMod(s) === "todoNada";
var puedoWindowMs = (mod) => mod === "reflejos" ? 3e3 : PUEDO_WINDOW_MS;
var puedoPenalty = (mod) => mod === "barraLibre" ? 0 : mod === "puedoDoble" ? 2 : 1;
var PUEDO_QUOTA = 2;
var MECHA_MS = 15e3;
function modCardPoints(c, mod, cursed) {
  let p = cardPoints(c);
  if (mod === "lluviaAses" && c.rank === 1) p = 5;
  if (mod === "realezaArrolladora" && c.rank >= 11) p = 25;
  if (mod === "comodinToxico" && isJoker(c)) p = 100;
  if (!isJoker(c)) {
    if (mod === "rojasDoble" && isRed(c)) p *= 2;
    if (mod === "negrasDoble" && !isRed(c)) p *= 2;
    if (mod === "paloMaldito" && cursed && c.suit === cursed) p *= 3;
    if (mod === "pares" && [2, 4, 6, 8, 10].includes(c.rank)) p += 5;
    if (mod === "impares" && [1, 3, 5, 7, 9].includes(c.rank)) p += 5;
  }
  return p;
}
function modHandPoints(hand, mod, cursed) {
  const t = hand.reduce((s, c) => s + modCardPoints(c, mod, cursed), 0);
  return mod === "amnistia" ? Math.ceil(t / 2) : t;
}
function eligible(id, rule, players) {
  const hasEsc = rule.escaleras > 0;
  const hasTrio = rule.trios > 0;
  const fits = (trioMin, minRun) => rule.trios * trioMin + rule.escaleras * minRun <= rule.cards + 1;
  switch (id) {
    case "escCortas":
    case "escPuras":
    case "encadenados":
    case "escColor":
    case "brasilena":
    case "circular":
    case "sinExtremos":
      return hasEsc;
    case "escLargas":
      return hasEsc && fits(3, 5);
    case "triosDobles":
      return hasTrio && fits(4, 4);
    case "triosPuros":
      return hasTrio;
    case "todoNada":
    case "bajadasExtra":
    case "teLaMeto":
      return rule.round < 7;
    case "silencio":
    case "barraLibre":
    case "reflejos":
    case "puedoDoble":
    case "cupo":
    case "subasta":
    case "pedirCaro":
    case "castigoAleatorio":
      return players >= 3;
    // con 2 jugadores no hay ventana de ¡PUEDO!
    case "mesaBlindada":
      return rule.round < 7;
    default:
      return true;
  }
}
function drawMods(players, rnd) {
  const used = /* @__PURE__ */ new Set();
  const out = [];
  for (let r = 1; r <= 7; r++) {
    const pool = MODS.filter((m) => !used.has(m.id) && eligible(m.id, ruleFor(r), players));
    const pick = pool.length ? pool[Math.floor(rnd() * pool.length)].id : null;
    if (pick) used.add(pick);
    out.push(pick);
  }
  return out;
}
var freePieces = (round) => round <= 3 ? 2 : 3;
function contractOptions(round, mod) {
  const r = ruleFor(round);
  if (mod !== "tuBola") return [[r.trios, r.escaleras]];
  const k = freePieces(round);
  const out = [[r.trios, r.escaleras]];
  for (let t = k; t >= 0; t--) if (!(t === r.trios && k - t === r.escaleras)) out.push([t, k - t]);
  return out.filter(([t, e]) => t + e === k);
}
function contractLabel(round, mod) {
  if (mod === "tuBola") return `${freePieces(round)} combinaciones libres${round >= 7 ? " (bajada total)" : ""}`;
  const r = ruleFor(round);
  const R = meldRules(mod);
  const parts = [];
  if (r.trios) parts.push(`${r.trios} ${R.trioMin === 4 ? r.trios > 1 ? "Cuartetos" : "Cuarteto" : r.trios > 1 ? "Tr\xEDos" : "Tr\xEDo"}`);
  if (r.escaleras) parts.push(`${r.escaleras} ${r.escaleras > 1 ? "Escaleras" : "Escalera"}${R.minRun !== 4 ? ` de ${R.minRun}+` : ""}`);
  return parts.join(" + ") + (allOrNothing({ round, mods: mod ? [...Array(round - 1).fill(null), mod] : null }) ? " (bajada total)" : "");
}

// ../../home/claude/continental/supabase/functions/_shared/engine/melds.ts
var MAX_RUN = 13;
var SUITS4 = ["S", "H", "D", "C"];
var SUITS_OF = { R: ["H", "D"], B: ["S", "C"] };
var rankAt = (v) => (v - 1) % 13 + 1;
var altColor = (v, alt) => v % 2 === alt ? "R" : "B";
var isWild = (c, R = BASE_RULES) => isJoker(c) || R.wildAces && c.rank === 1;
function suitsAt(v, a, R) {
  if (R.noAceRuns && rankAt(v) === 1) return [];
  if (R.runMode === "suit") return a.suit ? [a.suit] : [];
  if (R.runMode === "color") return a.color ? SUITS_OF[a.color] : [];
  return SUITS_OF[altColor(v, a.alt ?? 0)];
}
var naturalAt = (c, v, a, R) => !isJoker(c) && c.rank === rankAt(v) && suitsAt(v, a, R).includes(c.suit);
function buildTrio(cards, R = BASE_RULES) {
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
  return { type: "trio", rank, slots: [...naturals, ...wilds].map((card) => ({ card, value: rank })) };
}
function anchorOf(m) {
  return { suit: m.suit, color: m.color, alt: m.alt };
}
function validateRun(slots, a, R = BASE_RULES) {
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
function anchorsFor(cards, R) {
  if (R.runMode === "color") return [{ color: "R" }, { color: "B" }];
  if (R.runMode === "alt") return [{ alt: 0 }, { alt: 1 }];
  const suits = [...new Set(cards.filter((c) => !isJoker(c) && !(R.wildAces && c.rank === 1)).map((c) => c.suit))];
  if (!suits.length) suits.push(...new Set(cards.filter((c) => !isJoker(c)).map((c) => c.suit)));
  return suits.map((suit) => ({ suit }));
}
function buildEscalera(cards, R = BASE_RULES) {
  const L = cards.length;
  if (L < R.minRun || L > MAX_RUN) return null;
  const maxLo = R.circular ? 13 : 14 - L + 1;
  const ordered = cards.slice().sort((x, y) => Number(isWild(x, R)) - Number(isWild(y, R)));
  for (const a of anchorsFor(cards, R)) {
    for (let lo = maxLo; lo >= 1; lo--) {
      const slots = Array(L).fill(null);
      const wilds = [];
      let ok = true;
      for (const c of ordered) {
        if (isJoker(c)) {
          wilds.push(c);
          continue;
        }
        let placed = false;
        for (let k = 0; k < L; k++) {
          if (!slots[k] && naturalAt(c, lo + k, a, R)) {
            slots[k] = { card: c, value: lo + k };
            placed = true;
            break;
          }
        }
        if (!placed) {
          if (isWild(c, R)) wilds.push(c);
          else {
            ok = false;
            break;
          }
        }
      }
      if (!ok) continue;
      for (let k = 0; k < L; k++) if (!slots[k]) slots[k] = { card: wilds.shift(), value: lo + k };
      const full = slots;
      if (validateRun(full, a, R)) {
        const firstNat = full.find((s) => !isJoker(s.card)).card;
        return { type: "escalera", suit: a.suit ?? firstNat.suit, color: a.color, alt: a.alt, slots: full };
      }
    }
  }
  return null;
}
function buildMeld(cards, R = BASE_RULES) {
  return buildTrio(cards, R) ?? buildEscalera(cards, R);
}
function attachCard(meld, card, R = BASE_RULES) {
  if (meld.type === "trio") {
    if (!isJoker(card) && card.rank === meld.rank) return { ...meld, slots: [...meld.slots, { card, value: meld.rank }] };
    if (isWild(card, R) && R.trioWild) return { ...meld, slots: [...meld.slots, { card, value: meld.rank }] };
    return null;
  }
  if (meld.slots.length >= MAX_RUN) return null;
  const a = anchorOf(meld);
  const tries = [];
  const last = meld.slots[meld.slots.length - 1].value;
  tries.push([...meld.slots, { card, value: last + 1 }]);
  let base = meld.slots;
  if (base[0].value - 1 < 1 && R.circular) base = base.map((s) => ({ ...s, value: s.value + 13 }));
  tries.push([{ card, value: base[0].value - 1 }, ...base]);
  for (const sl of tries) {
    const pos = sl.findIndex((s) => s.card === card);
    if (naturalAt(card, sl[pos].value, a, R) && validateRun(sl, a, R)) return { ...meld, slots: sl };
  }
  for (const sl of tries) if (validateRun(sl, a, R)) return { ...meld, slots: sl };
  return null;
}
function attachCards(meld, cards, R = BASE_RULES) {
  let cur = meld;
  const pending = cards.slice();
  while (pending.length) {
    let progressed = false;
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
function findSwappableJoker(meld, card, R = BASE_RULES) {
  if (meld.type !== "escalera" || isJoker(card)) return -1;
  const a = anchorOf(meld);
  return meld.slots.findIndex((s) => isJoker(s.card) && naturalAt(card, s.value, a, R));
}
function swapJoker(meld, card, R = BASE_RULES) {
  const idx = findSwappableJoker(meld, card, R);
  if (idx < 0) return null;
  const slots = meld.slots.slice();
  const joker = slots[idx].card;
  slots[idx] = { card, value: slots[idx].value };
  return { meld: { ...meld, slots }, joker };
}
function makePool(cards) {
  const p = { jokers: [], byKey: /* @__PURE__ */ new Map() };
  for (const c of cards) {
    if (isJoker(c)) p.jokers.push(c);
    else {
      const k = `${c.suit}${c.rank}`;
      if (!p.byKey.has(k)) p.byKey.set(k, []);
      p.byKey.get(k).push(c);
    }
  }
  return p;
}
var keyCount = (p, s, r) => p.byKey.get(`${s}${r}`)?.length ?? 0;
var rankCount = (p, rank) => SUITS4.reduce((n, s) => n + keyCount(p, s, rank), 0);
var wildCount = (p, R) => p.jokers.length + (R.wildAces ? rankCount(p, 1) : 0);
function giveBack(p, cards) {
  for (const c of cards) {
    if (isJoker(c)) p.jokers.push(c);
    else {
      const k = `${c.suit}${c.rank}`;
      if (!p.byKey.has(k)) p.byKey.set(k, []);
      p.byKey.get(k).push(c);
    }
  }
}
function takeNatural(p, rank, suits) {
  for (const s of suits) {
    const arr = p.byKey.get(`${s}${rank}`);
    if (arr && arr.length) return arr.pop();
  }
  return null;
}
function takeWild(p, R) {
  if (p.jokers.length) return p.jokers.pop();
  if (R.wildAces) return takeNatural(p, 1, SUITS4);
  return null;
}
function takeSpec(p, s, R) {
  const out = [];
  const fail = () => {
    giveBack(p, out);
    return null;
  };
  const order = s.reqs.map((r, i) => i).sort((a, b) => Number(s.reqs[a] === null) - Number(s.reqs[b] === null));
  const got = Array(s.reqs.length).fill(null);
  for (const i of order) {
    const r = s.reqs[i];
    let c = null;
    if (r === null) c = takeWild(p, R);
    else if (i === 0 && s.first && r.suits.includes(s.first.suit)) c = takeNatural(p, r.rank, [s.first.suit, ...r.suits]);
    else c = takeNatural(p, r.rank, r.suits);
    if (!c) return fail();
    out.push(c);
    got[i] = c;
  }
  return got;
}
function trioSpecs(p, R) {
  const out = [];
  const W = wildCount(p, R);
  for (let r = 1; r <= 13; r++) {
    const n = rankCount(p, r);
    if (!n) continue;
    for (let jok = 0; jok <= (R.trioWild ? Math.min(W, R.trioMin - 1) : 0); jok++) {
      const nat = R.trioMin - jok;
      if (nat > n || nat < 1) continue;
      out.push({ kind: "trio", reqs: [...Array(nat).fill({ rank: r, suits: SUITS4 }), ...Array(jok).fill(null)] });
    }
  }
  return out.sort((a, b) => a.reqs.filter((x) => !x).length - b.reqs.filter((x) => !x).length);
}
function runAnchors(R) {
  if (R.runMode === "color") return [{ color: "R" }, { color: "B" }];
  if (R.runMode === "alt") return [{ alt: 0 }, { alt: 1 }];
  return SUITS4.map((suit) => ({ suit }));
}
function escSpecs(p, R) {
  const out = [];
  const W = wildCount(p, R);
  const L = R.minRun;
  const maxLo = R.circular ? 13 : 14 - L + 1;
  for (const a of runAnchors(R)) {
    for (let lo = 1; lo <= maxLo; lo++) {
      const reqs = [];
      let wild = 0, nat = 0, ok = true, prevWild = false;
      for (let v = lo; v < lo + L; v++) {
        const suits = suitsAt(v, a, R);
        if (suits.some((s) => keyCount(p, s, rankAt(v)) > 0)) {
          reqs.push({ rank: rankAt(v), suits });
          nat++;
          prevWild = false;
        } else {
          if (prevWild && !R.chain) {
            ok = false;
            break;
          }
          reqs.push(null);
          wild++;
          prevWild = true;
        }
      }
      if (!ok || nat < 2 || wild > W || wild && !R.runWild) continue;
      out.push({ kind: "esc", reqs });
    }
  }
  return out.sort((a, b) => a.reqs.filter((x) => !x).length - b.reqs.filter((x) => !x).length);
}
function findContract(cards, trios, escaleras, R = BASE_RULES) {
  const pool = makePool(cards);
  const tSpecs = trios ? trioSpecs(pool, R) : [];
  const eSpecs = escaleras ? escSpecs(pool, R) : [];
  const out = [];
  let budget = 2e4;
  const rec = (t, e, ti, ei) => {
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
function partialContract(cards, trios, escaleras, R = BASE_RULES) {
  const combos = [];
  for (let a = trios; a >= 0; a--) for (let b = escaleras; b >= 0; b--) combos.push([a, b]);
  combos.sort((x, y) => y[0] + y[1] - (x[0] + x[1]));
  for (const [a, b] of combos) if (a + b === 0 || findContract(cards, a, b, R)) return { trios: a, escaleras: b };
  return { trios: 0, escaleras: 0 };
}
function partitionExact(cards, trios, escaleras, R = BASE_RULES) {
  const pool = makePool(cards);
  const out = [];
  let budget = 6e4;
  const total = () => {
    let n = pool.jokers.length;
    for (const a of pool.byKey.values()) n += a.length;
    return n;
  };
  const firstNatural = () => {
    const keys = [...pool.byKey.keys()].filter((k) => pool.byKey.get(k).length).sort();
    const pick = keys.find((k) => !(R.wildAces && k.endsWith("1") && !k.endsWith("11"))) ?? keys[0];
    return pick ? pool.byKey.get(pick)[0] : null;
  };
  const rec = (t, e) => {
    if (--budget < 0) return false;
    const left = total();
    if (t === 0 && e === 0) return left === 0;
    if (left < t * R.trioMin + e * R.minRun) return false;
    const c = firstNatural();
    if (!c) return false;
    const W = wildCount(pool, R);
    if (t > 0) {
      const n = rankCount(pool, c.rank);
      for (let nat = Math.min(n, 12); nat >= 1; nat--) {
        for (let jok = R.trioWild ? Math.min(4, W) : 0; jok >= 0; jok--) {
          if (nat + jok < R.trioMin) continue;
          const reqs = [...Array(nat).fill({ rank: c.rank, suits: SUITS4 }), ...Array(jok).fill(null)];
          const taken = takeSpec(pool, { kind: "trio", reqs, first: c }, R);
          if (!taken) continue;
          out.push(taken);
          if (rec(t - 1, e)) return true;
          out.pop();
          giveBack(pool, taken);
        }
      }
    }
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
                const taken = takeSpec(pool, { kind: "esc", reqs: ordered, first: c }, R);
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
function escVariants(p, a, lo, hi, mustValue, R, W) {
  const res = [];
  const cur = [];
  const go = (v, jk, nat) => {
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
function planAttachAll(hand, melds, R = BASE_RULES) {
  const cur = melds.map((m) => ({ ...m }));
  const items = /* @__PURE__ */ new Map();
  let left = hand.slice().sort((a, b) => Number(isWild(a, R)) - Number(isWild(b, R)));
  let progressed = true;
  while (progressed && left.length) {
    progressed = false;
    for (let i = 0; i < left.length; i++) {
      const c = left[i];
      const k = cur.findIndex((m) => attachCard(m, c, R));
      if (k < 0) continue;
      cur[k] = attachCard(cur[k], c, R);
      items.set(cur[k].id, [...items.get(cur[k].id) ?? [], c.id]);
      left = left.filter((x) => x !== c);
      progressed = true;
      break;
    }
  }
  return { items: [...items.entries()].map(([meldId, cardIds]) => ({ meldId, cardIds })), left };
}

// ../../home/claude/continental/supabase/functions/_shared/engine/game.ts
function createGame(players, opts = {}) {
  const now = opts.now ?? Date.now();
  const state = {
    version: 0,
    seed: (opts.seed ?? Math.floor(Math.random() * 2 ** 31)) | 0,
    players: players.map((p) => ({
      id: p.id,
      name: p.name,
      isBot: !!p.isBot,
      hand: [],
      laidDown: false,
      score: 0,
      connected: true
    })),
    round: 1,
    dealerIndex: 0,
    turnIndex: 0,
    phase: "draw",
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
    mods: null
  };
  if (opts.frenetic) {
    let seed = state.seed ^ 1540483477;
    const rnd = () => {
      const [r, ns] = nextRandom(seed);
      seed = ns;
      return r;
    };
    state.mods = drawMods(players.length, rnd);
    const forced = MODS.find((m) => m.id === opts.forceMod);
    if (forced) state.mods = state.mods.map(() => forced.id);
  }
  startRound(state, now);
  return state;
}
function log(s, text, kind = "info", now = Date.now()) {
  s.log.push({ t: now, text, kind });
  if (s.log.length > 60) s.log.splice(0, s.log.length - 60);
}
var MAX_RESHUFFLES = 2;
var nameOf = (s, id) => s.players.find((p) => p.id === id)?.name ?? "?";
var idxOf = (s, id) => s.players.findIndex((p) => p.id === id);
var turnMs = (s) => currentMod(s) === "mechaCorta" ? MECHA_MS : s.turnTimeoutMs;
function roundDeck(s, handSize) {
  const mod = currentMod(s);
  const keep = (c) => {
    if (isJoker(c)) return mod !== "huelga";
    if (mod === "nocheNegra") return !isRed(c);
    if (mod === "sangreRoja") return isRed(c);
    if (mod === "barajaCorta") return c.rank <= 7;
    if (mod === "realeza") return c.rank >= 7;
    return true;
  };
  const full = buildDeck(s.decks).length;
  let k = s.decks;
  const sized = () => buildDeck(k).filter(keep);
  let deck = sized();
  const need = s.players.length * handSize + 12 + (mod === "mazoCorto" ? 20 : 0);
  while (deck.length < full && mod !== "huelga" && mod !== "mazoCorto" || deck.length < need) {
    k++;
    deck = sized();
  }
  if (mod === "lluviaAses") {
    for (let d = 0; d < k; d++) for (const su of SUITS) for (let i = 0; i < 2; i++) deck.push({ id: `${d}${su}1e${i}`, rank: 1, suit: su });
  }
  if (mod === "lluviaComodines") for (let i = 0; i < 10; i++) deck.push({ id: `xJ${i}`, rank: 0, suit: "X" });
  return deck;
}
function startRound(s, now) {
  const rule = ruleFor(s.round);
  const mod = currentMod(s);
  const handSize = rule.cards + (mod === "manoLlena" ? 3 : 0);
  const [deck, seed] = shuffle(roundDeck(s, handSize), s.seed);
  s.seed = seed;
  s.deck = deck;
  if (mod === "mazoCorto") s.deck.splice(0, 20);
  s.discard = [];
  s.melds = [];
  s.window = null;
  s.reshuffles = 0;
  s.puedoUsed = {};
  s.reveal = null;
  s.gifts = null;
  s.modSuit = null;
  s.golden = null;
  s.pileRun = 0;
  s.subTurn = 0;
  s.lastBreath = null;
  s.firstDown = null;
  s.extraPts = {};
  if (mod === "cartasDoradas") {
    const ids = s.deck.filter((c) => !isJoker(c)).map((c) => c.id);
    const gold = [];
    while (gold.length < 6 && ids.length) {
      const [r, ns] = nextRandom(s.seed);
      s.seed = ns;
      gold.push(ids.splice(Math.floor(r * ids.length), 1)[0]);
    }
    s.golden = gold;
  }
  if (mod === "paloMaldito") {
    const [r, ns] = nextRandom(s.seed);
    s.seed = ns;
    s.modSuit = SUITS[Math.floor(r * 4)];
  }
  for (const p of s.players) {
    p.hand = [];
    p.laidDown = false;
  }
  const n = s.players.length;
  for (let k = 0; k < handSize; k++) {
    for (let i = 1; i <= n; i++) s.players[(s.dealerIndex + i) % n].hand.push(s.deck.pop());
  }
  s.discard.push(s.deck.pop());
  s.discardLive = true;
  s.turnIndex = (s.dealerIndex + 1) % n;
  s.phase = "draw";
  s.lastDrawnId = null;
  s.turnDeadline = turnMs(s) ? now + turnMs(s) : null;
  log(s, `\u2014 Ronda ${s.round}: ${contractLabel(s.round, mod)} \xB7 ${handSize} cartas \u2014`, "info", now);
  const def = modDef(mod);
  if (def) {
    log(s, `${TAG_EMOJI[def.tag]} ${def.name}: ${def.desc}`, "info", now);
    if (mod === "paloMaldito" && s.modSuit) log(s, `Palo maldito: ${SUIT_NAME[s.modSuit]} ${SUIT_SYMBOL[s.modSuit]} (\xD73)`, "info", now);
  }
  if (mod === "regalo") {
    s.phase = "gift";
    s.gifts = {};
    s.turnDeadline = s.turnTimeoutMs ? now + Math.max(3e4, s.turnTimeoutMs) : null;
  }
}
function finishGifts(s, now) {
  const n = s.players.length;
  const gifts = s.gifts ?? {};
  const moving = s.players.map((p) => {
    const ids = gifts[p.id] ?? autoGift(p.hand);
    const set = new Set(ids);
    const cards = p.hand.filter((c) => set.has(c.id));
    p.hand = p.hand.filter((c) => !set.has(c.id));
    return cards;
  });
  s.players.forEach((_, i) => s.players[(i + 1) % n].hand.push(...moving[i]));
  s.gifts = null;
  s.phase = "draw";
  s.turnDeadline = turnMs(s) ? now + turnMs(s) : null;
  log(s, "\u{1F381} Regalos entregados: cada uno recibe 2 cartas de su izquierda.", "info", now);
}
var autoGift = (hand) => hand.filter((c) => !isJoker(c)).sort((a, b) => cardPoints(b) - cardPoints(a)).concat(hand.filter(isJoker)).slice(0, 2).map((c) => c.id);
function drawFromDeck(s) {
  if (!s.deck.length) {
    if (s.discard.length <= 1 || s.reshuffles >= MAX_RESHUFFLES || currentMod(s) === "mazoCorto") return null;
    s.reshuffles += 1;
    const top = s.discard.pop();
    const [d, seed] = shuffle(s.discard, s.seed);
    s.seed = seed;
    s.deck = d;
    s.discard = [top];
    log(s, "El mazo se agot\xF3: se baraja el pozo.", "info");
  }
  return s.deck.pop() ?? null;
}
function beginTurn(s, index, now, sameTurn = false) {
  s.turnIndex = index;
  s.phase = "draw";
  s.lastDrawnId = null;
  s.subTurn = sameTurn ? 1 : 0;
  s.turnDeadline = turnMs(s) ? now + turnMs(s) : null;
  if (!sameTurn && currentMod(s) === "todosAbajo" && s.firstDown === s.players[index].id) {
    const late = s.players.filter((p) => !p.laidDown);
    if (late.length) {
      s.extraPts = { ...s.extraPts ?? {} };
      for (const p of late) s.extraPts[p.id] = (s.extraPts[p.id] ?? 0) + 3;
      log(s, `\u23EC Todos abajo: +3 para ${late.map((p) => p.name).join(", ")}.`, "info", now);
    }
  }
}
function maybeExplode(s, now, events) {
  if (currentMod(s) !== "pozoExplosivo" || (s.pileRun ?? 0) < 6) return;
  const [d, seed] = shuffle([...s.deck, ...s.discard], s.seed);
  s.seed = seed;
  s.deck = d;
  s.discard = [];
  s.pileRun = 0;
  for (const p of s.players) {
    const c = s.deck.pop();
    if (c) p.hand.push(c);
  }
  const top = s.deck.pop();
  if (top) s.discard.push(top);
  s.discardLive = false;
  log(s, "\u{1F4A5} \xA1El pozo explota! Se baraja en el mazo y todos roban 1 carta.", "puedo", now);
  events.push("puedo");
}
function closeRound(s, closerId, bonus, now, events) {
  if (currentMod(s) === "ultimoSuspiro" && !s.lastBreath) {
    s.phase = "lastBreath";
    s.window = null;
    s.lastBreath = { closerId, bonus, done: [] };
    s.turnDeadline = now + LAST_BREATH_MS;
    log(s, `${nameOf(s, closerId)} cierra\u2026 \u{1F62E}\u200D\u{1F4A8} \xA1\xDAltimo suspiro! 10 s para meter cartas.`, "close", now);
    events.push("window");
    return;
  }
  endRound(s, closerId, bonus, now);
  events.push(s.phase === "gameOver" ? "gameOver" : "roundEnd");
}
function finishLastBreath(s, now, events) {
  const lb = s.lastBreath;
  s.lastBreath = null;
  endRound(s, lb.closerId, lb.bonus, now);
  events.push(s.phase === "gameOver" ? "gameOver" : "roundEnd");
}
var LAST_BREATH_MS = 1e4;
function endRound(s, closerId, bonus, now) {
  const rule = ruleFor(s.round);
  const mod = currentMod(s);
  const bonusPts = rule.bonus * (mod === "premioGordo" ? 2 : 1);
  const deltas = {};
  const gold = new Set(s.golden ?? []);
  for (const p of s.players) {
    let d = p.id === closerId ? bonus ? bonusPts : 0 : modHandPoints(p.hand, mod, s.modSuit);
    if (mod === "cartasDoradas") {
      if (p.id === closerId && s.melds.some((m) => m.ownerId === p.id && m.slots.some((sl) => gold.has(sl.card.id)))) d -= 10;
      d += 10 * p.hand.filter((c) => gold.has(c.id)).length;
    }
    if (mod === "pedirCaro") d += 5 * (s.puedoUsed?.[p.id] ?? 0);
    d += s.extraPts?.[p.id] ?? 0;
    deltas[p.id] = d;
    p.score += d;
  }
  s.results.push({ round: s.round, closerId, bonus, deltas });
  s.window = null;
  s.turnDeadline = null;
  if (closerId) {
    log(s, bonus ? `\xA1${nameOf(s, closerId)} cierra SIN descartar! (${bonusPts} pts)` : `${nameOf(s, closerId)} cierra la ronda.`, "close", now);
  } else {
    log(s, "Mazo agotado por \xFAltima vez: la ronda termina sin cierre y todos suman sus cartas.", "close", now);
  }
  s.phase = s.round >= TOTAL_ROUNDS ? "gameOver" : "roundEnd";
  if (s.phase === "gameOver") {
    const best = Math.min(...s.players.map((p) => p.score));
    const winners = s.players.filter((p) => p.score === best).map((p) => p.name);
    log(s, `\u{1F3C6} Gana ${winners.join(" y ")} con ${best} puntos`, "close", now);
  }
}
function resolveWindow(s, now, events) {
  const w = s.window;
  const n = s.players.length;
  const nextIdx = idxOf(s, w.nextId);
  const top = s.discard[s.discard.length - 1];
  s.window = null;
  if (!w.sameTurn && w.claims.includes(w.nextId) && top && top.id === w.card.id) {
    s.pileRun = 0;
    s.discard.pop();
    const p = s.players[nextIdx];
    p.hand.push(top);
    s.turnIndex = nextIdx;
    s.phase = "play";
    s.lastDrawnId = top.id;
    s.turnDeadline = turnMs(s) ? now + turnMs(s) : null;
    log(s, `${p.name} coge ${cardLabel(top)} del pozo.`, "draw", now);
    events.push("draw");
    return;
  }
  if (w.claims.length && top && top.id === w.card.id) {
    let winner = null;
    let best = -1;
    for (let k = 0; k < n; k++) {
      const p = s.players[(nextIdx + k) % n];
      if (!w.claims.includes(p.id)) continue;
      const bid = currentMod(s) === "subasta" ? w.bids?.[p.id] ?? 1 : 0;
      if (bid > best) {
        winner = p;
        best = bid;
      }
    }
    if (winner) {
      s.pileRun = 0;
      s.discard.pop();
      winner.hand.push(top);
      let pen = puedoPenalty(currentMod(s));
      if (currentMod(s) === "subasta") pen = best;
      if (currentMod(s) === "castigoAleatorio") {
        const [r, ns] = nextRandom(s.seed);
        s.seed = ns;
        pen = 1 + Math.floor(r * 3);
      }
      for (let k = 0; k < pen; k++) {
        const extra = drawFromDeck(s);
        if (extra) winner.hand.push(extra);
      }
      s.puedoUsed = { ...s.puedoUsed ?? {}, [winner.id]: (s.puedoUsed?.[winner.id] ?? 0) + 1 };
      log(s, `\xA1${winner.name} hizo \xA1PUEDO! (+${cardLabel(top)}${pen ? ` y ${pen} de castigo` : ", sin castigo"})`, "puedo", now);
      events.push("puedo");
    }
  }
  const taken = w.claims.length > 0;
  beginTurn(s, nextIdx, now, !!w.sameTurn);
  s.discardLive = !taken && !w.sameTurn;
}
var windowParticipants = (s, w) => s.players.filter((p) => p.id !== w.discarderId && p.id !== w.nextId).map((p) => p.id);
function advanceTime(s, now, events) {
  if (s.phase === "gift" && s.turnDeadline && now >= s.turnDeadline) {
    log(s, "Se acab\xF3 el tiempo de elegir regalo: se reparten autom\xE1ticamente.", "info", now);
    finishGifts(s, now);
    events.push("gift");
    return;
  }
  if (s.phase === "lastBreath" && s.turnDeadline && now >= s.turnDeadline) return finishLastBreath(s, now, events);
  if (s.phase === "window" && s.window && now >= s.window.deadline) resolveWindow(s, now, events);
  if ((s.phase === "draw" || s.phase === "play") && s.turnDeadline && now >= s.turnDeadline) {
    const p = s.players[s.turnIndex];
    log(s, `${p.name} agot\xF3 su tiempo: juego autom\xE1tico.`, "info", now);
    if (s.phase === "draw") {
      maybeExplode(s, now, events);
      const c = drawFromDeck(s);
      if (!c) return endRound(s, null, false, now);
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = "play";
    }
    const lowest = () => p.hand.filter((c) => !isJoker(c)).sort((a, b) => cardPoints(a) - cardPoints(b))[0];
    const card = (currentMod(s) === "mechaCorta" ? lowest() : void 0) ?? p.hand.find((c) => c.id === s.lastDrawnId) ?? p.hand[p.hand.length - 1];
    doDiscard(s, p, card, now, events);
  }
}
function doDiscard(s, p, card, now, events) {
  p.hand = p.hand.filter((c) => c.id !== card.id);
  s.discard.push(card);
  s.pileRun = (s.pileRun ?? 0) + 1;
  events.push("discard");
  log(s, `${p.name} descarta ${cardLabel(card)}.`, "discard", now);
  if (p.hand.length === 0) {
    closeRound(s, p.id, false, now, events);
    return;
  }
  const n = s.players.length;
  const sameTurn = currentMod(s) === "turnoDoble" && (s.subTurn ?? 0) === 0;
  const nextIdx = sameTurn ? idxOf(s, p.id) : (idxOf(s, p.id) + 1) % n;
  const nextId = s.players[nextIdx].id;
  if (windowParticipants(s, { discarderId: p.id, nextId }).length === 0 || currentMod(s) === "silencio") {
    beginTurn(s, nextIdx, now, sameTurn);
    s.discardLive = !sameTurn;
    return;
  }
  s.phase = "window";
  s.turnDeadline = null;
  s.discardLive = true;
  s.window = {
    discarderId: p.id,
    nextId,
    card,
    deadline: now + puedoWindowMs(currentMod(s)),
    durationMs: puedoWindowMs(currentMod(s)),
    claims: [],
    passes: [],
    ...sameTurn ? { sameTurn: true } : {},
    ...currentMod(s) === "subasta" ? { bids: {} } : {}
  };
  events.push("window");
}
function checkWindowComplete(s, now, events) {
  const w = s.window;
  if (!w.sameTurn && w.claims.includes(w.nextId)) return resolveWindow(s, now, events);
  const others = windowParticipants(s, w);
  const allAnswered = others.every((id) => w.claims.includes(id) || w.passes.includes(id));
  if (!allAnswered) return;
  const someoneClaimed = others.some((id) => w.claims.includes(id));
  if (!someoneClaimed || w.sameTurn || w.passes.includes(w.nextId)) resolveWindow(s, now, events);
}
function takeFromHand(p, ids) {
  const set = new Set(ids);
  if (set.size !== ids.length) return null;
  const cards = p.hand.filter((c) => set.has(c.id));
  return cards.length === ids.length ? cards : null;
}
function afterHandChange(s, p, now, events) {
  if (p.hand.length === 0) closeRound(s, p.id, true, now, events);
}
var blindadaBlocks = (s, p, remaining) => currentMod(s) === "mesaBlindada" && remaining > 1;
function applyAction(input, playerId, action, now = Date.now()) {
  const s = structuredClone(input);
  const events = [];
  const fail = (error) => ({ state: input, result: { ok: false, error } });
  const sig = (x) => `${x.phase}|${x.turnIndex}|${x.round}|${x.deck.length}|${x.discard.length}|${x.window?.deadline ?? 0}|${x.log[x.log.length - 1]?.t ?? 0}`;
  const before = sig(s);
  advanceTime(s, now, events);
  if (action.type === "tick" && sig(s) === before) return { state: input, result: { ok: true, noop: true, events } };
  const pIdx = idxOf(s, playerId);
  const p = s.players[pIdx];
  if (!p && action.type !== "tick") return fail("No est\xE1s en esta partida.");
  const myTurn = pIdx === s.turnIndex;
  const rule = ruleFor(s.round);
  const mod = currentMod(s);
  const R = rulesOf(s);
  if (s.phase === "gift" && action.type !== "gift" && action.type !== "tick") return fail("Primero elige las 2 cartas que vas a regalar.");
  if (s.phase === "lastBreath" && !["attach", "attachMany", "pass", "tick"].includes(action.type)) return fail("\xDAltimo suspiro: solo puedes meter cartas o pasar.");
  switch (action.type) {
    case "tick":
      break;
    case "drawDeck": {
      if (s.phase !== "draw" || !myTurn) return fail("No es momento de robar.");
      maybeExplode(s, now, events);
      const c = drawFromDeck(s);
      if (!c) {
        endRound(s, null, false, now);
        events.push("roundEnd");
        break;
      }
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = "play";
      s.discardLive = false;
      events.push("draw");
      if (mod === "mazoInvertido") {
        s.reveal = { card: c, playerId: p.id, at: now };
        log(s, `${p.name} roba del mazo: ${cardLabel(c)} (a la vista).`, "draw", now);
      } else log(s, `${p.name} roba del mazo.`, "draw", now);
      break;
    }
    case "drawDiscard": {
      if (s.phase === "window" && s.window && s.window.nextId === p.id) {
        if (s.window.sameTurn) return fail("No puedes coger tu propio descarte.");
        if (s.window.passes.includes(p.id)) return fail("Ya has pasado esta carta.");
        s.window.claims.push(p.id);
        checkWindowComplete(s, now, events);
        break;
      }
      if (s.phase !== "draw" || !myTurn) return fail("No es momento de robar.");
      if (!s.discardLive || !s.discard.length) return fail("La carta del pozo ya no est\xE1 disponible.");
      const c = s.discard.pop();
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = "play";
      s.discardLive = false;
      s.pileRun = 0;
      events.push("draw");
      log(s, `${p.name} coge ${cardLabel(c)} del pozo.`, "draw", now);
      break;
    }
    case "layDown": {
      if (s.phase !== "play" || !myTurn) return fail("Solo puedes bajar en tu turno, tras robar.");
      if (p.laidDown) return fail("Ya has bajado tu jugada en esta ronda.");
      const allIds = action.melds.flat();
      const attachIds = (action.attachments ?? []).flatMap((a) => a.cardIds);
      const cards = takeFromHand(p, [...allIds, ...attachIds]);
      if (!cards) return fail("Cartas no v\xE1lidas.");
      const byId = new Map(cards.map((c) => [c.id, c]));
      const newMelds = [];
      let trios = 0;
      let escs = 0;
      for (const group of action.melds) {
        const m = buildMeld(group.map((id) => byId.get(id)), R);
        if (!m) return fail("Alguna combinaci\xF3n no es v\xE1lida.");
        if (m.type === "trio") trios++;
        else escs++;
        newMelds.push({ ...m, id: `m${++s.meldCounter}`, ownerId: p.id });
      }
      const extraOk = mod === "bajadasExtra" && trios >= rule.trios && escs >= rule.escaleras || contractOptions(s.round, mod).some(([t, e]) => t === trios && e === escs);
      if (!extraOk) {
        return fail(`La jugada de esta ronda es${mod === "bajadasExtra" ? " como m\xEDnimo" : " exactamente"}: ${contractLabel(s.round, mod)}.`);
      }
      const melds = [...s.melds, ...newMelds];
      for (const a of action.attachments ?? []) {
        const i = melds.findIndex((m) => m.id === a.meldId);
        if (i < 0) return fail("Combinaci\xF3n de destino no encontrada.");
        const next = attachCards(melds[i], a.cardIds.map((id) => byId.get(id)), R);
        if (!next) return fail("Alguna carta no encaja donde quieres apoyarla.");
        melds[i] = next;
      }
      const remaining = p.hand.length - cards.length;
      if ((action.attachments ?? []).length && blindadaBlocks(s, p, remaining)) {
        return fail("Mesa blindada: solo puedes meter cartas cuando las colocas todas (menos 1 para descartar).");
      }
      if (allOrNothing(s) && remaining > 0) {
        return fail(`${s.round === TOTAL_ROUNDS ? "Ronda 7" : "Todo o nada"}: tienes que bajar TODAS tus cartas ligadas a la vez, sin que te sobre ninguna.`);
      }
      const used = new Set(cards.map((c) => c.id));
      p.hand = p.hand.filter((c) => !used.has(c.id));
      s.melds = melds;
      p.laidDown = true;
      if (!s.firstDown) s.firstDown = p.id;
      events.push("down");
      log(s, `${p.name} baja su jugada (${contractLabel(s.round, mod)}).`, "down", now);
      afterHandChange(s, p, now, events);
      break;
    }
    case "attach":
    case "attachMany": {
      const items = action.type === "attach" ? [{ meldId: action.meldId, cardIds: action.cardIds }] : action.items;
      const breath = s.phase === "lastBreath" && s.lastBreath;
      if (breath) {
        if (s.lastBreath.closerId === p.id) return fail("Ya has cerrado.");
        if (s.lastBreath.done.includes(p.id)) return fail("Ya has terminado.");
      } else {
        if (s.phase !== "play" || !myTurn) return fail("Solo puedes apoyar en tu turno.");
        if (!p.laidDown && mod !== "teLaMeto") return fail("Primero tienes que bajar tu jugada.");
      }
      const all = takeFromHand(p, items.flatMap((x) => x.cardIds));
      if (!all || !all.length) return fail("Cartas no v\xE1lidas.");
      if (!breath && blindadaBlocks(s, p, p.hand.length - all.length)) {
        return fail("Mesa blindada: solo puedes meter cartas cuando las colocas todas de golpe (menos 1 para descartar).");
      }
      const byId = new Map(all.map((c) => [c.id, c]));
      for (const it of items) {
        const i = s.melds.findIndex((m) => m.id === it.meldId);
        if (i < 0) return fail("Combinaci\xF3n no encontrada.");
        const next = attachCards(s.melds[i], it.cardIds.map((id) => byId.get(id)), R);
        if (!next) return fail("Esas cartas no encajan en esa combinaci\xF3n.");
        s.melds[i] = next;
      }
      const used = new Set(all.map((c) => c.id));
      p.hand = p.hand.filter((c) => !used.has(c.id));
      events.push("attach");
      log(s, `${p.name} apoya ${all.map(cardLabel).join(" ")} en la mesa.`, "down", now);
      if (breath) {
        if (!p.hand.length) s.lastBreath = { ...s.lastBreath, done: [...s.lastBreath.done, p.id] };
        if (s.players.every((x) => x.id === s.lastBreath.closerId || s.lastBreath.done.includes(x.id))) finishLastBreath(s, now, events);
        break;
      }
      afterHandChange(s, p, now, events);
      break;
    }
    case "swapJoker": {
      if (s.phase !== "play" || !myTurn) return fail("Solo puedes cambiar Jokers en tu turno.");
      if (!p.laidDown) return fail("Primero tienes que bajar tu jugada.");
      if (mod === "mesaBlindada") return fail("Mesa blindada: no se pueden cambiar Jokers.");
      const card = p.hand.find((c) => c.id === action.cardId);
      if (!card || isJoker(card)) return fail("Necesitas la carta natural exacta.");
      const i = s.melds.findIndex((m) => m.id === action.meldId);
      if (i < 0) return fail("Combinaci\xF3n no encontrada.");
      const r = swapJoker(s.melds[i], card, R);
      if (!r) return fail("Esa carta no sustituye a ning\xFAn Joker de esa escalera.");
      s.melds[i] = r.meld;
      p.hand = p.hand.filter((c) => c.id !== card.id);
      p.hand.push(r.joker);
      events.push("joker");
      log(s, `${p.name} rob\xF3 un Joker de la mesa con ${cardLabel(card)}.`, "joker", now);
      break;
    }
    case "discard": {
      if (s.phase !== "play" || !myTurn) return fail("Tienes que robar antes de descartar.");
      const card = p.hand.find((c) => c.id === action.cardId);
      if (!card) return fail("Carta no v\xE1lida.");
      doDiscard(s, p, card, now, events);
      break;
    }
    case "puedo": {
      if (s.phase !== "window" || !s.window) return fail("La ventana de \xA1PUEDO! est\xE1 cerrada.");
      const w = s.window;
      if (w.discarderId === p.id) return fail("No puedes coger tu propio descarte.");
      if (w.claims.includes(p.id) || w.passes.includes(p.id)) return fail("Ya has respondido.");
      if (w.nextId === p.id && w.sameTurn) return fail("No puedes coger tu propio descarte.");
      if (w.nextId === p.id) {
        w.claims.push(p.id);
        checkWindowComplete(s, now, events);
        break;
      }
      if (mod === "cupo" && (s.puedoUsed?.[p.id] ?? 0) >= PUEDO_QUOTA) return fail(`Cupo limitado: ya has cantado \xA1PUEDO! ${PUEDO_QUOTA} veces esta ronda.`);
      w.claims.push(p.id);
      if (mod === "subasta") {
        const bid = Math.max(1, Math.min(3, Math.round(action.bid ?? 1)));
        w.bids = { ...w.bids ?? {}, [p.id]: bid };
        log(s, `${p.name} puja ${bid} carta${bid > 1 ? "s" : ""} de castigo.`, "puedo", now);
      }
      if (p.id !== w.nextId) log(s, `${p.name} grita \xA1PUEDO!`, "puedo", now);
      checkWindowComplete(s, now, events);
      break;
    }
    case "pass": {
      if (s.phase === "lastBreath" && s.lastBreath) {
        if (s.lastBreath.closerId === p.id || s.lastBreath.done.includes(p.id)) return fail("Ya has terminado.");
        s.lastBreath = { ...s.lastBreath, done: [...s.lastBreath.done, p.id] };
        if (s.players.every((x) => x.id === s.lastBreath.closerId || s.lastBreath.done.includes(x.id))) finishLastBreath(s, now, events);
        break;
      }
      if (s.phase !== "window" || !s.window) return fail("La ventana de \xA1PUEDO! est\xE1 cerrada.");
      const w = s.window;
      if (w.discarderId === p.id) return fail("Es tu propio descarte.");
      if (w.claims.includes(p.id) || w.passes.includes(p.id)) return fail("Ya has respondido.");
      w.passes.push(p.id);
      checkWindowComplete(s, now, events);
      break;
    }
    case "gift": {
      if (s.phase !== "gift" || !s.gifts) return fail("No es momento de regalar.");
      if (s.gifts[p.id]) return fail("Ya has elegido tu regalo.");
      const ids = [...new Set(action.cardIds)];
      if (ids.length !== 2 || !takeFromHand(p, ids)) return fail("Elige exactamente 2 cartas de tu mano.");
      s.gifts = { ...s.gifts, [p.id]: ids };
      log(s, `\u{1F381} ${p.name} ha preparado su regalo.`, "info", now);
      if (s.players.every((x) => s.gifts[x.id])) {
        finishGifts(s, now);
        events.push("gift");
      }
      break;
    }
    case "nextRound": {
      if (s.phase !== "roundEnd") return fail("La ronda no ha terminado.");
      s.round += 1;
      s.dealerIndex = (s.dealerIndex + 1) % s.players.length;
      startRound(s, now);
      break;
    }
    default:
      return fail("Acci\xF3n desconocida.");
  }
  s.version += 1;
  s.updatedAt = now;
  return { state: s, result: { ok: true, events } };
}
function getView(s, playerId, now = Date.now()) {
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
      connected: p.connected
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
    turnTimeoutMs: s.phase === "gift" ? s.turnTimeoutMs ? Math.max(3e4, s.turnTimeoutMs) : null : turnMs(s),
    log: s.log.slice(-30),
    results: s.results,
    serverNow: now,
    decks: s.decks,
    frenetic: !!s.mods,
    mods: s.mods ? s.mods.slice(0, s.round) : [],
    mod: currentMod(s),
    modSuit: s.modSuit ?? null,
    gift: s.phase === "gift" && s.gifts ? { done: Object.keys(s.gifts), mine: s.gifts[playerId] ?? null } : null,
    deckTop: currentMod(s) === "mazoRevelado" && s.deck.length ? s.deck[s.deck.length - 1] : null,
    reveal: s.reveal ?? null,
    puedoLeft: currentMod(s) === "cupo" ? Math.max(0, PUEDO_QUOTA - (s.puedoUsed?.[playerId] ?? 0)) : null,
    golden: s.golden ?? [],
    pileRun: s.pileRun ?? 0,
    subTurn: s.subTurn ?? 0,
    lastBreath: s.lastBreath ? { closerId: s.lastBreath.closerId, done: s.lastBreath.done } : null,
    extraPts: Object.fromEntries(s.players.map((p) => [
      p.id,
      (s.extraPts?.[p.id] ?? 0) + (currentMod(s) === "pedirCaro" ? 5 * (s.puedoUsed?.[p.id] ?? 0) : 0)
    ]))
  };
}

// ../../home/claude/continental/supabase/functions/_shared/engine/ai.ts
var colorOf = (c) => c.suit === "H" || c.suit === "D" ? "R" : "B";
function runFamily(a, b, dist, R) {
  if (R.runMode === "suit") return a.suit === b.suit;
  if (R.runMode === "color") return colorOf(a) === colorOf(b);
  return colorOf(a) === colorOf(b) === (dist % 2 === 0);
}
function usefulness(card, hand, melds = [], laidDown = false, round = 1, R = BASE_RULES) {
  if (isJoker(card) || R.wildAces && card.rank === 1) return 100;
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
      const vals = card.rank === 1 ? [1, 14] : [card.rank];
      const ovals = o.rank === 1 ? [1, 14] : [o.rank];
      let best = 99;
      for (const a of vals) for (const b of ovals) best = Math.min(best, Math.abs(a - b));
      if (R.circular) best = Math.min(best, 13 - best);
      if (R.noAceRuns && (card.rank === 1 || o.rank === 1)) best = 99;
      if (best === 0 && o.suit === card.suit) u -= 0.5;
      else if (best <= 2 && runFamily(card, o, best, R)) u += (best === 1 ? 2 : 1) * escW;
    }
  }
  return u;
}
var ctxOf = (s) => ({ round: s.round, R: rulesOf(s), aon: allOrNothing(s), mod: currentMod(s) });
function findAnyContract(hand, round, mod, R) {
  for (const [t, e] of contractOptions(round, mod)) {
    const p = findContract(hand, t, e, R);
    if (p) return p;
  }
  return null;
}
function completesContract(hand, card, c) {
  if (c.aon) return !fullPlan(hand, c) && !!fullPlan([...hand, card], c);
  return !findAnyContract(hand, c.round, c.mod, c.R) && !!findAnyContract([...hand, card], c.round, c.mod, c.R);
}
function fullPlan(hand, c) {
  for (const [t, e] of contractOptions(c.round, c.mod)) {
    const p = partitionExact(hand, t, e, c.R);
    if (p) return p;
  }
  return null;
}
function candidateOuts(hand) {
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  const add = (suit, rank) => {
    if (rank < 1 || rank > 13) return;
    const k = `${suit}${rank}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ id: `out_${k}`, suit, rank });
  };
  for (const c of hand) {
    if (isJoker(c)) continue;
    for (const s of ["S", "H", "D", "C"]) add(s, c.rank);
    for (const d of [-2, -1, 1, 2]) add(c.suit, (c.rank - 1 + d + 13) % 13 + 1);
  }
  return out;
}
function potential(hand, round, R, mod = null) {
  const [rt, re] = contractOptions(round, mod)[0];
  const r = { ...ruleFor(round), trios: rt, escaleras: re };
  const p = partialContract(hand, r.trios, r.escaleras, R);
  const got = p.trios + p.escaleras;
  let score = got * 1e3;
  if (got === r.trios + r.escaleras) return score + 5e3;
  if (got === r.trios + r.escaleras - 1) {
    let outs = 0;
    for (const c of candidateOuts(hand)) if (findContract([...hand, c], r.trios, r.escaleras, R)) outs++;
    score += outs * 40;
  }
  for (const c of hand) score += usefulness(c, hand, [], false, round, R);
  return score;
}
function chooseDiscard(hand, melds, laidDown, round, R = BASE_RULES, aon = round >= TOTAL_ROUNDS, golden = []) {
  const naturals = hand.filter((c) => !isJoker(c) && !(R.wildAces && c.rank === 1));
  if (!naturals.length) return hand.find((c) => !isJoker(c)) ?? hand[0];
  if (!laidDown && !aon) {
    let best2 = naturals[0];
    let bestScore2 = -Infinity;
    for (const c of naturals) {
      const rest = hand.filter((x) => x.id !== c.id);
      const sc = potential(rest, round, R) + cardPoints(c) / 10 + (golden.includes(c.id) ? 1 : 0);
      if (sc > bestScore2) {
        bestScore2 = sc;
        best2 = c;
      }
    }
    return best2;
  }
  let best = naturals[0];
  let bestScore = Infinity;
  for (const c of naturals) {
    const sc = usefulness(c, hand, melds, laidDown, round, R) * 10 - cardPoints(c) / 5;
    if (sc < bestScore) {
      bestScore = sc;
      best = c;
    }
  }
  return best;
}
function wouldKeep(card, hand, s, laidDown) {
  if (isJoker(card)) return true;
  const c = ctxOf(s);
  return chooseDiscard([...hand, card], s.melds, laidDown, s.round, c.R, c.aon).id !== card.id;
}
function botAction(s, botId, rnd = Math.random) {
  const idx = s.players.findIndex((p) => p.id === botId);
  const me = s.players[idx];
  if (!me) return null;
  const hand = me.hand;
  const cx = ctxOf(s);
  const R = cx.R;
  const mod = currentMod(s);
  if (s.phase === "lastBreath" && s.lastBreath) {
    if (s.lastBreath.closerId === botId || s.lastBreath.done.includes(botId)) return null;
    const plan = planAttachAll(hand, s.melds, R);
    return plan.items.length ? { type: "attachMany", items: plan.items } : { type: "pass" };
  }
  if (s.phase === "gift") {
    if (!s.gifts || s.gifts[botId]) return null;
    const first = chooseDiscard(hand, s.melds, false, s.round, R, cx.aon);
    const rest = hand.filter((c) => c.id !== first.id);
    const second = chooseDiscard(rest, s.melds, false, s.round, R, cx.aon);
    return { type: "gift", cardIds: [first.id, second.id] };
  }
  if (s.phase === "window" && s.window) {
    const w = s.window;
    if (w.discarderId === botId || w.claims.includes(botId) || w.passes.includes(botId)) return null;
    const card = w.card;
    const isNext = w.nextId === botId;
    if (isNext) {
      if (isJoker(card)) return { type: "drawDiscard" };
      if (!wouldKeep(card, hand, s, me.laidDown)) return { type: "pass" };
      const u0 = usefulness(card, hand, s.melds, me.laidDown, s.round, R);
      return u0 >= 3 || !me.laidDown && completesContract(hand, card, cx) ? { type: "drawDiscard" } : { type: "pass" };
    }
    if (mod === "cupo" && (s.puedoUsed?.[botId] ?? 0) >= PUEDO_QUOTA) return { type: "pass" };
    const bid = (strong) => mod === "subasta" ? strong ? 2 + Math.floor(rnd() * 2) : 1 : void 0;
    if (isJoker(card)) return { type: "puedo", bid: bid(true) };
    if (!wouldKeep(card, hand, s, me.laidDown)) return { type: "pass" };
    const u = usefulness(card, hand, s.melds, me.laidDown, s.round, R);
    const completes = !me.laidDown && completesContract(hand, card, cx);
    const eager = mod === "barraLibre" ? 0.75 : mod === "puedoDoble" ? 0.12 : 0.35;
    if (completes && rnd() < (mod === "puedoDoble" ? 0.6 : 0.85)) return { type: "puedo", bid: bid(true) };
    if (mod === "pedirCaro" && !completes) return { type: "pass" };
    if (!me.laidDown && u >= (mod === "barraLibre" ? 3 : 6) && hand.length < 12 && rnd() < eager) return { type: "puedo", bid: bid(false) };
    return { type: "pass" };
  }
  if (idx !== s.turnIndex) return null;
  if (s.phase === "draw") {
    const top = s.discard[s.discard.length - 1];
    if (s.discardLive && top) {
      const u = usefulness(top, hand, s.melds, me.laidDown, s.round, R);
      if (wouldKeep(top, hand, s, me.laidDown) && (isJoker(top) || u >= 3 || !me.laidDown && completesContract(hand, top, cx))) {
        return { type: "drawDiscard" };
      }
    }
    return { type: "drawDeck" };
  }
  if (s.phase !== "play") return null;
  const rule = ruleFor(s.round);
  if (!me.laidDown) {
    const plan = cx.aon ? fullPlan(hand, cx) : findAnyContract(hand, s.round, mod, R);
    if (plan) {
      if (mod === "bajadasExtra") {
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
      return { type: "layDown", melds: plan };
    }
    if (mod === "teLaMeto") {
      for (const c of hand) {
        if (isJoker(c) || usefulness(c, hand, [], false, s.round, R) >= 2) continue;
        for (const m of s.melds) if (attachCard(m, c, R)) return { type: "attach", meldId: m.id, cardIds: [c.id] };
      }
    }
  } else if (mod === "mesaBlindada") {
    const plan = planAttachAll(hand, s.melds, R);
    if (plan.items.length && plan.left.length <= 1) return { type: "attachMany", items: plan.items };
  } else {
    for (const m of s.melds) {
      if (m.type !== "escalera") continue;
      for (const c of hand) if (findSwappableJoker(m, c, R) >= 0) return { type: "swapJoker", meldId: m.id, cardId: c.id };
    }
    const ordered = hand.slice().sort((a, b) => Number(isJoker(a)) - Number(isJoker(b)));
    for (const c of ordered) {
      for (const m of s.melds) if (attachCard(m, c, R)) return { type: "attach", meldId: m.id, cardIds: [c.id] };
    }
  }
  const d = chooseDiscard(hand, s.melds, me.laidDown, s.round, R, cx.aon, s.golden ?? []);
  return { type: "discard", cardId: d.id };
}
function runAbsentBots(input, absent, now, maxSteps = 60) {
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
      if (s.phase === "window" && s.window && s.window.nextId !== id) continue;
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

// ../../home/claude/continental/supabase/functions/game-action/index.ts
var cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
var json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
var ACTIONS = /* @__PURE__ */ new Set([
  "drawDeck",
  "drawDiscard",
  "layDown",
  "attach",
  "swapJoker",
  "discard",
  "puedo",
  "pass",
  "nextRound",
  "tick"
]);
var admin = createClient(Deno.env.get("SUPABASE_URL"), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), {
  auth: { persistSession: false, autoRefreshToken: false }
});
function allViews(state, now) {
  const views = {};
  for (const p of state.players) views[p.id] = getView(state, p.id, now);
  return views;
}
var ABSENT_AFTER_MS = 25e3;
async function absentPlayers(roomId, memberIds, caller, now) {
  const { data } = await admin.from("room_presence").select("user_id, last_seen").eq("room_id", roomId);
  const seen = new Map((data ?? []).map((r) => [r.user_id, Date.parse(r.last_seen)]));
  const out = /* @__PURE__ */ new Set();
  for (const id of memberIds) {
    if (id === caller) continue;
    const t = seen.get(id);
    if (!t || now - t > ABSENT_AFTER_MS) out.add(id);
  }
  return out;
}
async function commit(roomId, expected, state, status) {
  const { data, error } = await admin.rpc("commit_game", {
    p_room: roomId,
    p_expected: expected,
    p_state: state,
    p_views: allViews(state, state.updatedAt),
    p_status: status
  });
  if (error) throw error;
  return data === true;
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ ok: false, error: "M\xE9todo no permitido" }, 405);
  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !auth?.user) return json({ ok: false, error: "No autenticado" }, 401);
    const uid = auth.user.id;
    const body = await req.json().catch(() => null);
    const roomId = body?.roomId;
    const action = body?.action;
    if (!roomId || !action?.type) return json({ ok: false, error: "Petici\xF3n inv\xE1lida" }, 400);
    const { data: members, error: mErr } = await admin.from("room_players").select("user_id, nickname, seat").eq("room_id", roomId).order("seat");
    if (mErr) throw mErr;
    const members_ = members ?? [];
    if (!members_.some((m) => m.user_id === uid)) return json({ ok: false, error: "No perteneces a esta sala" }, 403);
    if (action.type === "start") {
      const { data: room, error: rErr } = await admin.from("rooms").select("host_id, status, turn_seconds, frenetic").eq("id", roomId).single();
      if (rErr) throw rErr;
      if (room.host_id !== uid) return json({ ok: false, error: "Solo el anfitri\xF3n puede iniciar" }, 403);
      if (room.status !== "lobby") return json({ ok: false, error: "La partida ya empez\xF3" }, 409);
      if (members_.length < MIN_PLAYERS) return json({ ok: false, error: "Hacen falta al menos 2 jugadores" }, 400);
      const state = createGame(
        members_.map((m) => ({ id: m.user_id, name: m.nickname })),
        { turnTimeoutMs: room.turn_seconds > 0 ? room.turn_seconds * 1e3 : null, now: Date.now(), frenetic: !!room.frenetic }
      );
      const ok = await commit(roomId, -1, state, "playing");
      if (!ok) return json({ ok: false, error: "La partida ya exist\xEDa" }, 409);
      return json({ ok: true, view: getView(state, uid) });
    }
    if (!ACTIONS.has(action.type)) return json({ ok: false, error: "Acci\xF3n desconocida" }, 400);
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data: row, error: gErr } = await admin.from("game_states").select("state, version").eq("room_id", roomId).single();
      if (gErr) throw gErr;
      const now = Date.now();
      const applied = applyAction(row.state, uid, action, now);
      const result = applied.result;
      if (!result.ok) return json({ ok: false, error: result.error });
      const absent = await absentPlayers(roomId, members_.map((m) => m.user_id), uid, now);
      const bots = runAbsentBots(applied.state, absent, now);
      if (result.noop && !bots.changed) return json({ ok: true, noop: true });
      const state = bots.changed ? { ...bots.state, version: row.state.version + 1, updatedAt: now } : applied.state;
      const status = state.phase === "gameOver" ? "finished" : null;
      if (await commit(roomId, row.version, state, status)) {
        return json({ ok: true, events: result.events, view: getView(state, uid, now) });
      }
      await new Promise((r) => setTimeout(r, 40 + Math.random() * 80));
    }
    return json({ ok: false, error: "Mucho tr\xE1fico en la mesa, reintenta" }, 409);
  } catch (e) {
    console.error(e);
    return json({ ok: false, error: e instanceof Error ? e.message : "Error interno" }, 500);
  }
});
