import { AnimatePresence, motion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownWideNarrow, Layers, HelpCircle, Hand as HandIcon, Trash2, Shuffle, X, Wand2, Check } from 'lucide-react';
import {
  attachCards, buildMeld, findContract, findSwappableJoker, partitionExact, ruleFor, sortBySuit, sortByValue,
  TOTAL_ROUNDS, type Action, type Card, type Meld,
} from '@engine';
import type { GameController } from '../hooks/useGameController';
import { HUD } from '../components/HUD';
import { Hand } from '../components/Hand';
import { DeckAndDiscard, MesaArea, OpponentSeat, type LaySlot } from '../components/Table';
import { PuedoButton } from '../components/PuedoBar';
import { HelpModal, Modal, RoundEndModal } from '../components/Modals';
import { ArcadeButton } from '../components/ArcadeButton';
import { ShaderBackground } from '../components/ShaderBackground';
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
  const { view, send, clockOffset, online, busy } = ctrl;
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

  useEffect(() => {
    if (phase === 'window' && view?.window && view.window.discarderId !== view.meId) sfx.play('window');
  }, [phase, view?.window?.deadline]);

  // salir del modo "bajar jugada" si deja de ser mi fase de juego
  useEffect(() => {
    if (!(myTurn && phase === 'play') || me?.laidDown) setLaying(false);
  }, [myTurn, phase, me?.laidDown]);

  const template = useMemo<{ type: 'trio' | 'escalera'; label: string }[]>(() => [
    ...Array.from({ length: rule.trios }, (_, i) => ({ type: 'trio' as const, label: `TRÍO ${i + 1}` })),
    ...Array.from({ length: rule.escaleras }, (_, i) => ({ type: 'escalera' as const, label: `ESCALERA ${i + 1}` })),
  ], [rule.trios, rule.escaleras]);

  const handById = useMemo(() => new Map((view?.hand ?? []).map((c) => [c.id, c])), [view?.hand]);
  const inSlots = useMemo(() => new Set(laying ? slotIds.flat() : []), [laying, slotIds]);
  const handCards = order.map((id) => handById.get(id)).filter((c): c is Card => !!c && !inSlots.has(c.id));
  const selCards = [...selected].map((id) => handById.get(id)).filter((c): c is Card => !!c && !inSlots.has(c.id));
  const slots: LaySlot[] = template.map((t, i) => {
    const cards = (slotIds[i] ?? []).map((id) => handById.get(id)).filter((c): c is Card => !!c);
    const m = cards.length ? buildMeld(cards) : null;
    return { ...t, cards: m ? m.slots.map((s) => s.card) : cards };
  });
  const current = slots.findIndex((s) => s.cards.length === 0);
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
    setSlotIds(template.map(() => []));
    setLaying(true);
    sfx.play('attach');
  };

  const fillSlot = (i: number) => {
    const t = template[i];
    if (!t) return;
    if (selCards.length < (t.type === 'trio' ? 3 : 4)) {
      return toast(`Selecciona al menos ${t.type === 'trio' ? 3 : 4} cartas para ${t.label.toLowerCase()}`, 'info');
    }
    const m = buildMeld(selCards);
    if (!m || m.type !== t.type) {
      sfx.play('error');
      return toast(
        t.type === 'trio'
          ? 'No es un trío válido: mismo valor, y como mucho 1 Joker por cada 2 cartas normales'
          : 'No es una escalera válida: 4+ seguidas del mismo palo, sin 2 Jokers juntos',
        'error',
      );
    }
    setSlotIds((sl) => sl.map((g, k) => (k === i ? selCards.map((c) => c.id) : g)));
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
    const sug = view!.round === TOTAL_ROUNDS ? partitionExact(hand, rule.trios, rule.escaleras) : findContract(hand, rule.trios, rule.escaleras);
    if (!sug) {
      sfx.play('error');
      return toast(view!.round === TOTAL_ROUNDS ? 'Ronda 7: aún no tienes TODAS las cartas ligadas' : 'Todavía no tienes la jugada completa', 'error');
    }
    const groups = sug.map((g) => ({ ids: g, type: buildMeld(g.map((id) => handById.get(id)!))!.type }));
    const next = template.map((t) => {
      const k = groups.findIndex((g) => g.type === t.type);
      return k >= 0 ? groups.splice(k, 1)[0].ids : [];
    });
    setSlotIds(next);
    setSelected(new Set());
    sfx.play('attach');
  };

  const submitLay = async () => {
    if (view!.round === TOTAL_ROUNDS && handCards.length > 0) {
      sfx.play('error');
      return toast(`Ronda 7: te sobran ${handCards.length} carta(s). Hay que ligarlas TODAS en las escaleras`, 'error');
    }
    if (await run({ type: 'layDown', melds: slotIds })) {
      setLaying(false);
      setSelected(new Set());
    }
  };

  // ── Apoyar / cambiar Joker ──
  const applyToMeld = async (m: Meld, cards: Card[]): Promise<boolean> => {
    if (cards.length === 1 && findSwappableJoker(m, cards[0]) >= 0) return run({ type: 'swapJoker', meldId: m.id, cardId: cards[0].id });
    if (attachCards(m, cards)) return run({ type: 'attach', meldId: m.id, cardIds: cards.map((c) => c.id) });
    return false;
  };

  const onMeldClick = async (m: Meld) => {
    if (!selCards.length) return toast('Selecciona cartas de tu mano y luego toca la combinación', 'info');
    if (!myTurn || phase !== 'play') return toast('Solo en tu turno, después de robar', 'info');
    if (!me?.laidDown) return toast('Para meter cartas primero tienes que bajar tu jugada', 'error');
    if (await applyToMeld(m, selCards)) setSelected(new Set());
    else {
      sfx.play('error');
      toast('Esas cartas no encajan ahí', 'error');
    }
  };

  const attachAuto = async () => {
    if (!selCards.length) return toast('Selecciona las cartas que quieres meter (o la que sustituye a un Joker)', 'info');
    const melds = view!.melds;
    if (selCards.length === 1) {
      const m = melds.find((x) => findSwappableJoker(x, selCards[0]) >= 0);
      if (m) {
        if (await run({ type: 'swapJoker', meldId: m.id, cardId: selCards[0].id })) setSelected(new Set());
        return;
      }
    }
    const all = melds.find((x) => attachCards(x, selCards));
    if (all) {
      if (await run({ type: 'attach', meldId: all.id, cardIds: selCards.map((c) => c.id) })) setSelected(new Set());
      return;
    }
    let any = false;
    for (const c of selCards) {
      const m = melds.find((x) => attachCards(x, [c]));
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
  const turnLeft = view.turnDeadline ? view.turnDeadline - (nowTick + clockOffset) : null;
  const activeMeld = (m: Meld) =>
    selCards.length > 0 && myTurn && phase === 'play' && me.laidDown &&
    ((selCards.length === 1 && findSwappableJoker(m, selCards[0]) >= 0) || !!attachCards(m, selCards));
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

  const banner = laying
    ? current >= 0 ? `Selecciona las cartas de tu ${template[current].label} y pulsa CONFIRMAR` : '¡Todo listo! Pulsa BAJAR JUGADA'
    : phase === 'window' && view.window?.nextId === view.meId
      ? 'TE TOCA · Los demás pueden decir ¡PUEDO!… o toca el pozo para cogerla ya'
      : phase === 'draw'
      ? myTurn ? 'TU TURNO · Roba del mazo o del pozo' : `Turno de ${turnPlayer.name}`
      : phase === 'play'
        ? myTurn ? (me.laidDown ? 'Mete cartas o descarta' : 'Baja tu jugada o descarta') : `${turnPlayer.name} está jugando…`
        : '';
  const canPlay = myTurn && phase === 'play' && !busy;

  return (
    <div className="h-full flex">
      <ShaderBackground round={view.round} />
      <HUD view={view} online={online} onHelp={() => setHelp(true)} onLeave={() => setConfirmExit(true)} turnLeft={phase === 'draw' || phase === 'play' ? turnLeft : null} />

      <main className="flex-1 min-w-0 flex flex-col relative">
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
              <AnimatePresence mode="wait">
                {banner && (
                  <motion.div key={banner} initial={{ y: -8, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ opacity: 0 }}
                    className={`font-pixel text-[16px] px-3 py-1.5 rounded-md border-2 border-black/50 ${myTurn ? 'bg-[#f5c542] text-ink-900' : 'bg-black/50 text-white/85'}`}>
                    {banner}
                  </motion.div>
                )}
              </AnimatePresence>
              <div className="flex items-center gap-14">
                <DeckAndDiscard
                  view={view}
                  size={fit === 'normal' ? (view.players.length > 5 ? 'lg' : 'xl') : fit === 'compact' ? (view.players.length > 5 ? 'md' : 'lg') : 'md'}
                  canDraw={myTurn && phase === 'draw' && !busy}
                  canTakeDiscard={!busy && ((myTurn && phase === 'draw') || (phase === 'window' && view.window?.nextId === view.meId))}
                  onDrawDeck={() => run({ type: 'drawDeck' })}
                  onDrawDiscard={() => run({ type: 'drawDiscard' })}
                />
                <PuedoButton view={view} clockOffset={clockOffset} busy={busy} compact={fit !== 'normal'} onPuedo={() => void run({ type: 'puedo' })} onPass={() => void run({ type: 'pass' })} />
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
              title={laying ? `TU JUGADA · RONDA ${view.round}: ${rule.label.toUpperCase()}` : 'COMBINACIONES EN MESA'}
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
          size={fit === 'tight' ? 'md' : 'lg'}
        />

        {/* Botonera */}
        <div className={`flex justify-center items-center gap-4 px-4 flex-wrap ${fit === 'normal' ? 'pb-5' : 'pb-2'}`}>
          <ArcadeButton color="blue" size="md" onClick={sortValue}><ArrowDownWideNarrow size={15} />Ordenar valor</ArcadeButton>
          <ArcadeButton color="blue" size="md" onClick={sortSuit}><Shuffle size={15} />Ordenar palo</ArcadeButton>
          {laying ? (
            <>
              <ArcadeButton color="gray" size="md" onClick={() => setLaying(false)}><X size={15} />Cancelar</ArcadeButton>
              <ArcadeButton color="purple" size="md" onClick={autoFill} title="Rellena los huecos automáticamente con tus cartas"><Wand2 size={15} />Ayuda</ArcadeButton>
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
                <ArcadeButton color="green" size="lg" onClick={startLaying} disabled={!canPlay}><Layers size={16} />Bajar jugada</ArcadeButton>
              )}
              <ArcadeButton color="red" size="md" onClick={discard} disabled={!canPlay}><Trash2 size={15} />Descartar</ArcadeButton>
            </>
          )}
        </div>
      </main>

      <HelpModal open={help} onClose={() => setHelp(false)} />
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
  );
}
