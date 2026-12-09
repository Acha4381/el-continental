import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';
import { Check, Crown, WifiOff, Bot } from 'lucide-react';
import type { Card, GameView, Meld, PublicPlayer } from '@engine';
import { PixelIcon } from './PixelIcon';
import { PlayingCard, CARD_DIM, type CardSize } from './PlayingCard';

// ── Combinación bajada (clicable para apoyar / cambiar Joker) ───────
export function MeldView({
  meld, size = 'sm', onClick, active, label,
}: { meld: Meld; size?: CardSize; onClick?: () => void; active?: boolean; label?: string }) {
  const d = CARD_DIM[size];
  const overlap = Math.round(d.w * 0.42);
  return (
    <motion.div
      layout
      initial={{ scale: 0.6, opacity: 0, y: 30 }}
      animate={{ scale: 1, opacity: 1, y: 0 }}
      whileHover={onClick ? { y: -4 } : undefined}
      onClick={onClick}
      className={[
        'relative rounded-lg px-1.5 pt-3.5 pb-1.5 border-2 transition-colors',
        onClick ? 'cursor-pointer' : '',
        active ? 'border-[#5ed2ff] bg-[#5ed2ff]/15 animate-pulseglow' : 'border-white/10 bg-black/25 hover:border-white/30',
      ].join(' ')}
      title={meld.type === 'trio' ? 'Trío' : 'Escalera'}
    >
      <span className="absolute -top-0.5 left-1.5 font-pixel text-[11px] text-white/60 tracking-wider">
        {label ?? (meld.type === 'trio' ? 'TRÍO' : 'ESCALERA')}
      </span>
      <div className="flex">
        {meld.slots.map((s, i) => (
          <div key={s.card.id} style={{ marginLeft: i === 0 ? 0 : -overlap, zIndex: i }}>
            <PlayingCard card={s.card} size={size} tilt={false} asValue={s.card.suit === 'X' && meld.type === 'escalera' ? s.value : undefined} />
          </div>
        ))}
      </div>
    </motion.div>
  );
}

/** Jugada de un rival: pequeña en la mesa, se amplía al pasar el ratón o al hacer clic. */
function ZoomMeld({ meld, size, onClick, active }: { meld: Meld; size: CardSize; onClick: () => void; active: boolean }) {
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const big = hover || pinned;
  return (
    <div
      className="relative"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => { setHover(false); setPinned(false); }}
    >
      <MeldView meld={meld} size={size} onClick={() => { if (active) onClick(); else setPinned((p) => !p); }} active={active} />
      <AnimatePresence>
        {big && (
          <motion.div
            initial={{ opacity: 0, scale: 0.6, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.6 }}
            transition={{ duration: 0.12 }}
            className="absolute left-1/2 top-full mt-2 -translate-x-1/2 z-[60] pointer-events-none drop-shadow-[0_10px_20px_rgba(0,0,0,.6)]"
          >
            <div className="rounded-xl bg-[#06281e] border-2 border-[#c9a44a] p-1">
              <MeldView meld={meld} size="md" />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Avatar pixel generado del nombre ───────────────────────────────
const AV_COLORS = ['#e03c4a', '#2f7de1', '#f29b2a', '#2fae6b', '#8a4fd8', '#f5c542', '#1fb5b5', '#e05aa8'];
export function Avatar({ name, seat, size = 34 }: { name: string; seat: number; size?: number }) {
  const color = AV_COLORS[seat % AV_COLORS.length];
  // patrón 5x5 simétrico determinista a partir del nombre
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const cells: [number, number][] = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 3; x++) if ((h >> (y * 3 + x)) & 1) { cells.push([x, y]); if (x < 2) cells.push([4 - x, y]); }
  return (
    <svg width={size} height={size} viewBox="0 0 7 7" shapeRendering="crispEdges" className="rounded-md border-2 border-black/60 shrink-0" style={{ background: '#0d0f1c' }}>
      {cells.map(([x, y], i) => <rect key={i} x={x + 1} y={y + 1} width={1} height={1} fill={color} />)}
    </svg>
  );
}

// ── Asiento de un rival: abanico de dorsos, placa con el nombre y sus jugadas delante ──
export function OpponentSeat({
  player, seat, isTurn, isDealer, offline, compact, big, melds, onMeldClick, activeMeld,
}: {
  player: PublicPlayer; seat: number; isTurn: boolean; isDealer: boolean; offline?: boolean; compact?: boolean; big?: boolean;
  melds: Meld[]; onMeldClick: (m: Meld) => void; activeMeld: (m: Meld) => boolean;
}) {
  const n = Math.min(player.handCount, 14);
  const size: CardSize = compact ? 'xs' : big ? 'md' : 'sm';
  const w = CARD_DIM[size].w;
  const step = compact ? 9 : big ? 20 : 14;
  return (
    <div className="flex flex-col items-center gap-1.5 min-w-0">
      <div className={`seat-frame relative px-3 pt-3 pb-2 ${isTurn ? 'seat-turn' : ''}`}>
        <div className="flex" style={{ minWidth: w + 8 }}>
          {Array.from({ length: n }).map((_, i) => (
            <motion.div key={i} initial={{ y: -20, opacity: 0 }} animate={{ y: 0, opacity: 1 }} style={{ marginLeft: i === 0 ? 0 : step - w }}>
              <PlayingCard faceDown size={size} tilt={false} />
            </motion.div>
          ))}
          {n === 0 && <div style={{ width: w, height: CARD_DIM[size].h }} />}
        </div>
        {isDealer && <Crown size={14} className="absolute -top-2 -left-2 text-[#f5c542] drop-shadow-[0_1px_0_#000]" />}
        {player.laidDown && (
          <span className="absolute -top-2 -right-2 bg-[#1b6a4c] border-2 border-[#7ee0a8] rounded-full w-5 h-5 grid place-items-center" title="Ya bajó">
            <Check size={12} strokeWidth={4} className="text-[#7ee0a8]" />
          </span>
        )}
      </div>
      <div className="nameplate px-2 py-1 flex items-center gap-1.5 font-pixel text-[14px] max-w-[260px]">
        <Avatar name={player.name} seat={seat} size={16} />
        <span className="truncate">{player.isBot ? `BOT ${player.name.toUpperCase()}` : player.name.toUpperCase()}</span>
        <span className="text-white/50">· {player.handCount}</span>
        {offline && <WifiOff size={11} className="text-chip-red shrink-0" />}
        {!player.connected && !player.isBot && <span className="text-[10px] px-1 rounded bg-[#8a4fd8] text-white" title="Se ha ido: juega una IA hasta que vuelva">IA</span>}
      </div>
      {melds.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5 max-w-[340px]">
          {melds.map((m) => (
            <ZoomMeld key={m.id} meld={m} size={compact ? 'xs' : 'sm'} onClick={() => onMeldClick(m)} active={activeMeld(m)} />
          ))}
        </div>
      )}
    </div>
  );
}

// ── Mazo + pozo ─────────────────────────────────────────────────────
export function DeckAndDiscard({
  view, canDraw, canTakeDiscard, onDrawDeck, onDrawDiscard, size = 'lg',
}: { view: GameView; canDraw: boolean; canTakeDiscard: boolean; onDrawDeck: () => void; onDrawDiscard: () => void; size?: CardSize }) {
  const dim = CARD_DIM[size];
  const top: Card | null = view.discardTop;
  const discardTakeable = canTakeDiscard && view.discardLive && !!top;
  const layers = Math.min(5, Math.ceil(view.deckCount / 15));
  return (
    <div className="flex items-start gap-10">
      <div className="flex flex-col items-center gap-2">
        <div className="relative" title="Robar del mazo" onClick={canDraw ? onDrawDeck : undefined}>
          {Array.from({ length: layers }).map((_, k) => (
            <div key={k} className="absolute" style={{ top: -(layers - k) * 2.5, left: -(layers - k) * 2.5 }}>
              <PlayingCard faceDown size={size} tilt={false} />
            </div>
          ))}
          <motion.div whileHover={canDraw ? { y: -6, rotate: -2 } : undefined} className={canDraw ? 'cursor-pointer relative' : 'relative'}>
            {view.deckTop ? (
              // "Mazo revelado": la carta de arriba se ve
              <PlayingCard card={view.deckTop} size={size} highlight={canDraw} tilt={canDraw} />
            ) : (
              <PlayingCard faceDown size={size} highlight={canDraw} tilt={canDraw} />
            )}
          </motion.div>
          <span className="absolute -bottom-2 -right-3 font-pixel text-[20px] bg-[#0d0f1c] border-2 border-white/40 rounded-md px-2 py-1.5 text-white z-10">
            {view.deckCount}
          </span>
        </div>
        <span className="font-pixel text-[14px] text-white/60">MAZO</span>
      </div>
      <div className="flex flex-col items-center gap-2">
        <div className="relative rounded-lg border-2 border-dashed border-white/20" style={{ width: dim.w, height: dim.h }} title="Coger del pozo">
          <AnimatePresence mode="popLayout">
            {top && (
              <motion.div
                key={top.id}
                initial={{ y: -80, x: 40, rotate: 25, opacity: 0, scale: 1.3 }}
                animate={{ y: 0, x: 0, rotate: -3, opacity: view.discardLive ? 1 : 0.55, scale: 1 }}
                exit={{ opacity: 0, scale: 0.8 }}
                transition={{ type: 'spring', stiffness: 380, damping: 22 }}
                className="absolute -inset-[2px]"
                onClick={discardTakeable ? onDrawDiscard : undefined}
              >
                <PlayingCard card={top} size={size} highlight={discardTakeable} />
              </motion.div>
            )}
          </AnimatePresence>
        </div>
        <span className="font-pixel text-[12px] text-white/60">POZO · {view.discardCount}</span>
        {view.mod === 'pozoExplosivo' && (
          <span className={`font-pixel text-[13px] px-1.5 rounded ${(view.pileRun ?? 0) >= 4 ? 'bg-[#c92a33] text-white animate-pulse' : 'bg-black/40 text-[#ffb36b]'} inline-flex items-center gap-1`}><PixelIcon kind="bomba" size={14} />{view.pileRun ?? 0}/6</span>
        )}
      </div>
    </div>
  );
}

// ── Zona central "COMBINACIONES EN MESA" / preparación de la jugada ──
export interface LaySlot {
  type: 'trio' | 'escalera' | 'extra';
  label: string;
  cards: Card[];
}

export function MesaArea({
  view, laying, slots, current, onSlotClick, onMeldClick, activeMeld, title, compact,
}: {
  compact?: boolean;
  view: GameView;
  laying: boolean;
  slots: LaySlot[];
  current: number;
  onSlotClick: (i: number) => void;
  onMeldClick: (m: Meld) => void;
  activeMeld: (m: Meld) => boolean;
  title: string;
}) {
  const mine = view.melds.filter((m) => m.ownerId === view.meId);
  return (
    <div className={`mesa-frame relative min-w-[420px] max-w-[1100px] px-3 flex ${compact ? 'min-h-[86px] pt-4 pb-2' : 'min-h-[112px] pt-5 pb-2'}`}>
      <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-md bg-[#06281e] border-2 border-[rgba(120,200,160,.35)] font-pixel text-[14px] text-white/90 whitespace-nowrap">
        {title}
      </div>
      <div className="flex-1 overflow-y-auto scroll-thin flex flex-wrap content-start justify-center gap-3">
        {laying ? (
          slots.map((sl, i) => {
            const isCur = i === current && sl.cards.length === 0;
            return (
              <motion.button
                key={i}
                layout
                onClick={() => onSlotClick(i)}
                className={`relative rounded-lg px-2 pt-4 pb-1.5 min-w-[140px] ${compact ? 'min-h-[80px]' : 'min-h-[96px]'} flex items-center justify-center transition-colors ${
                  isCur ? 'border-[3px] border-dashed border-[#f5c542] bg-[#f5c542]/10 animate-pulseglow' : sl.cards.length ? 'border-2 border-chip-green/60 bg-black/25' : 'slot-empty'
                }`}
              >
                <span className={`absolute top-1 left-2 font-pixel text-[12px] ${isCur ? 'text-[#f5c542]' : sl.cards.length ? 'text-chip-green' : 'text-white/50'}`}>
                  {sl.label}{sl.cards.length ? ' ✓' : ''}
                </span>
                {sl.cards.length ? (
                  <div className="flex">
                    {sl.cards.map((c, k) => (
                      <div key={c.id} style={{ marginLeft: k ? (compact ? -26 : -30) : 0 }}><PlayingCard card={c} size={compact ? 'sm' : 'md'} tilt={false} /></div>
                    ))}
                  </div>
                ) : (
                  <span className="text-[13px] text-white/50 leading-tight px-2">{isCur ? 'Elige las cartas y pulsa CONFIRMAR' : 'Vacío'}</span>
                )}
              </motion.button>
            );
          })
        ) : mine.length === 0 ? (
          <div className="flex gap-3 items-center">
            {Array.from({ length: 5 }).map((_, i) => <div key={i} className={`slot-empty ${compact ? 'w-[44px] h-[60px]' : 'w-[56px] h-[76px]'}`} />)}
          </div>
        ) : (
          mine.map((m) => <MeldView key={m.id} meld={m} size={compact ? 'sm' : 'md'} onClick={() => onMeldClick(m)} active={activeMeld(m)} />)
        )}
      </div>
    </div>
  );
}
