import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { MODS, SUIT_NAME, SUIT_SYMBOL, TAG_EMOJI, modDef, type GameView, type ModTag } from '@engine';
import { PlayingCard } from './PlayingCard';
import { sfx } from '../lib/audio';

const TAG_STYLE: Record<ModTag, { bg: string; border: string; text: string; label: string }> = {
  suerte: { bg: 'from-[#1f7a43] to-[#0f4a28]', border: 'border-[#5df08f]', text: 'text-[#b9ffd2]', label: 'SUERTE' },
  caos: { bg: 'from-[#6a2bb8] to-[#3a1470]', border: 'border-[#c79bff]', text: 'text-[#ead9ff]', label: 'CAOS' },
  dificil: { bg: 'from-[#b8322b] to-[#6e1410]', border: 'border-[#ff8a7a]', text: 'text-[#ffd9d3]', label: 'DIFÍCIL' },
};

const suitTxt = (view: GameView) =>
  view.mod === 'paloMaldito' && view.modSuit ? ` Esta ronda: ${SUIT_NAME[view.modSuit]} ${SUIT_SYMBOL[view.modSuit]}.` : '';

/** Modificador de la ronda en la barra lateral. */
export function ModChip({ view }: { view: GameView }) {
  const def = modDef(view.mod);
  if (!def) return <div className="text-[13px] text-white/50">⚡ Modo Frenético · ronda sin modificador</div>;
  const st = TAG_STYLE[def.tag];
  return (
    <div className={`w-full rounded-lg border-2 ${st.border} bg-gradient-to-b ${st.bg} px-3 py-2 flex flex-col gap-1`} title={def.desc}>
      <div className="flex items-center gap-2">
        <span className="text-[20px] leading-none">{TAG_EMOJI[def.tag]}</span>
        <span className="font-pixel text-[15px] leading-tight text-white">{def.name.toUpperCase()}</span>
      </div>
      <p className={`text-[13px] leading-snug ${st.text}`}>{def.desc}{suitTxt(view)}</p>
      {view.puedoLeft != null && <p className="text-[13px] text-[#ffd35e] font-semibold">Te quedan {view.puedoLeft} ¡PUEDO!</p>}
      {(view.extraPts?.[view.meId] ?? 0) > 0 && <p className="text-[13px] text-[#ff9aa2] font-semibold">Llevas +{view.extraPts![view.meId]} pts extra esta ronda</p>}
      {view.mod === 'cartasDoradas' && <p className="text-[13px] text-[#ffe08a]">✨ {view.golden?.length ?? 0} cartas doradas en juego</p>}
      {(view.mods?.length ?? 0) > 1 && (
        <p className="text-[11px] text-white/55 leading-snug">
          Antes: {view.mods!.slice(0, -1).map((m) => modDef(m)?.name ?? '—').join(' · ')}
        </p>
      )}
    </div>
  );
}

/** Cartel grande al empezar cada ronda del modo Frenético. */
export function ModAnnouncement({ view }: { view: GameView }) {
  const [shown, setShown] = useState<number | null>(null);
  const seen = useRef(0);
  const def = modDef(view.mod);
  const active = view.frenetic && (view.phase === 'draw' || view.phase === 'gift' || view.phase === 'play' || view.phase === 'window');

  useEffect(() => {
    if (!active || seen.current === view.round) return;
    seen.current = view.round;
    setShown(view.round);
    sfx.play('joker');
    const t = setTimeout(() => setShown(null), 5200);
    return () => clearTimeout(t);
  }, [active, view.round]);

  const st = def ? TAG_STYLE[def.tag] : null;
  return (
    <AnimatePresence>
      {shown === view.round && (
        <motion.div
          className="fixed inset-0 z-[80] grid place-items-center bg-black/55 cursor-pointer"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => setShown(null)}
        >
          <motion.div
            initial={{ scale: 0.4, rotate: -8, y: 60 }} animate={{ scale: 1, rotate: 0, y: 0 }} exit={{ scale: 0.7, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            className={`max-w-[560px] mx-6 rounded-2xl border-4 ${st?.border ?? 'border-white/40'} bg-gradient-to-b ${st?.bg ?? 'from-[#2a2f45] to-[#151826]'} px-8 py-7 flex flex-col items-center gap-3 text-center shadow-[0_12px_0_rgba(0,0,0,.45)]`}
          >
            <div className="font-pixel text-[16px] text-white/80 tracking-widest">⚡ MODO FRENÉTICO · RONDA {view.round} ⚡</div>
            {def ? (
              <>
                <motion.div animate={{ rotate: [0, -10, 10, 0], scale: [1, 1.2, 1] }} transition={{ duration: 0.8, delay: 0.2 }} className="text-[64px] leading-none">
                  {TAG_EMOJI[def.tag]}
                </motion.div>
                <div className={`font-pixel text-[13px] px-2 py-0.5 rounded bg-black/30 ${st!.text}`}>{st!.label}</div>
                <h2 className="font-pixel text-[34px] leading-tight text-white" style={{ textShadow: '0 3px 0 rgba(0,0,0,.5)' }}>{def.name}</h2>
                <p className={`text-[19px] leading-snug ${st!.text}`}>{def.desc}{suitTxt(view)}</p>
              </>
            ) : (
              <h2 className="font-pixel text-[28px] text-white">Ronda sin modificador</h2>
            )}
            <span className="text-[13px] text-white/50 mt-1">Toca para seguir</span>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** "Mazo invertido": enseña 2 s la carta que alguien acaba de robar del mazo. */
export function RevealPop({ view }: { view: GameView }) {
  const [show, setShow] = useState<string | null>(null);
  const last = useRef<number>(0);
  const r = view.reveal;
  useEffect(() => {
    if (!r || r.at === last.current) return;
    last.current = r.at;
    setShow(r.card.id);
    const t = setTimeout(() => setShow(null), 2000);
    return () => clearTimeout(t);
  }, [r?.at]);
  const who = r ? view.players.find((p) => p.id === r.playerId) : null;
  return (
    <AnimatePresence>
      {r && show === r.card.id && (
        <motion.div
          className="fixed left-1/2 top-[18%] z-[70] -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none"
          initial={{ opacity: 0, y: -30, scale: 0.7 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, scale: 0.8 }}
        >
          <span className="font-pixel text-[15px] px-3 py-1 rounded-md bg-black/70 text-white">
            {who?.id === view.meId ? 'Has robado' : `${who?.name ?? '?'} roba`} (a la vista)
          </span>
          <PlayingCard card={r.card} size="md" tilt={false} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Lista de todos los modificadores (para la ayuda). */
export function ModList() {
  const groups: Record<string, string> = { mazo: 'Mazo y reparto', mesa: 'Combinaciones', puntos: 'Puntuación', puedo: '¡PUEDO! y ritmo' };
  return (
    <div className="flex flex-col gap-3">
      {Object.entries(groups).map(([g, title]) => (
        <div key={g}>
          <h4 className="font-pixel text-[14px] text-[#f5c542] mb-1">{title}</h4>
          <ul className="flex flex-col gap-0.5">
            {MODS.filter((m) => m.group === g).map((m) => (
              <li key={m.id} className="text-[14px] leading-snug"><span className="mr-1">{TAG_EMOJI[m.tag]}</span><b>{m.name}:</b> <span className="text-white/75">{m.desc}</span></li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** Interruptor "Modo Frenético" (menú Solo y sala online). */
export function FreneticToggle({ value, onChange, disabled }: { value: boolean; onChange?: (v: boolean) => void; disabled?: boolean }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => { sfx.play('click'); onChange?.(!value); }}
      className={`flex items-center gap-3 rounded-xl border-2 px-3 py-2 text-left transition ${
        value ? 'border-[#c79bff] bg-gradient-to-r from-[#5a1fa0]/80 to-[#a3237a]/70' : 'border-white/20 bg-black/25'
      } ${disabled ? 'cursor-default' : 'hover:brightness-110 cursor-pointer'}`}
    >
      <span className={`w-11 h-6 rounded-full relative shrink-0 transition ${value ? 'bg-[#f5c542]' : 'bg-white/20'}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${value ? 'left-[22px]' : 'left-0.5'}`} />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="font-pixel text-[16px] text-white">⚡ MODO FRENÉTICO</span>
        <span className="text-[13px] text-white/70">Un modificador al azar en cada ronda (52 posibles)</span>
      </span>
    </button>
  );
}
