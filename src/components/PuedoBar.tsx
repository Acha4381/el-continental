import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { PUEDO_WINDOW_MS, cardLabel, type GameView } from '@engine';
import { sfx } from '../lib/audio';

/** Botón dorado ¡PUEDO! (con barra de 7 s) y cuadrado rojo PASAR a su derecha. */
export function PuedoButton({
  view, clockOffset, onPuedo, onPass, busy, compact,
}: { view: GameView; clockOffset: number; onPuedo: () => void; onPass: () => void; busy?: boolean; compact?: boolean }) {
  const w = view.phase === 'window' ? view.window : null;
  const [left, setLeft] = useState(0);
  useEffect(() => {
    if (!w) { setLeft(0); return; }
    let raf = 0;
    const loop = () => {
      setLeft(Math.max(0, w.deadline - (Date.now() + clockOffset)));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [w?.deadline, clockOffset]);

  const me = view.meId;
  const name = (id: string) => view.players.find((p) => p.id === id)?.name ?? '?';
  const isNext = !!w && w.nextId === me;
  const responded = !!w && (w.claims.includes(me) || w.passes.includes(me));
  const canAct = !!w && w.discarderId !== me && !isNext && !responded && !busy;
  const pct = w ? (left / PUEDO_WINDOW_MS) * 100 : 0;

  const caption = !w
    ? 'Se activa con cada descarte'
    : w.discarderId === me
      ? 'Esperando a los demás…'
      : isNext
        ? 'Te toca: toca el pozo para cogerla, o espera'
        : responded
          ? w.claims.includes(me) ? '¡La has pedido!' : 'Has pasado'
          : `${cardLabel(w.card)} · +1 carta de castigo`;

  const h = compact ? 64 : 78;
  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-stretch gap-3">
        <motion.button
          disabled={!canAct}
          onClick={() => { sfx.play('puedo'); onPuedo(); }}
          animate={canAct ? { scale: [1, 1.04, 1] } : { scale: 1 }}
          transition={canAct ? { repeat: Infinity, duration: 0.8 } : undefined}
          style={{ height: h }}
          className={`gold-btn rounded-xl px-4 w-[190px] flex flex-col justify-center font-pixel leading-none transition-[filter,opacity] ${
            compact ? 'text-[26px]' : 'text-[32px]'
          } ${canAct ? 'gold-glow cursor-pointer' : 'opacity-45 saturate-50 cursor-not-allowed'}`}
        >
          ¡PUEDO!
          <div className="mt-2 h-3 rounded-full bg-[#3a2104]/80 border-2 border-[#4a2c05] overflow-hidden">
            <div className="h-full rounded-full"
              style={{ width: `${pct}%`, background: 'linear-gradient(180deg,#fff6c4,#f5c542 60%,#d8961c)', boxShadow: '0 0 8px rgba(255,220,120,.9)' }} />
          </div>
        </motion.button>
        <button
          disabled={!canAct}
          onClick={() => { sfx.play('click'); onPass(); }}
          title="Pasar"
          style={{ width: h, height: h }}
          className={`rounded-xl flex flex-col items-center justify-center gap-0.5 text-white font-pixel text-[13px] leading-none
            bg-gradient-to-b from-[#f2575c] to-[#c92a33] border-[3px] border-[#5c0d13] shadow-[inset_0_3px_0_rgba(255,255,255,.35),0_5px_0_#7d141b]
            active:translate-y-1 active:shadow-[inset_0_3px_0_rgba(255,255,255,.35),0_1px_0_#7d141b] transition-[filter,opacity]
            ${canAct ? 'hover:brightness-110 cursor-pointer' : 'opacity-40 saturate-50 cursor-not-allowed'}`}
        >
          <X size={compact ? 22 : 28} strokeWidth={4} />
          PASAR
        </button>
      </div>
      <span className="text-[15px] text-white/90 leading-none text-center whitespace-nowrap">{caption}</span>
      {w && (w.claims.length > 0 || w.passes.length > 0) && (
        <div className="flex flex-wrap justify-center gap-1 -mt-1 max-w-[280px]">
          {w.claims.map((id) => <span key={id} className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#f5c542] text-[#4a2c05]">¡{name(id)}!</span>)}
          {w.passes.map((id) => <span key={id} className="text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-white/60">{name(id)} pasa</span>)}
        </div>
      )}
    </div>
  );
}
