import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { PUEDO_WINDOW_MS, cardLabel, type GameView } from '@engine';
import { sfx } from '../lib/audio';

/** Gran botón dorado ¡PUEDO! con barra de 4 s. Siempre visible; solo se activa tras un descarte. */
export function PuedoButton({
  view, clockOffset, onPuedo, onPass, busy,
}: { view: GameView; clockOffset: number; onPuedo: () => void; onPass: () => void; busy?: boolean }) {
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
  const responded = !!w && (w.claims.includes(me) || w.passes.includes(me));
  const canAct = !!w && w.discarderId !== me && !responded && !busy;
  const isNext = !!w && w.nextId === me;
  const pct = w ? (left / PUEDO_WINDOW_MS) * 100 : 0;

  const caption = !w
    ? 'Se activa con cada descarte'
    : w.discarderId === me
      ? 'Esperando a los demás…'
      : responded
        ? w.claims.includes(me) ? '¡La has pedido!' : 'Has pasado'
        : isNext
          ? `${cardLabel(w.card)} · es tu robo, sin castigo`
          : `${cardLabel(w.card)} · +1 carta de castigo`;

  return (
    <div className="flex flex-col items-center gap-3 w-[340px]">
      <motion.button
        disabled={!canAct}
        onClick={() => { sfx.play('puedo'); onPuedo(); }}
        animate={canAct ? { scale: [1, 1.05, 1] } : { scale: 1 }}
        transition={canAct ? { repeat: Infinity, duration: 0.8 } : undefined}
        className={`gold-btn rounded-2xl px-6 pt-6 pb-4 w-[310px] font-pixel text-[50px] leading-none transition-[filter,opacity] ${
          canAct ? 'gold-glow cursor-pointer' : 'opacity-45 saturate-50 cursor-not-allowed'
        }`}
      >
        ¡PUEDO!
        <div className="mt-4 h-5 rounded-full bg-[#3a2104]/80 border-[3px] border-[#4a2c05] overflow-hidden">
          <div
            className="h-full rounded-full"
            style={{ width: `${pct}%`, background: 'linear-gradient(180deg,#fff6c4,#f5c542 60%,#d8961c)', boxShadow: '0 0 8px rgba(255,220,120,.9)' }}
          />
        </div>
      </motion.button>
      <div className="flex items-center gap-2 h-7">
        <span className="text-[16px] text-white/90 leading-none text-center whitespace-nowrap">{caption}</span>
        {canAct && (
          <button onClick={() => { sfx.play('click'); onPass(); }}
            className="font-pixel text-[16px] px-3 py-1.5 rounded bg-black/50 border-2 border-white/25 hover:bg-white/10">
            PASAR
          </button>
        )}
      </div>
      {w && (w.claims.length > 0 || w.passes.length > 0) && (
        <div className="flex flex-wrap justify-center gap-1 -mt-1">
          {w.claims.map((id) => <span key={id} className="font-pixel text-[11px] px-1.5 py-0.5 rounded bg-[#f5c542] text-[#4a2c05]">¡{name(id)}!</span>)}
          {w.passes.map((id) => <span key={id} className="font-pixel text-[11px] px-1.5 py-0.5 rounded bg-white/10 text-white/50">{name(id)} pasa</span>)}
        </div>
      )}
    </div>
  );
}
