import { AnimatePresence, motion } from 'framer-motion';
import { X, Trophy } from 'lucide-react';
import type { ReactNode } from 'react';
import { ROUNDS, TOTAL_ROUNDS, type Card, type GameView } from '@engine';
import { ArcadeButton } from './ArcadeButton';
import { ModList } from './Frenetic';
import { PlayingCard } from './PlayingCard';
import { Avatar } from './Table';

export function Modal({ open, onClose, children, wide }: { open: boolean; onClose?: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-[90] bg-black/60 grid place-items-center p-6"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <motion.div
            initial={{ scale: 0.8, y: 40, rotate: -2 }}
            animate={{ scale: 1, y: 0, rotate: 0 }}
            exit={{ scale: 0.8, y: 40, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 300, damping: 22 }}
            className={`panel relative p-6 max-h-[90vh] overflow-y-auto scroll-thin ${wide ? 'w-[760px]' : 'w-[560px]'}`}
            onClick={(e) => e.stopPropagation()}
          >
            {onClose && (
              <button onClick={onClose} className="absolute top-3 right-3 text-white/60 hover:text-white">
                <X size={20} />
              </button>
            )}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const sample = (rank: number, suit: Card['suit']): Card => ({ id: `h${rank}${suit}`, rank: rank as Card['rank'], suit });

export function HelpModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} wide>
      <h2 className="font-pixel text-[28px] chroma text-[#f5c542] mb-4">GUÍA RÁPIDA</h2>
      <div className="grid grid-cols-2 gap-5">
        <div>
          <h3 className="font-pixel text-[16px] text-white/70 mb-2">LAS 7 JUGADAS</h3>
          <table className="w-full text-[15px]">
            <tbody>
              {ROUNDS.map((r) => (
                <tr key={r.round} className="border-b border-white/10">
                  <td className="font-pixel text-[16px] text-chip-red py-1 pr-2 whitespace-nowrap">R{r.round}</td>
                  <td className="py-1">{r.label}</td>
                  <td className="text-white/60 text-right whitespace-nowrap">{r.cards} c.</td>
                  <td className="text-chip-green text-right pl-2">{r.bonus}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-[13px] text-white/60 mt-2 leading-tight">
            Última columna: puntos que se restan si cierras bajando todo <b>sin</b> descartar.
          </p>
          <h3 className="font-pixel text-[16px] text-white/70 mt-4 mb-2">VALOR DE LAS CARTAS</h3>
          <div className="grid grid-cols-4 gap-2 text-center text-[14px]">
            <div className="flex flex-col items-center gap-1"><PlayingCard card={sample(7, 'S')} size="sm" tilt={false} />2–9 = su nº</div>
            <div className="flex flex-col items-center gap-1"><PlayingCard card={sample(12, 'H')} size="sm" tilt={false} />10–K = 10</div>
            <div className="flex flex-col items-center gap-1"><PlayingCard card={sample(1, 'D')} size="sm" tilt={false} />As = 20</div>
            <div className="flex flex-col items-center gap-1"><PlayingCard card={{ id: 'hj', rank: 0, suit: 'X' }} size="sm" tilt={false} />Joker = 50</div>
          </div>
        </div>
        <div className="text-[14px] leading-snug space-y-2 text-white/85">
          <h3 className="font-pixel text-[16px] text-white/70">REGLAS CLAVE</h3>
          <p><b className="text-[#f5c542]">Trío:</b> 3+ cartas del mismo valor. Basta con 1 natural: un 6 + 2 Jokers son tres seises. El Joker de un trío no se puede robar.</p>
          <p><b className="text-[#f5c542]">Escalera:</b> 4+ consecutivas del mismo palo. As abajo (A-2-3-4) o arriba (J-Q-K-A), sin dar la vuelta. Nunca 2 Jokers seguidos.</p>
          <p><b className="text-[#f5c542]">Comodines:</b> solo los Jokers (el 2 es una carta normal).</p>
          <p><b className="text-[#f5c542]">Turnos:</b> se juega en sentido contrario a las agujas del reloj (el siguiente es el de tu derecha).</p>
          <p><b className="text-[#f5c542]">¡PUEDO!:</b> tras cada descarte, los demás tienen 7 s para pedir la carta: se la llevan + 1 de castigo y el turno sigue con quien tocaba. El jugador del turno tiene prioridad: mientras no pase, nadie se la puede quitar (¡COGER! la toma sin castigo). Si varios piden ¡PUEDO!, al acabar los 7 s gana el más cercano en el orden de juego, no el más rápido. Si nadie la pide, al jugador del turno no se le caduca durante su robo.</p>
          <p><b className="text-[#f5c542]">Bajar:</b> exactamente la jugada de la ronda. Después puedes meter cartas en cualquier combinación y cambiar el Joker de una escalera por la carta natural que sustituye.</p>
          <p><b className="text-[#f5c542]">Ronda 7:</b> no se cierra descartando. Solo puedes bajar cuando tengas TODAS tus cartas ligadas, y las bajas todas a la vez sin que te sobre ninguna.</p>
          <h3 className="font-pixel text-[16px] text-white/70 pt-1">CONTROLES</h3>
          <p className="text-white/70">Clic en carta = seleccionar · Arrastrar = reordenar · Clic en mazo/pozo = robar · BAJAR JUGADA = vas rellenando los huecos (Trío 1, Trío 2, Escalera 1…) seleccionando cartas y pulsando CONFIRMAR · METER CARTAS (o clic en una combinación con cartas seleccionadas) = añadirlas o cambiar un Joker · Pasa el ratón por las jugadas de los rivales para verlas en grande.</p>
        </div>
        <details className="col-span-2 border-t border-white/15 pt-3">
          <summary className="font-pixel text-[16px] text-[#c79bff] cursor-pointer select-none">MODO FRENÉTICO · LOS 52 MODIFICADORES</summary>
          <p className="text-[14px] text-white/70 my-2">En cada ronda sale uno al azar (sin repetirse) y se anuncia al empezar. Verde = suerte · morado = caos · rojo = difícil.</p>
          <ModList />
        </details>
      </div>
    </Modal>
  );
}

export function RoundEndModal({ view, onNext, onExit }: { view: GameView; onNext: () => void; onExit: () => void }) {
  const open = view.phase === 'roundEnd' || view.phase === 'gameOver';
  const last = view.results[view.results.length - 1];
  const over = view.phase === 'gameOver';
  const ranking = view.players.map((p, i) => ({ ...p, seat: i })).sort((a, b) => a.score - b.score);
  const name = (id: string | null) => view.players.find((p) => p.id === id)?.name ?? '—';
  return (
    <Modal open={open}>
      {last && (
        <div className="flex flex-col gap-4">
          <h2 className="font-pixel text-[25px] chroma text-center text-[#f5c542]">
            {over ? '¡FIN DE LA PARTIDA!' : `FIN DE LA RONDA ${last.round}`}
          </h2>
          <p className="text-center text-[16px] text-white/80">
            {last.closerId ? (
              <>
                Cierra <b className="text-white">{name(last.closerId)}</b>
                {last.bonus && <span className="text-chip-green"> · ¡sin descartar! ({ROUNDS[last.round - 1].bonus} pts)</span>}
              </>
            ) : (
              'Mazo agotado: nadie cierra.'
            )}
          </p>
          {over && ranking[0] && (
            <motion.div initial={{ scale: 0 }} animate={{ scale: 1, rotate: [0, -6, 6, 0] }} className="flex flex-col items-center gap-2">
              <Trophy size={40} className="text-[#f5c542]" />
              <span className="font-pixel text-[22px] chroma">{ranking[0].name}</span>
            </motion.div>
          )}
          <table className="w-full text-[16px]">
            <thead>
              <tr className="font-pixel text-[12px] text-white/50">
                <th className="text-left py-1">#</th>
                <th className="text-left">JUGADOR</th>
                <th className="text-right">RONDA</th>
                <th className="text-right">TOTAL</th>
              </tr>
            </thead>
            <tbody>
              {ranking.map((p, i) => {
                const d = last.deltas[p.id] ?? 0;
                return (
                  <tr key={p.id} className={`border-t border-white/10 ${p.id === view.meId ? 'bg-white/5' : ''}`}>
                    <td className="py-1.5 font-pixel text-[16px] text-white/60">{i + 1}</td>
                    <td className="flex items-center gap-2 py-1.5"><Avatar name={p.name} seat={p.seat} size={22} />{p.name}</td>
                    <td className={`text-right ${d < 0 ? 'text-chip-green' : d === 0 ? 'text-white/60' : 'text-[#ff7a85]'}`}>{d > 0 ? `+${d}` : d}</td>
                    <td className="text-right font-pixel text-[17px] text-[#f5c542]">{p.score}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="flex justify-center gap-3">
            {over ? (
              <ArcadeButton color="gold" size="lg" onClick={onExit}>Volver al menú</ArcadeButton>
            ) : (
              <ArcadeButton color="blue" size="lg" onClick={onNext}>Ronda {last.round + 1} de {TOTAL_ROUNDS} ▶</ArcadeButton>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}

// ── Toasts ──────────────────────────────────────────────────────────
export interface ToastItem { id: number; text: string; kind: 'error' | 'info' | 'ok' }
export function Toasts({ items }: { items: ToastItem[] }) {
  return (
    <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[95] flex flex-col gap-2 items-center pointer-events-none">
      <AnimatePresence>
        {items.map((t) => (
          <motion.div
            key={t.id}
            initial={{ y: -30, opacity: 0, scale: 0.9 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -20, opacity: 0 }}
            className={`panel px-4 py-2 text-[16px] ${t.kind === 'error' ? 'border-chip-red text-[#ffb3b9] animate-shake' : t.kind === 'ok' ? 'border-chip-green' : ''}`}
          >
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
