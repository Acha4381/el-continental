import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { MODS, SUIT_NAME, SUIT_SYMBOL, modDef, type GameView, type ModTag } from '@engine';
import { ModIcon, PixelIcon } from './PixelIcon';
import { PlayingCard } from './PlayingCard';
import { sfx } from '../lib/audio';

const TAG_STYLE: Record<ModTag, { color: string; dark: string; label: string }> = {
  suerte: { color: '#5df08f', dark: '#123a26', label: 'SUERTE' },
  caos: { color: '#c79bff', dark: '#2a1647', label: 'CAOS' },
  dificil: { color: '#ff6a55', dark: '#3d1210', label: 'DIFÍCIL' },
};

const suitTxt = (view: GameView) =>
  view.mod === 'paloMaldito' && view.modSuit ? ` Esta ronda: ${SUIT_NAME[view.modSuit]} ${SUIT_SYMBOL[view.modSuit]}.` : '';

/** Etiqueta de tipo (SUERTE / CAOS / DIFÍCIL) en pixel-art. */
function TagPill({ tag, big }: { tag: ModTag; big?: boolean }) {
  const st = TAG_STYLE[tag];
  return (
    <span className={`inline-flex items-center gap-1.5 font-pixel leading-none rounded-[4px] border-2 ${big ? 'text-[15px] px-2.5 py-1' : 'text-[11px] px-1.5 py-0.5'}`}
      style={{ color: st.color, borderColor: st.color, background: st.dark, boxShadow: '2px 2px 0 rgba(0,0,0,.5)' }}>
      <PixelIcon kind={tag} size={big ? 18 : 12} />{st.label}
    </span>
  );
}

/** Modificador de la ronda en la barra lateral (mismo estilo que el panel de la ronda). */
export function ModChip({ view }: { view: GameView }) {
  const def = modDef(view.mod);
  if (!def) return <div className="font-pixel text-[12px] text-white/45">MODO FRENÉTICO · RONDA SIN MODIFICADOR</div>;
  const st = TAG_STYLE[def.tag];
  const extra = view.extraPts?.[view.meId] ?? 0;
  return (
    <div className="w-full rounded-md border-2 px-2.5 pt-2 pb-2 flex flex-col gap-1.5 relative overflow-hidden"
      style={{ borderColor: st.color, background: `linear-gradient(180deg, ${st.dark}, #0b1512)`, boxShadow: `inset 0 0 0 1px rgba(0,0,0,.6), 3px 3px 0 rgba(0,0,0,.45)` }}
      title={def.desc}>
      <div className="absolute inset-0 pointer-events-none opacity-[.07]" style={{ backgroundImage: 'repeating-linear-gradient(0deg,#fff 0 1px,transparent 1px 3px)' }} />
      <div className="flex items-center justify-between gap-2">
        <TagPill tag={def.tag} />
        <span className="font-pixel text-[10px] text-white/40">MODO FRENÉTICO</span>
      </div>
      <div className="flex items-center gap-2">
        <ModIcon id={def.id} size={34} />
        <div className="font-pixel text-[16px] leading-tight" style={{ color: st.color, textShadow: '2px 2px 0 #000' }}>{def.name.toUpperCase()}</div>
      </div>
      <p className="text-[13px] leading-snug text-white/80">{def.desc}{suitTxt(view)}</p>
      {view.puedoLeft != null && <p className="font-pixel text-[12px] text-[#ffd35e]">TE QUEDAN {view.puedoLeft} ¡PUEDO!</p>}
      {extra !== 0 && <p className={`font-pixel text-[12px] ${extra > 0 ? 'text-[#ff9aa2]' : 'text-[#5df08f]'}`}>LLEVAS {extra > 0 ? '+' : ''}{extra} PTS EXTRA</p>}
      {view.mod === 'cartasDoradas' && <p className="font-pixel text-[12px] text-[#ffe08a]">{view.golden?.length ?? 0} CARTAS DORADAS EN JUEGO</p>}
      {(view.mods?.length ?? 0) > 1 && (
        <p className="text-[11px] text-white/45 leading-snug border-t border-white/10 pt-1">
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
          className="fixed inset-0 z-[80] grid place-items-center bg-black/60 cursor-pointer"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => setShown(null)}
        >
          <motion.div
            initial={{ scale: 0.4, rotate: -6, y: 60 }} animate={{ scale: 1, rotate: 0, y: 0 }} exit={{ scale: 0.7, opacity: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 16 }}
            className="relative w-[540px] max-w-[92vw] rounded-xl p-[5px]"
            style={{ background: '#c9a24a', boxShadow: '0 12px 0 rgba(0,0,0,.5)' }}
          >
            <div className="rounded-lg border-2 border-[#5a4214] px-8 pt-5 pb-6 flex flex-col items-center gap-3 text-center relative overflow-hidden"
              style={{ background: `radial-gradient(circle at 50% 30%, ${st?.dark ?? '#1a2230'}, #0a120f 75%)` }}>
              <div className="absolute inset-0 pointer-events-none opacity-[.06]" style={{ backgroundImage: 'repeating-linear-gradient(0deg,#fff 0 1px,transparent 1px 3px)' }} />
              <div className="flex items-center gap-2 font-pixel text-[15px] text-[#f5c542] tracking-widest">
                <PixelIcon kind="caos" size={16} /> MODO FRENÉTICO · RONDA {view.round} <PixelIcon kind="caos" size={16} />
              </div>
              {def ? (
                <>
                  <motion.div animate={{ y: [0, -8, 0], rotate: [0, -6, 6, 0] }} transition={{ duration: 0.9, delay: 0.2 }}>
                    <ModIcon id={def.id} size={96} />
                  </motion.div>
                  <TagPill tag={def.tag} big />
                  <h2 className="font-pixel text-[36px] leading-tight" style={{ color: st!.color, textShadow: '3px 3px 0 #000' }}>{def.name.toUpperCase()}</h2>
                  <p className="text-[19px] leading-snug text-white/85">{def.desc}{suitTxt(view)}</p>
                </>
              ) : (
                <h2 className="font-pixel text-[28px] text-white">RONDA SIN MODIFICADOR</h2>
              )}
              <span className="font-pixel text-[12px] text-white/40 mt-1">TOCA PARA SEGUIR</span>
            </div>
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
              <li key={m.id} className="text-[14px] leading-snug flex gap-1.5 items-start"><ModIcon id={m.id} size={20} className="mt-[1px]" /><span><b>{m.name}:</b> <span className="text-white/75">{m.desc}</span></span></li>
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
        <span className="font-pixel text-[16px] text-white flex items-center gap-1.5"><PixelIcon kind="caos" size={16} />MODO FRENÉTICO</span>
        <span className="text-[13px] text-white/70">Un modificador al azar en cada ronda (52 posibles)</span>
      </span>
    </button>
  );
}
