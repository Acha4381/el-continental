// @ts-nocheck
// ARCHIVO ÚNICO para pegar en Supabase → Edge Functions → Deploy a new function → Via Editor.
// Nombre de la función: game-action. Generado a partir de supabase/functions (motor incluido).


// supabase/functions/game-action/index.ts
import { createClient } from "npm:@supabase/supabase-js@2";

// supabase/functions/_shared/engine/cards.ts
var SUITS = ["S", "H", "D", "C"];
var SUIT_SYMBOL = { S: "\u2660", H: "\u2665", D: "\u2666", C: "\u2663", X: "\u2605" };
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
function cardLabel(c) {
  return isJoker(c) ? "Joker" : `${RANK_LABEL[c.rank]}${SUIT_SYMBOL[c.suit]}`;
}
function cardPoints(c) {
  if (isJoker(c)) return 50;
  if (c.rank === 1) return 20;
  if (c.rank >= 10) return 10;
  return c.rank;
}
var handPoints = (hand) => hand.reduce((s, c) => s + cardPoints(c), 0);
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

// supabase/functions/_shared/engine/rules.ts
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

// supabase/functions/_shared/engine/melds.ts
var MAX_RUN = 13;
function buildTrio(cards) {
  if (cards.length < 3) return null;
  const naturals = cards.filter((c) => !isJoker(c));
  const jokers = cards.filter(isJoker);
  if (naturals.length < 2) return null;
  const rank = naturals[0].rank;
  if (naturals.some((c) => c.rank !== rank)) return null;
  if (jokers.length > Math.floor(naturals.length / 2)) return null;
  return {
    type: "trio",
    rank,
    slots: [...naturals, ...jokers].map((card) => ({ card, value: rank }))
  };
}
function buildEscalera(cards) {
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
function tryRun(naturals, jokers, suit, aceHigh) {
  const withVal = naturals.map((c) => ({ card: c, value: c.rank === 1 && aceHigh ? 14 : c.rank })).sort((a, b) => a.value - b.value);
  for (let i = 1; i < withVal.length; i++) if (withVal[i].value === withVal[i - 1].value) return null;
  const slots = [];
  const jk = jokers.slice();
  for (let i = 0; i < withVal.length; i++) {
    if (i > 0) {
      const gap = withVal[i].value - withVal[i - 1].value - 1;
      if (gap > 1) return null;
      if (gap === 1) {
        const j = jk.shift();
        if (!j) return null;
        slots.push({ card: j, value: withVal[i].value - 1 });
      }
    }
    slots.push(withVal[i]);
  }
  if (jk.length > 2) return null;
  while (jk.length) {
    const hi = slots[slots.length - 1].value;
    const lo = slots[0].value;
    const j = jk.shift();
    if (hi + 1 <= 14 && !isJoker(slots[slots.length - 1].card)) slots.push({ card: j, value: hi + 1 });
    else if (lo - 1 >= 1 && !isJoker(slots[0].card)) slots.unshift({ card: j, value: lo - 1 });
    else return null;
  }
  if (slots.length < 4 || slots.length > MAX_RUN) return null;
  return { type: "escalera", suit, slots };
}
function buildMeld(cards) {
  return buildTrio(cards) ?? buildEscalera(cards);
}
function attachCard(meld, card) {
  if (meld.type === "trio") {
    const naturals = meld.slots.filter((s) => !isJoker(s.card)).length;
    const jokers = meld.slots.length - naturals;
    if (isJoker(card)) {
      if (jokers + 1 > Math.floor(naturals / 2)) return null;
      return { ...meld, slots: [...meld.slots, { card, value: meld.rank }] };
    }
    if (card.rank !== meld.rank) return null;
    return { ...meld, slots: [...meld.slots, { card, value: meld.rank }] };
  }
  if (meld.slots.length >= MAX_RUN) return null;
  const first = meld.slots[0];
  const last = meld.slots[meld.slots.length - 1];
  if (isJoker(card)) {
    if (last.value + 1 <= 14 && !isJoker(last.card)) return { ...meld, slots: [...meld.slots, { card, value: last.value + 1 }] };
    if (first.value - 1 >= 1 && !isJoker(first.card)) return { ...meld, slots: [{ card, value: first.value - 1 }, ...meld.slots] };
    return null;
  }
  if (card.suit !== meld.suit) return null;
  const vals = card.rank === 1 ? [1, 14] : [card.rank];
  for (const v of vals) {
    if (v === last.value + 1) return { ...meld, slots: [...meld.slots, { card, value: v }] };
    if (v === first.value - 1) return { ...meld, slots: [{ card, value: v }, ...meld.slots] };
  }
  return null;
}
function attachCards(meld, cards) {
  let cur = meld;
  let pending = cards.slice();
  while (pending.length) {
    let progressed = false;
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
function findSwappableJoker(meld, card) {
  if (meld.type !== "escalera" || isJoker(card) || card.suit !== meld.suit) return -1;
  return meld.slots.findIndex(
    (s) => isJoker(s.card) && (s.value === card.rank || card.rank === 1 && s.value === 14)
  );
}
function swapJoker(meld, card) {
  const idx = findSwappableJoker(meld, card);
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
var rankCount = (p, rank) => {
  let n = 0;
  for (const s of ["S", "H", "D", "C"]) n += p.byKey.get(`${s}${rank}`)?.length ?? 0;
  return n;
};
function takeRank(p, rank, n) {
  const out = [];
  for (const s of ["S", "H", "D", "C"]) {
    const arr = p.byKey.get(`${s}${rank}`);
    while (arr && arr.length && out.length < n) out.push(arr.pop());
  }
  if (out.length < n) {
    giveBack(p, out);
    return null;
  }
  return out;
}
function giveBack(p, cards) {
  for (const c of cards) {
    if (isJoker(c)) p.jokers.push(c);
    else p.byKey.get(`${c.suit}${c.rank}`).push(c);
  }
}
function trioSpecs(p) {
  const out = [];
  for (let r = 1; r <= 13; r++) {
    const n = rankCount(p, r);
    if (n >= 3) out.push({ kind: "trio", rank: r, nat: 3, jok: 0 });
    if (n >= 2) out.push({ kind: "trio", rank: r, nat: 2, jok: 1 });
  }
  return out.sort((a, b) => a.jok - b.jok);
}
function escSpecs(p, minLen = 4, maxLen = 4) {
  const out = [];
  const jokers = p.jokers.length;
  for (const suit of ["S", "H", "D", "C"]) {
    const has = (v) => (p.byKey.get(`${suit}${v === 14 ? 1 : v}`)?.length ?? 0) > 0;
    for (let len = minLen; len <= maxLen; len++) {
      for (let lo = 1; lo + len - 1 <= 14; lo++) {
        const values = [];
        let jk = 0;
        let ok = true;
        let nat = 0;
        for (let v = lo; v < lo + len; v++) {
          if (has(v)) {
            values.push(v);
            nat++;
          } else {
            if (values.length && values[values.length - 1] === null) {
              ok = false;
              break;
            }
            values.push(null);
            jk++;
          }
        }
        if (!ok || jk > jokers || nat < 2) continue;
        if (values.includes(1) && values.includes(14)) continue;
        out.push({ kind: "esc", suit, jok: jk, values });
      }
    }
  }
  return out.sort((a, b) => a.jok - b.jok);
}
function takeSpec(p, s) {
  if (p.jokers.length < s.jok) return null;
  let cards = [];
  if (s.kind === "trio") {
    const nat = takeRank(p, s.rank, s.nat);
    if (!nat) return null;
    cards = nat;
  } else {
    for (const v of s.values) {
      if (v === null) continue;
      const arr = p.byKey.get(`${s.suit}${v === 14 ? 1 : v}`);
      if (!arr || !arr.length) {
        giveBack(p, cards);
        return null;
      }
      cards.push(arr.pop());
    }
  }
  for (let i = 0; i < s.jok; i++) cards.push(p.jokers.pop());
  return cards;
}
function findContract(cards, trios, escaleras) {
  const pool = makePool(cards);
  const tSpecs = trioSpecs(pool);
  const eSpecs = escSpecs(pool);
  const out = [];
  let budget = 2e4;
  const rec = (t, e, ti, ei) => {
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
function partialContract(cards, trios, escaleras) {
  const combos = [];
  for (let a = trios; a >= 0; a--) for (let b = escaleras; b >= 0; b--) combos.push([a, b]);
  combos.sort((x, y) => y[0] + y[1] - (x[0] + x[1]));
  for (const [a, b] of combos) if (a + b === 0 || findContract(cards, a, b)) return { trios: a, escaleras: b };
  return { trios: 0, escaleras: 0 };
}
function partitionExact(cards, trios, escaleras) {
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
    return keys.length ? pool.byKey.get(keys[0])[0] : null;
  };
  const rec = (t, e) => {
    if (--budget < 0) return false;
    const left = total();
    if (t === 0 && e === 0) return left === 0;
    if (left < t * 3 + e * 4) return false;
    const c = firstNatural();
    if (!c) return false;
    if (t > 0) {
      const n = rankCount(pool, c.rank);
      for (let nat = Math.min(n, 12); nat >= 2; nat--) {
        for (let jok = Math.min(Math.floor(nat / 2), pool.jokers.length); jok >= 0; jok--) {
          if (nat + jok < 3) continue;
          const taken = takeSpec(pool, { kind: "trio", rank: c.rank, nat, jok });
          if (!taken) continue;
          out.push(taken);
          if (rec(t - 1, e)) return true;
          out.pop();
          giveBack(pool, taken);
        }
      }
    }
    if (e > 0) {
      const vals = c.rank === 1 ? [1, 14] : [c.rank];
      for (const v of vals) {
        for (let lo = Math.max(1, v - 12); lo <= v; lo++) {
          for (let hi = Math.max(v, lo + 3); hi <= Math.min(14, lo + 12); hi++) {
            if (lo === 1 && hi === 14) continue;
            const variants = escVariants(pool, c.suit, lo, hi, v);
            for (const values of variants) {
              const jok = values.filter((x) => x === null).length;
              const taken = takeSpec(pool, { kind: "esc", suit: c.suit, jok, values });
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
function escVariants(p, suit, lo, hi, mustValue) {
  const jokers = p.jokers.length;
  const res = [];
  const cur = [];
  const has = (v) => (p.byKey.get(`${suit}${v === 14 ? 1 : v}`)?.length ?? 0) > 0;
  const go = (v, jk) => {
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

// supabase/functions/_shared/engine/game.ts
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
    lastDrawnId: null
  };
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
function startRound(s, now) {
  const rule = ruleFor(s.round);
  const [deck, seed] = shuffle(buildDeck(s.decks), s.seed);
  s.seed = seed;
  s.deck = deck;
  s.discard = [];
  s.melds = [];
  s.window = null;
  s.reshuffles = 0;
  for (const p of s.players) {
    p.hand = [];
    p.laidDown = false;
  }
  const n = s.players.length;
  for (let k = 0; k < rule.cards; k++) {
    for (let i = 1; i <= n; i++) s.players[(s.dealerIndex + i) % n].hand.push(s.deck.pop());
  }
  s.discard.push(s.deck.pop());
  s.discardLive = true;
  s.turnIndex = (s.dealerIndex + 1) % n;
  s.phase = "draw";
  s.lastDrawnId = null;
  s.turnDeadline = s.turnTimeoutMs ? now + s.turnTimeoutMs : null;
  log(s, `\u2014 Ronda ${s.round}: ${rule.label} \xB7 ${rule.cards} cartas \u2014`, "info", now);
}
function drawFromDeck(s) {
  if (!s.deck.length) {
    if (s.discard.length <= 1 || s.reshuffles >= MAX_RESHUFFLES) return null;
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
function beginTurn(s, index, now) {
  s.turnIndex = index;
  s.phase = "draw";
  s.lastDrawnId = null;
  s.turnDeadline = s.turnTimeoutMs ? now + s.turnTimeoutMs : null;
}
function endRound(s, closerId, bonus, now) {
  const rule = ruleFor(s.round);
  const deltas = {};
  for (const p of s.players) {
    const d = p.id === closerId ? bonus ? rule.bonus : 0 : handPoints(p.hand);
    deltas[p.id] = d;
    p.score += d;
  }
  s.results.push({ round: s.round, closerId, bonus, deltas });
  s.window = null;
  s.turnDeadline = null;
  if (closerId) {
    log(s, bonus ? `\xA1${nameOf(s, closerId)} cierra SIN descartar! (${rule.bonus} pts)` : `${nameOf(s, closerId)} cierra la ronda.`, "close", now);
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
  if (w.claims.includes(w.nextId) && top && top.id === w.card.id) {
    s.discard.pop();
    const p = s.players[nextIdx];
    p.hand.push(top);
    s.turnIndex = nextIdx;
    s.phase = "play";
    s.lastDrawnId = top.id;
    s.turnDeadline = s.turnTimeoutMs ? now + s.turnTimeoutMs : null;
    log(s, `${p.name} coge ${cardLabel(top)} del pozo.`, "draw", now);
    events.push("draw");
    return;
  }
  if (w.claims.length && top && top.id === w.card.id) {
    let winner = null;
    for (let k = 0; k < n; k++) {
      const p = s.players[(nextIdx + k) % n];
      if (w.claims.includes(p.id)) {
        winner = p;
        break;
      }
    }
    if (winner) {
      s.discard.pop();
      winner.hand.push(top);
      const extra = drawFromDeck(s);
      if (extra) winner.hand.push(extra);
      log(s, `\xA1${winner.name} hizo \xA1PUEDO! (+${cardLabel(top)} y 1 de castigo)`, "puedo", now);
      events.push("puedo");
    }
  }
  const taken = w.claims.length > 0;
  beginTurn(s, nextIdx, now);
  s.discardLive = !taken;
}
var windowParticipants = (s, w) => s.players.filter((p) => p.id !== w.discarderId && p.id !== w.nextId).map((p) => p.id);
function advanceTime(s, now, events) {
  if (s.phase === "window" && s.window && now >= s.window.deadline) resolveWindow(s, now, events);
  if ((s.phase === "draw" || s.phase === "play") && s.turnDeadline && now >= s.turnDeadline) {
    const p = s.players[s.turnIndex];
    log(s, `${p.name} agot\xF3 su tiempo: juego autom\xE1tico.`, "info", now);
    if (s.phase === "draw") {
      const c = drawFromDeck(s);
      if (!c) return endRound(s, null, false, now);
      p.hand.push(c);
      s.lastDrawnId = c.id;
      s.phase = "play";
    }
    const card = p.hand.find((c) => c.id === s.lastDrawnId) ?? p.hand[p.hand.length - 1];
    doDiscard(s, p, card, now, events);
  }
}
function doDiscard(s, p, card, now, events) {
  p.hand = p.hand.filter((c) => c.id !== card.id);
  s.discard.push(card);
  events.push("discard");
  log(s, `${p.name} descarta ${cardLabel(card)}.`, "discard", now);
  if (p.hand.length === 0) {
    endRound(s, p.id, false, now);
    events.push(s.phase === "gameOver" ? "gameOver" : "roundEnd");
    return;
  }
  const n = s.players.length;
  const nextIdx = (idxOf(s, p.id) + 1) % n;
  const nextId = s.players[nextIdx].id;
  if (windowParticipants(s, { discarderId: p.id, nextId }).length === 0) {
    beginTurn(s, nextIdx, now);
    s.discardLive = true;
    return;
  }
  s.phase = "window";
  s.turnDeadline = null;
  s.discardLive = true;
  s.window = {
    discarderId: p.id,
    nextId,
    card,
    deadline: now + PUEDO_WINDOW_MS,
    claims: [],
    passes: []
  };
  events.push("window");
}
function checkWindowComplete(s, now, events) {
  const w = s.window;
  if (w.claims.includes(w.nextId)) return resolveWindow(s, now, events);
  const others = windowParticipants(s, w);
  if (others.every((id) => w.claims.includes(id) || w.passes.includes(id))) resolveWindow(s, now, events);
}
function takeFromHand(p, ids) {
  const set = new Set(ids);
  if (set.size !== ids.length) return null;
  const cards = p.hand.filter((c) => set.has(c.id));
  return cards.length === ids.length ? cards : null;
}
function afterHandChange(s, p, now, events) {
  if (p.hand.length === 0) {
    endRound(s, p.id, true, now);
    events.push(s.phase === "gameOver" ? "gameOver" : "roundEnd");
  }
}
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
  switch (action.type) {
    case "tick":
      break;
    case "drawDeck": {
      if (s.phase !== "draw" || !myTurn) return fail("No es momento de robar.");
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
      log(s, `${p.name} roba del mazo.`, "draw", now);
      break;
    }
    case "drawDiscard": {
      if (s.phase === "window" && s.window && s.window.nextId === p.id) {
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
        const m = buildMeld(group.map((id) => byId.get(id)));
        if (!m) return fail("Alguna combinaci\xF3n no es v\xE1lida.");
        if (m.type === "trio") trios++;
        else escs++;
        newMelds.push({ ...m, id: `m${++s.meldCounter}`, ownerId: p.id });
      }
      if (trios !== rule.trios || escs !== rule.escaleras) {
        return fail(`La jugada de esta ronda es exactamente: ${rule.label}.`);
      }
      const melds = [...s.melds, ...newMelds];
      for (const a of action.attachments ?? []) {
        const i = melds.findIndex((m) => m.id === a.meldId);
        if (i < 0) return fail("Combinaci\xF3n de destino no encontrada.");
        const next = attachCards(melds[i], a.cardIds.map((id) => byId.get(id)));
        if (!next) return fail("Alguna carta no encaja donde quieres apoyarla.");
        melds[i] = next;
      }
      const remaining = p.hand.length - cards.length;
      if (s.round === TOTAL_ROUNDS && remaining > 0) {
        return fail("Ronda 7: tienes que bajar TODAS tus cartas ligadas a la vez, sin que te sobre ninguna.");
      }
      const used = new Set(cards.map((c) => c.id));
      p.hand = p.hand.filter((c) => !used.has(c.id));
      s.melds = melds;
      p.laidDown = true;
      events.push("down");
      log(s, `${p.name} baja su jugada (${rule.label}).`, "down", now);
      afterHandChange(s, p, now, events);
      break;
    }
    case "attach": {
      if (s.phase !== "play" || !myTurn) return fail("Solo puedes apoyar en tu turno.");
      if (!p.laidDown) return fail("Primero tienes que bajar tu jugada.");
      const cards = takeFromHand(p, action.cardIds);
      if (!cards || !cards.length) return fail("Cartas no v\xE1lidas.");
      const i = s.melds.findIndex((m) => m.id === action.meldId);
      if (i < 0) return fail("Combinaci\xF3n no encontrada.");
      const next = attachCards(s.melds[i], cards);
      if (!next) return fail("Esas cartas no encajan en esa combinaci\xF3n.");
      s.melds[i] = next;
      const used = new Set(action.cardIds);
      p.hand = p.hand.filter((c) => !used.has(c.id));
      events.push("attach");
      log(s, `${p.name} apoya ${cards.map(cardLabel).join(" ")} en la mesa.`, "down", now);
      afterHandChange(s, p, now, events);
      break;
    }
    case "swapJoker": {
      if (s.phase !== "play" || !myTurn) return fail("Solo puedes cambiar Jokers en tu turno.");
      if (!p.laidDown) return fail("Primero tienes que bajar tu jugada.");
      const card = p.hand.find((c) => c.id === action.cardId);
      if (!card || isJoker(card)) return fail("Necesitas la carta natural exacta.");
      const i = s.melds.findIndex((m) => m.id === action.meldId);
      if (i < 0) return fail("Combinaci\xF3n no encontrada.");
      const r = swapJoker(s.melds[i], card);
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
      w.claims.push(p.id);
      if (p.id !== w.nextId) log(s, `${p.name} grita \xA1PUEDO!`, "puedo", now);
      checkWindowComplete(s, now, events);
      break;
    }
    case "pass": {
      if (s.phase !== "window" || !s.window) return fail("La ventana de \xA1PUEDO! est\xE1 cerrada.");
      const w = s.window;
      if (w.discarderId === p.id) return fail("Es tu propio descarte.");
      if (w.claims.includes(p.id) || w.passes.includes(p.id)) return fail("Ya has respondido.");
      w.passes.push(p.id);
      checkWindowComplete(s, now, events);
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
    log: s.log.slice(-30),
    results: s.results,
    serverNow: now,
    decks: s.decks
  };
}

// supabase/functions/_shared/engine/ai.ts
function usefulness(card, hand, melds = [], laidDown = false, round = 1) {
  if (isJoker(card)) return 100;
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
      const vals = card.rank === 1 ? [1, 14] : [card.rank];
      const ovals = o.rank === 1 ? [1, 14] : [o.rank];
      let best = 99;
      for (const a of vals) for (const b of ovals) best = Math.min(best, Math.abs(a - b));
      if (best === 1) u += 2 * escW;
      else if (best === 2) u += 1 * escW;
      else if (best === 0) u -= 0.5;
    }
  }
  return u;
}
function completesContract(hand, card, round) {
  const r = ruleFor(round);
  if (round === TOTAL_ROUNDS) return !round7Plan(hand) && !!round7Plan([...hand, card]);
  return !findContract(hand, r.trios, r.escaleras) && !!findContract([...hand, card], r.trios, r.escaleras);
}
function round7Plan(hand) {
  const r = ruleFor(TOTAL_ROUNDS);
  return partitionExact(hand, r.trios, r.escaleras);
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
function potential(hand, round) {
  const r = ruleFor(round);
  const p = partialContract(hand, r.trios, r.escaleras);
  const got = p.trios + p.escaleras;
  let score = got * 1e3;
  if (got === r.trios + r.escaleras) return score + 5e3;
  if (got === r.trios + r.escaleras - 1) {
    let outs = 0;
    for (const c of candidateOuts(hand)) if (findContract([...hand, c], r.trios, r.escaleras)) outs++;
    score += outs * 40;
  }
  for (const c of hand) score += usefulness(c, hand, [], false, round);
  return score;
}
function chooseDiscard(hand, melds, laidDown, round) {
  const naturals = hand.filter((c) => !isJoker(c));
  if (!naturals.length) return hand[0];
  if (!laidDown && round < TOTAL_ROUNDS) {
    let best2 = naturals[0];
    let bestScore2 = -Infinity;
    for (const c of naturals) {
      const rest = hand.filter((x) => x.id !== c.id);
      const sc = potential(rest, round) + cardPoints(c) / 10;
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
    const sc = usefulness(c, hand, melds, laidDown, round) * 10 - cardPoints(c) / 5;
    if (sc < bestScore) {
      bestScore = sc;
      best = c;
    }
  }
  return best;
}
function wouldKeep(card, hand, s, laidDown) {
  if (isJoker(card)) return true;
  return chooseDiscard([...hand, card], s.melds, laidDown, s.round).id !== card.id;
}
function botAction(s, botId, rnd = Math.random) {
  const idx = s.players.findIndex((p) => p.id === botId);
  const me = s.players[idx];
  if (!me) return null;
  const hand = me.hand;
  if (s.phase === "window" && s.window) {
    const w = s.window;
    if (w.discarderId === botId || w.claims.includes(botId) || w.passes.includes(botId)) return null;
    const card = w.card;
    const isNext = w.nextId === botId;
    if (isNext) {
      if (isJoker(card)) return { type: "drawDiscard" };
      if (!wouldKeep(card, hand, s, me.laidDown)) return null;
      const u0 = usefulness(card, hand, s.melds, me.laidDown, s.round);
      return u0 >= 3 || !me.laidDown && completesContract(hand, card, s.round) ? { type: "drawDiscard" } : null;
    }
    if (isJoker(card)) return { type: "puedo" };
    if (!wouldKeep(card, hand, s, me.laidDown)) return { type: "pass" };
    const u = usefulness(card, hand, s.melds, me.laidDown, s.round);
    const completes = !me.laidDown && completesContract(hand, card, s.round);
    if (completes && rnd() < 0.85) return { type: "puedo" };
    if (!me.laidDown && u >= 6 && hand.length < 12 && rnd() < 0.35) return { type: "puedo" };
    return { type: "pass" };
  }
  if (idx !== s.turnIndex) return null;
  if (s.phase === "draw") {
    const top = s.discard[s.discard.length - 1];
    if (s.discardLive && top) {
      const u = usefulness(top, hand, s.melds, me.laidDown, s.round);
      if (wouldKeep(top, hand, s, me.laidDown) && (isJoker(top) || u >= 3 || !me.laidDown && completesContract(hand, top, s.round))) {
        return { type: "drawDiscard" };
      }
    }
    return { type: "drawDeck" };
  }
  if (s.phase !== "play") return null;
  const rule = ruleFor(s.round);
  if (!me.laidDown) {
    const plan = s.round === TOTAL_ROUNDS ? round7Plan(hand) : findContract(hand, rule.trios, rule.escaleras);
    if (plan) return { type: "layDown", melds: plan };
  } else {
    for (const m of s.melds) {
      if (m.type !== "escalera") continue;
      for (const c of hand) if (findSwappableJoker(m, c) >= 0) return { type: "swapJoker", meldId: m.id, cardId: c.id };
    }
    const ordered = hand.slice().sort((a, b) => Number(isJoker(a)) - Number(isJoker(b)));
    for (const c of ordered) {
      for (const m of s.melds) if (attachCard(m, c)) return { type: "attach", meldId: m.id, cardIds: [c.id] };
    }
  }
  const d = chooseDiscard(hand, s.melds, me.laidDown, s.round);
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

// supabase/functions/game-action/index.ts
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
      const { data: room, error: rErr } = await admin.from("rooms").select("host_id, status, turn_seconds").eq("id", roomId).single();
      if (rErr) throw rErr;
      if (room.host_id !== uid) return json({ ok: false, error: "Solo el anfitri\xF3n puede iniciar" }, 403);
      if (room.status !== "lobby") return json({ ok: false, error: "La partida ya empez\xF3" }, 409);
      if (members_.length < MIN_PLAYERS) return json({ ok: false, error: "Hacen falta al menos 2 jugadores" }, 400);
      const state = createGame(
        members_.map((m) => ({ id: m.user_id, name: m.nickname })),
        { turnTimeoutMs: room.turn_seconds > 0 ? room.turn_seconds * 1e3 : null, now: Date.now() }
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
