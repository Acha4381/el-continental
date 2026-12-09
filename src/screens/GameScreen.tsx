import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, Layers, HelpCircle, Hand as HandIcon, Trash2, Shuffle, X, Wand2, Check, Gift, Plus } from 'lucide-react';
import {
  attachCards, buildMeld, buildTrio, contractLabel, contractOptions, freePieces, planAttachAll, findContract, findSwappableJoker, meldRules, partitionExact, ruleFor, sortBySuit, sortByValue,
  TOTAL_ROUNDS, type Action, type Card, type GameView, type Meld,
} from '@engine';
import { ModAnnouncement, RevealPop } from '../components/Frenetic';
import { GoldenCtx } from '../components/PlayingCard';
import type { GameController } from '../hooks/useGameController';
import { HUD } from '../components/HUD';
import { Hand } from '../components/Hand';
import { DeckAndDiscard, MesaArea, OpponentSeat, type LaySlot } from '../components/Table';
import { PuedoButton } from '../components/PuedoBar';
import { HelpModal, Modal, RoundEndModal } from '../components/Modals';
import { ArcadeButton } from '../components/ArcadeButton';
import { ShaderBackground } from '../components/ShaderBackground';
import { TableBackground, TableFrame } from '../components/TableBackground';
import { sfx, type SfxName } from '../lib/audio';

interface Props {
  ctrl: GameController;
  onExit: () => void;
  toast: (text: string, kind?: 'error' | 'info' | 'ok') => void;
  roomCode?: string;
}

/** 'normal' (monitor) · 'compact' (portátil) · 'tight' (pantallas muy bajas) */
function useScreenFit() {
  const calc = () => (window.innerHeight >= 900 ? 'normal' : window.innerHeight >= 740 ? 'compact' : 'tight') as 'normal' | 'compact' | 'tight';
  const [fit, setFit] = useState(calc);
  useEffect(() => {
    const on = () => setFit(calc());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return fit;
}

export function GameScreen({ ctrl, onExit, toast, roomCode }: Props) {
  const fit = useScreenFit();
  const { view: rawView, send, clockOffset, online, busy } = ctrl;
  // Online: cuando vence la ventana ¡PUEDO!, el jugador del turno puede actuar ya sin esperar a que
  // otro navegador avise al servidor (su propia acción la cierra) → una llamada menos por descarte.
  const [, forceTick] = useState(0);
  const wDeadline = rawView?.phase === 'window' ? rawView.window?.deadline ?? null : null;
  useEffect(() => {
    if (ctrl.mode !== 'online' || !wDeadline) return;
    const ms = wDeadline + LAZY_MARGIN - (Date.now() + clockOffset);
    if (ms <= 0) return;
    const t = setTimeout(() => forceTick((x) => x + 1), ms + 20);
    return () => clearTimeout(t);
  }, [ctrl.mode, wDeadline, clockOffset]);
  const view = useMemo(() => lazyResolve(rawView, ctrl.mode === 'online', clockOffset), [rawView, ctrl.mode, clockOffset, wDeadline && Date.now() + clockOffset > wDeadline + LAZY_MARGIN]);
  const [order, setOrder] = useState<string[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [laying, setLaying] = useState(false);
  const [slotIds, setSlotIds] = useState<string[][]>([]);
  const [newIds, setNewIds] = useState<Set<string>>(new Set());
  const [help, setHelp] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const prevHand = useRef<Set<string>>(new Set());
  const prevRound = useRef(0);

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // ── Orden local de la mano ──
  useEffect(() => {
    if (!view) return;
    const ids = view.hand.map((c) => c.id);
    const idSet = new Set(ids);
    const fresh = ids.filter((id) => !prevHand.current.has(id));
    setNewIds(new Set(fresh));
    if (view.round !== prevRound.current) {
      prevRound.current = view.round;
      setOrder(sortByValue(view.hand).map((c) => c.id));
    } else {
      setOrder((o) => [...o.filter((id) => idSet.has(id)), ...fresh.filter((id) => !o.includes(id))]);
    }
    setSelected((s) => new Set([...s].filter((id) => idSet.has(id))));
    setSlotIds((sl) => sl.map((g) => (g.every((id) => idSet.has(id)) ? g : [])));
    prevHand.current = idSet;
  }, [view?.hand, view?.round]);

  // ── Sonidos a partir del registro (igual en Solo y Online) ──
  const lastLogT = useRef<number>(Date.now());
  useEffect(() => {
    if (!view) return;
    const fresh = view.log.filter((l) => l.t > lastLogT.current);
    if (!fresh.length) return;
    lastLogT.current = Math.max(...fresh.map((l) => l.t));
    const l = fresh[fresh.length - 1];
    const map: Record<string, SfxName> = { draw: 'draw', discard: 'discard', puedo: 'puedo', joker: 'joker', close: view.phase === 'gameOver' ? 'win' : 'roundEnd' };
    const name: SfxName | undefined = l.kind === 'down' ? (l.text.includes('apoya') ? 'attach' : 'down') : map[l.kind ?? ''];
    if (name) sfx.play(name);
  }, [view?.log]);

  const phase = view?.phase;
  const meIdx = view ? view.players.findIndex((p) => p.id === view.meId) : -1;
  const me = view?.players[meIdx];
  const myTurn = !!view && meIdx === view.turnIndex && (phase === 'draw' || phase === 'play');
  const rule = ruleFor(view?.round ?? 1);
  const mod = view?.mod ?? null;
  const R = useMemo(() => meldRules(mod), [mod]);
  /** Ronda 7 o "Todo o nada": hay que ligar toda la mano */
  const aon = (view?.round ?? 1) >= TOTAL_ROUNDS || mod === 'todoNada';
  const canAttachNow = !!me?.laidDown || mod === 'teLaMeto';
  const [extraSlots, setExtraSlots] = useState(0);
  const goldSet = useMemo(() => new Set(view?.golden ?? []), [view?.golden]);
  // "Cartas giradas": al empezar cada turno propio, las 2 de los extremos se ven 2 s y luego
  // toda la mano queda bocabajo hasta los 5 s (hay que recordar dónde estaba cada carta).
  const [flipStage, setFlipStage] = useState<'none' | 'middle' | 'all'>('none');
  const flipTimers = useRef<number[]>([]);
  const turnKey = view && mod === 'cartasGiradas' && myTurn && phase === 'draw' ? `${view.round}-${view.turnIndex}-${view.subTurn ?? 0}` : null;
  const lastFlip = useRef<string | null>(null);
  useEffect(() => {
    if (!turnKey || lastFlip.current === turnKey) return;
    lastFlip.current = turnKey;
    flipTimers.current.forEach(clearTimeout);
    setFlipStage('middle');
    flipTimers.current = [
      window.setTimeout(() => setFlipStage('all'), 2000),
      window.setTimeout(() => setFlipStage('none'), 5000),
    ];
  }, [turnKey]);
  useEffect(() => {
    if (mod !== 'cartasGiradas') { flipTimers.current.forEach(clearTimeout); setFlipStage('none'); }
  }, [mod]);
  useEffect(() => () => flipTimers.current.forEach(clearTimeout), []);

  useEffect(() => {
    if (phase === 'window' && view?.window && view.window.discarderId !== view.meId) sfx.play('window');
  }, [phase, view?.window?.deadline]);

  // salir del modo "bajar jugada" si deja de ser mi fase de juego
  useEffect(() => {
    if (!(myTurn && phase === 'play') || me?.laidDown) setLaying(false);
  }, [myTurn, phase, me?.laidDown]);

  const trioName = R.trioMin === 4 ? 'CUARTETO' : 'TRÍO';
  const freeMode = mod === 'tuBola';
  const template = useMemo<{ type: 'trio' | 'escalera' | 'extra' | 'any'; label: string }[]>(() => freeMode
    ? Array.from({ length: freePieces(view?.round ?? 1) }, (_, i) => ({ type: 'any' as const, label: `COMBINACIÓN ${i + 1}` }))
    : [
      ...Array.from({ length: rule.trios }, (_, i) => ({ type: 'trio' as const, label: `${trioName} ${i + 1}` })),
      ...Array.from({ length: rule.escaleras }, (_, i) => ({ type: 'escalera' as const, label: `ESCALERA ${i + 1}` })),
      ...Array.from({ length: extraSlots }, (_, i) => ({ type: 'extra' as const, label: `EXTRA ${i + 1}` })),
    ], [rule.trios, rule.escaleras, extraSlots, trioName, freeMode, view?.round]);

  const handById = useMemo(() => new Map((view?.hand ?? []).map((c) => [c.id, c])), [view?.hand]);
  const inSlots = useMemo(() => new Set(laying ? slotIds.flat() : []), [laying, slotIds]);
  const handCards = order.map((id) => handById.get(id)).filter((c): c is Card => !!c && !inSlots.has(c.id));
  const selCards = [...selected].map((id) => handById.get(id)).filter((c): c is Card => !!c && !inSlots.has(c.id));
  const slots: LaySlot[] = template.map((t, i) => {
    const cards = (slotIds[i] ?? []).map((id) => handById.get(id)).filter((c): c is Card => !!c);
    const m = cards.length ? buildMeld(cards, R) : null;
    return { ...t, cards: m ? m.slots.map((s) => s.card) : cards };
  });
  const current = slots.findIndex((s) => s.cards.length === 0 && s.type !== 'extra');
  const currentAny = current >= 0 ? current : slots.findIndex((s) => s.cards.length === 0);
  const allFilled = laying && current === -1;

  const run = useCallback(
    async (a: Action) => {
      const r = await send(a);
      if (!r.ok) {
        sfx.play('error');
        toast(r.error ?? 'Acción no válida', 'error');
      }
      return r.ok;
    },
    [send, toast],
  );

  const toggle = (id: string) => {
    sfx.play('select');
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  const sortValue = () => setOrder(sortByValue(view!.hand).map((c) => c.id));
  const sortSuit = () => setOrder(sortBySuit(view!.hand).map((c) => c.id));

  // ── BAJAR JUGADA guiada: Trío 1 → Trío 2 → Escalera 1… ──
  const startLaying = () => {
    if (!myTurn || phase !== 'play') return toast('Roba primero: solo puedes bajar en tu turno', 'info');
    if (me?.laidDown) return toast('Ya has bajado tu jugada', 'info');
    setExtraSlots(0);
    setSlotIds(template.filter((t) => t.type !== 'extra').map(() => []));
    setLaying(true);
    sfx.play('attach');
  };

  const fillSlot = (i: number) => {
    const t = template[i];
    if (!t) return;
    const min = t.type === 'trio' ? R.trioMin : t.type === 'escalera' ? R.minRun : Math.min(R.trioMin, R.minRun);
    const anyType = t.type === 'extra' || t.type === 'any';
    if (selCards.length < min) {
      return toast(`Selecciona al menos ${min} cartas para ${t.label.toLowerCase()}`, 'info');
    }
    const m = t.type === 'escalera' ? buildMeld(selCards, { ...R, trioMin: 99 }) : buildMeld(selCards, R);
    if (!m || (!anyType && m.type !== t.type)) {
      sfx.play('error');
      const runTxt = R.runMode === 'color' ? 'del mismo color' : R.runMode === 'alt' ? 'alternando rojo y negro' : 'del mismo palo';
      return toast(
        t.type === 'trio'
          ? `No es un ${trioName.toLowerCase()} válido: ${R.trioMin}+ cartas del mismo valor${R.trioWild ? '' : ', sin comodines'}`
          : t.type === 'escalera'
            ? `No es una escalera válida: ${R.minRun}+ seguidas ${runTxt}${R.runWild ? (R.chain ? '' : ', sin 2 comodines juntos') : ', sin comodines'}`
            : 'No es un trío ni una escalera válidos',
        'error',
      );
    }
    setSlotIds((sl) => { const n = [...sl]; while (n.length <= i) n.push([]); n[i] = selCards.map((c) => c.id); return n; });
    setSelected(new Set());
    sfx.play('attach');
  };

  const addExtra = () => {
    if (!selCards.length) return toast('Selecciona las cartas de la combinación extra', 'info');
    if (!buildMeld(selCards, R)) {
      sfx.play('error');
      return toast('No es un trío ni una escalera válidos', 'error');
    }
    const i = template.length;
    setExtraSlots((n) => n + 1);
    setSlotIds((sl) => { const n = [...sl]; while (n.length <= i) n.push([]); n[i] = selCards.map((c) => c.id); return n; });
    setSelected(new Set());
    sfx.play('attach');
  };

  const onSlotClick = (i: number) => {
    if (selCards.length) return fillSlot(i);
    if ((slotIds[i] ?? []).length) {
      setSlotIds((sl) => sl.map((g, k) => (k === i ? [] : g))); // devolver a la mano
      sfx.play('click');
    }
  };

  const autoFill = () => {
    const hand = view!.hand;
    let sug: string[][] | null = null;
    for (const [t, e] of contractOptions(view!.round, mod)) {
      sug = aon ? partitionExact(hand, t, e, R) : findContract(hand, t, e, R);
      if (sug) break;
    }
    if (!sug) {
      sfx.play('error');
      return toast(aon ? 'Aún no tienes TODAS las cartas ligadas' : 'Todavía no tienes la jugada completa', 'error');
    }
    const groups = sug.map((g) => {
      const cards = g.map((id) => handById.get(id)!);
      // el buscador sabe qué pieza es; un trío de 3 Jokers+1 o una escalera corta podrían confundirse
      return { ids: g, type: (buildTrio(cards, R) ? 'trio' : 'escalera') as 'trio' | 'escalera' };
    });
    const next = template.filter((t) => t.type !== 'extra').map((t) => {
      const k = t.type === 'any' ? 0 : groups.findIndex((g) => g.type === t.type);
      return k >= 0 && groups[k] ? groups.splice(k, 1)[0].ids : [];
    });
    setExtraSlots(0);
    setSlotIds(next);
    setSelected(new Set());
    sfx.play('attach');
  };

  const submitLay = async () => {
    if (aon && handCards.length > 0) {
      sfx.play('error');
      return toast(`${mod === 'todoNada' ? 'Todo o nada' : 'Ronda 7'}: te sobran ${handCards.length} carta(s). Hay que ligarlas TODAS`, 'error');
    }
    if (await run({ type: 'layDown', melds: slotIds.filter((g) => g.length) })) {
      setLaying(false);
      setSelected(new Set());
    }
  };

  // ── Apoyar / cambiar Joker ──
  const applyToMeld = async (m: Meld, cards: Card[]): Promise<boolean> => {
    if (me?.laidDown && phase !== 'lastBreath' && cards.length === 1 && findSwappableJoker(m, cards[0], R) >= 0) return run({ type: 'swapJoker', meldId: m.id, cardId: cards[0].id });
    if (attachCards(m, cards, R)) return run({ type: 'attach', meldId: m.id, cardIds: cards.map((c) => c.id) });
    return false;
  };

  const onMeldClick = async (m: Meld) => {
    if (!selCards.length) return toast('Selecciona cartas de tu mano y luego toca la combinación', 'info');
    if (phase !== 'lastBreath') {
      if (!myTurn || phase !== 'play') return toast('Solo en tu turno, después de robar', 'info');
      if (!canAttachNow) return toast('Para meter cartas primero tienes que bajar tu jugada', 'error');
      if (mod === 'mesaBlindada') return attachAuto();
    }
    if (await applyToMeld(m, selCards)) setSelected(new Set());
    else {
      sfx.play('error');
      toast('Esas cartas no encajan ahí', 'error');
    }
  };

  const attachAuto = async () => {
    const melds = view!.melds;
    if (mod === 'mesaBlindada' && me?.laidDown) {
      const plan = planAttachAll(handCards, melds, R);
      if (!plan.items.length || plan.left.length > 1) {
        sfx.play('error');
        return toast(`Mesa blindada: aún no puedes colocarlas todas (te sobrarían ${plan.left.length})`, 'error');
      }
      if (await run({ type: 'attachMany', items: plan.items })) setSelected(new Set());
      return;
    }
    if (phase === 'lastBreath' && !selCards.length) {
      const plan = planAttachAll(handCards, melds, R);
      if (!plan.items.length) { sfx.play('error'); return toast('Ninguna de tus cartas encaja en la mesa', 'error'); }
      await run({ type: 'attachMany', items: plan.items });
      return;
    }
    if (!selCards.length) return toast('Selecciona las cartas que quieres meter (o la que sustituye a un Joker)', 'info');
    if (selCards.length === 1 && me?.laidDown && phase !== 'lastBreath') {
      const m = melds.find((x) => findSwappableJoker(x, selCards[0], R) >= 0);
      if (m) {
        if (await run({ type: 'swapJoker', meldId: m.id, cardId: selCards[0].id })) setSelected(new Set());
        return;
      }
    }
    const all = melds.find((x) => attachCards(x, selCards, R));
    if (all) {
      if (await run({ type: 'attach', meldId: all.id, cardIds: selCards.map((c) => c.id) })) setSelected(new Set());
      return;
    }
    let any = false;
    for (const c of selCards) {
      const m = melds.find((x) => attachCards(x, [c], R));
      if (m && (await run({ type: 'attach', meldId: m.id, cardIds: [c.id] }))) any = true;
    }
    if (any) setSelected(new Set());
    else {
      sfx.play('error');
      toast('Ninguna carta seleccionada encaja en la mesa', 'error');
    }
  };

  const discard = async () => {
    if (!myTurn || phase !== 'play') return toast(phase === 'draw' && myTurn ? 'Primero roba del mazo o del pozo' : 'No es tu turno', 'info');
    if (selCards.length !== 1) return toast('Selecciona exactamente 1 carta para descartar', 'info');
    if (await run({ type: 'discard', cardId: selCards[0].id })) setSelected(new Set());
  };

  // ── Rivales alrededor de la mesa. Se juega en sentido CONTRARIO a las agujas del reloj:
  //    el siguiente jugador se sienta a mi derecha, luego arriba (de derecha a izquierda) y por último a mi izquierda.
  const opponents = useMemo(() => {
    if (!view) return { left: [], top: [], right: [] } as Record<'left' | 'top' | 'right', number[]>;
    const n = view.players.length;
    const opp = Array.from({ length: n - 1 }, (_, k) => (meIdx + 1 + k) % n); // orden de juego desde mí
    const c = opp.length;
    const side = c <= 3 ? 0 : c <= 5 ? 1 : 2;
    return {
      right: opp.slice(0, side), // se pintan de abajo arriba (flex-col-reverse)
      top: opp.slice(side, c - side).reverse(), // de derecha a izquierda
      left: opp.slice(c - side), // de arriba abajo
    };
  }, [view?.players.length, meIdx]);

  if (!view || !me) {
    return (
      <div className="h-full grid place-items-center">
        <ShaderBackground round={1} />
        <div className="font-pixel text-[22px] animate-pulse chroma">Cargando mesa…</div>
      </div>
    );
  }

  const turnPlayer = view.players[view.turnIndex];
  const inBreath = phase === 'lastBreath' && !!view.lastBreath && view.lastBreath.closerId !== view.meId && !view.lastBreath.done.includes(view.meId);
  const closerName = view.lastBreath ? view.players.find((p) => p.id === view.lastBreath!.closerId)?.name : '';
  const turnLeft = view.turnDeadline ? view.turnDeadline - (nowTick + clockOffset) : null;
  const activeMeld = (m: Meld) =>
    selCards.length > 0 && ((myTurn && phase === 'play' && canAttachNow) || inBreath) &&
    ((me.laidDown && selCards.length === 1 && findSwappableJoker(m, selCards[0], R) >= 0) || !!attachCards(m, selCards, R));
  const seat = (i: number) => (
    <OpponentSeat
      key={view.players[i].id}
      player={view.players[i]}
      seat={i}
      isTurn={i === view.turnIndex && (phase === 'draw' || phase === 'play')}
      isDealer={i === view.dealerIndex}
      offline={!!online && !view.players[i].isBot && !online.has(view.players[i].id)}
      compact={view.players.length > 5 || fit === 'tight'}
      big={view.players.length <= 4 && fit === 'normal'}
      melds={view.melds.filter((m) => m.ownerId === view.players[i].id)}
      onMeldClick={onMeldClick}
      activeMeld={activeMeld}
    />
  );

  const giftTo = view.players[(meIdx + 1) % view.players.length];
  const myGiftDone = !!view.gift?.mine;
  const banner = phase === 'lastBreath'
    ? inBreath ? `ÚLTIMO SUSPIRO · ${closerName} ha cerrado: mete las cartas que puedas` : `Último suspiro: los demás meten sus últimas cartas…`
    : phase === 'gift'
    ? myGiftDone ? `Esperando a que los demás elijan su regalo (${view.gift?.done.length ?? 0}/${view.players.length})…` : `REGALO ENVENENADO · Elige 2 cartas para ${giftTo.name}`
    : laying
    ? current >= 0 ? `Selecciona las cartas de tu ${template[current].label} y pulsa CONFIRMAR` : mod === 'bajadasExtra' ? '¡Listo! Añade EXTRAS o pulsa BAJAR JUGADA' : '¡Todo listo! Pulsa BAJAR JUGADA'
    : phase === 'window' && view.window?.nextId === view.meId
      ? view.window.passes.includes(view.meId)
        ? 'Has pasado · esperando a los ¡PUEDO!…'
        : 'TE TOCA · Tienes prioridad sobre los ¡PUEDO!: coge la carta o pasa'
      : phase === 'draw'
      ? myTurn ? `TU TURNO${mod === 'turnoDoble' ? ` (${(view.subTurn ?? 0) + 1}/2)` : ''} · Roba del mazo o del pozo` : `Turno de ${turnPlayer.name}${mod === 'turnoDoble' ? ` (${(view.subTurn ?? 0) + 1}/2)` : ''}`
      : phase === 'play'
        ? myTurn ? (me.laidDown ? 'Mete cartas o descarta' : 'Baja tu jugada o descarta') : `${turnPlayer.name} está jugando…`
        : '';
  const canPlay = myTurn && phase === 'play' && !busy;

  return (
    <GoldenCtx.Provider value={goldSet}>
    <div className="h-full flex">
      <TableBackground round={view.round} />
      <HUD view={view} online={online} onHelp={() => setHelp(true)} onLeave={() => setConfirmExit(true)} turnLeft={phase === 'draw' || phase === 'play' ? turnLeft : null} />

      <main className="flex-1 min-w-0 flex flex-col relative">
        <TableFrame />
        {roomCode && <div className="absolute top-3 left-3 font-pixel text-[12px] text-white/50 z-10">SALA {roomCode}</div>}
        <button onClick={() => setHelp(true)} className="absolute top-3 right-3 z-20 panel w-10 h-10 grid place-items-center hover:bg-white/10" title="Guía rápida">
          <HelpCircle size={20} />
        </button>

        {/* Mesa: rivales arriba/lados, mazo + pozo + ¡PUEDO! en el centro, mis combinaciones delante de mí */}
        <div className="flex-1 min-h-0 flex gap-2 px-3 pt-3">
          <div className="flex flex-col justify-center gap-4 w-[250px] shrink-0 empty:hidden">{opponents.left.map(seat)}</div>
          <div className="flex-1 min-w-0 flex flex-col items-center">
            <div className="flex flex-wrap justify-evenly items-start gap-4 w-full pr-12">{opponents.top.map(seat)}</div>
            <div className={`flex-1 min-h-0 flex flex-col items-center justify-center ${fit === 'normal' ? 'gap-3 py-2' : 'gap-1.5 py-1'}`}>
              <div className="flex items-center gap-3">
              {turnLeft !== null && (phase === 'draw' || phase === 'play' || phase === 'lastBreath') && (
                <TurnClock left={turnLeft} total={view.turnTimeoutMs ?? 0} mine={myTurn} compact={fit !== 'normal'} />
              )}
              <AnimatePresence mode="wait">
                {banner && (
                  <motion.div key={banner} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
                    className={`font-pixel text-[16px] px-3 py-1.5 rounded-md border-2 border-black/50 ${myTurn ? 'bg-[#f5c542] text-ink-900' : 'bg-black/50 text-white/85'}`}>
                    {banner}
                  </motion.div>
                )}
              </AnimatePresence>
              </div>
              <div className="flex items-center gap-14">
                <DeckAndDiscard
                  view={view}
                  size={fit === 'normal' ? (view.players.length > 5 ? 'lg' : 'xl') : fit === 'compact' ? (view.players.length > 5 ? 'md' : 'lg') : 'md'}
                  canDraw={myTurn && phase === 'draw' && !busy}
                  canTakeDiscard={!busy && ((myTurn && phase === 'draw') || (phase === 'window' && view.window?.nextId === view.meId && !view.window.passes.includes(view.meId)))}
                  onDrawDeck={() => run({ type: 'drawDeck' })}
                  onDrawDiscard={() => run({ type: 'drawDiscard' })}
                />
                <PuedoButton view={view} clockOffset={clockOffset} busy={busy} compact={fit !== 'normal'} onPuedo={(bid) => void run(view.window?.nextId === view.meId && !view.window.sameTurn ? { type: 'drawDiscard' } : { type: 'puedo', bid })} onPass={() => void run({ type: 'pass' })} />
              </div>
            </div>
            <MesaArea
              view={view}
              laying={laying}
              slots={slots}
              current={current}
              onSlotClick={onSlotClick}
              onMeldClick={onMeldClick}
              activeMeld={activeMeld}
              compact={fit !== 'normal'}
              title={laying ? `TU JUGADA · RONDA ${view.round}: ${contractLabel(view.round, mod).toUpperCase()}` : 'COMBINACIONES EN MESA'}
            />
          </div>
          <div className="flex flex-col-reverse justify-center gap-4 w-[250px] shrink-0 empty:hidden">{opponents.right.map(seat)}</div>
        </div>

        {/* Mano */}
        <Hand
          cards={handCards}
          onReorder={(ids) => setOrder((o) => [...ids, ...o.filter((id) => !ids.includes(id))])}
          selected={selected}
          onToggle={toggle}
          newIds={newIds}
          hideMode={flipStage}
          size={fit === 'tight' ? 'md' : 'lg'}
        />

        {/* Botonera */}
        <div className={`flex justify-center items-center gap-4 px-4 flex-wrap ${fit === 'normal' ? 'pb-5' : 'pb-2'}`}>
          <ArcadeButton color="blue" size="md" onClick={sortValue}><ArrowDownWideNarrow size={15} />Ordenar valor</ArcadeButton>
          <ArcadeButton color="blue" size="md" onClick={sortSuit}><Shuffle size={15} />Ordenar palo</ArcadeButton>
          {phase === 'lastBreath' ? (
            <>
              <ArcadeButton color="green" size="lg" onClick={attachAuto} disabled={!inBreath || busy}><HandIcon size={16} />{selCards.length ? 'Meter cartas' : 'Meter todas'}</ArcadeButton>
              <ArcadeButton color="gray" size="md" onClick={() => void run({ type: 'pass' })} disabled={!inBreath || busy}><Check size={15} />Listo</ArcadeButton>
            </>
          ) : phase === 'gift' ? (
            <ArcadeButton color="purple" size="lg" disabled={myGiftDone || selCards.length !== 2 || busy}
              onClick={async () => { if (await run({ type: 'gift', cardIds: selCards.map((c) => c.id) })) setSelected(new Set()); }}>
              <Gift size={16} />{myGiftDone ? 'Regalo preparado' : `Regalar ${selCards.length}/2`}
            </ArcadeButton>
          ) : laying ? (
            <>
              <ArcadeButton color="gray" size="md" onClick={() => setLaying(false)}><X size={15} />Cancelar</ArcadeButton>
              <ArcadeButton color="purple" size="md" onClick={autoFill} title="Rellena los huecos automáticamente con tus cartas"><Wand2 size={15} />Ayuda</ArcadeButton>
              {allFilled && mod === 'bajadasExtra' && (
                <ArcadeButton color="blue" size="md" onClick={addExtra} title="Bajadas extra: añade otro trío o escalera">
                  <Plus size={15} />Extra
                </ArcadeButton>
              )}
              {allFilled ? (
                <ArcadeButton color="green" size="lg" className="animate-pulseglow" onClick={submitLay} disabled={busy}><Layers size={16} />¡Bajar jugada!</ArcadeButton>
              ) : (
                <ArcadeButton color="green" size="lg" onClick={() => fillSlot(current)} disabled={!selCards.length}>
                  <Check size={16} />Confirmar {template[current]?.label.toLowerCase()}
                </ArcadeButton>
              )}
            </>
          ) : (
            <>
              {me.laidDown ? (
                <ArcadeButton color="green" size="lg" onClick={attachAuto} disabled={!canPlay}><HandIcon size={16} />Meter cartas</ArcadeButton>
              ) : (
                <>
                  <ArcadeButton color="green" size="lg" onClick={startLaying} disabled={!canPlay}><Layers size={16} />Bajar jugada</ArcadeButton>
                  {mod === 'teLaMeto' && (
                    <ArcadeButton color="purple" size="md" onClick={attachAuto} disabled={!canPlay}><HandIcon size={15} />Meter cartas</ArcadeButton>
                  )}
                </>
              )}
              <ArcadeButton color="red" size="md" onClick={discard} disabled={!canPlay}><Trash2 size={15} />Descartar</ArcadeButton>
            </>
          )}
        </div>
      </main>

      <HelpModal open={help} onClose={() => setHelp(false)} />
      <ModAnnouncement view={view} />
      <RevealPop view={view} />
      <RoundEndModal view={view} onNext={() => void send({ type: 'nextRound' })} onExit={onExit} />
      <Modal open={confirmExit} onClose={() => setConfirmExit(false)}>
        <div className="flex flex-col items-center gap-4 text-center">
          <h2 className="font-pixel text-[22px] chroma">¿Salir de la partida?</h2>
          <p className="text-[16px] text-white/70">
            {ctrl.mode === 'online' ? 'Si sales, tus turnos se jugarán automáticamente al agotar el tiempo. Podrás volver con el código de sala.' : 'Se perderá la partida contra la IA.'}
          </p>
          <div className="flex gap-3">
            <ArcadeButton color="gray" onClick={() => setConfirmExit(false)}>Seguir jugando</ArcadeButton>
            <ArcadeButton color="red" onClick={onExit}>Salir</ArcadeButton>
          </div>
        </div>
      </Modal>
    </div>
    </GoldenCtx.Provider>
  );
}

/** Reloj grande del turno: se calcula en cada navegador, no gasta llamadas al servidor. */
function TurnClock({ left, total, mine, compact }: { left: number; total: number; mine: boolean; compact?: boolean }) {
  const secs = Math.max(0, Math.ceil(left / 1000));
  const pct = total > 0 ? Math.max(0, Math.min(1, left / total)) : 0;
  const danger = secs <= 10;
  const size = compact ? 54 : 66;
  const r = size / 2 - 5;
  const circ = 2 * Math.PI * r;
  const color = danger ? '#ff4d4d' : secs <= 20 ? '#f5c542' : '#5ee08a';
  return (
    <motion.div
      animate={danger && mine ? { scale: [1, 1.12, 1] } : { scale: 1 }}
      transition={danger && mine ? { repeat: Infinity, duration: 0.9 } : undefined}
      className="relative grid place-items-center shrink-0"
      style={{ width: size, height: size }}
      title={mine ? 'Tiempo de tu turno' : 'Tiempo del turno'}
    >
      <svg width={size} height={size} className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="rgba(0,0,0,.6)" stroke="rgba(255,255,255,.15)" strokeWidth={6} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={6} strokeLinecap="round"
          strokeDasharray={circ} strokeDashoffset={circ * (1 - pct)} style={{ transition: 'stroke-dashoffset .25s linear, stroke .3s' }} />
      </svg>
      <span className={`relative font-pixel leading-none ${compact ? 'text-[22px]' : 'text-[28px]'}`} style={{ color, textShadow: '0 2px 0 #000' }}>{secs}</span>
    </motion.div>
  );
}

const LAZY_MARGIN = 400;

/** Vista local tras vencer la ventana: si me toca a mí, paso a "robar" sin esperar al servidor. */
function lazyResolve(v: GameView | null, online: boolean, offset: number): GameView | null {
  if (!v || !online || v.phase !== 'window' || !v.window) return v;
  const w = v.window;
  if (Date.now() + offset <= w.deadline + LAZY_MARGIN) return v;
  const meNext = w.sameTurn ? w.discarderId === v.meId : w.nextId === v.meId;
  if (!meNext) return v;
  const meIdx = v.players.findIndex((p) => p.id === v.meId);
  const claimed = w.claims.length > 0;
  return { ...v, phase: 'draw', turnIndex: meIdx, window: null, discardLive: !claimed && !w.sameTurn, turnDeadline: null };
}
