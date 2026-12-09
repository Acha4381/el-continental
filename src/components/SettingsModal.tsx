import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { Music, Volume2, VolumeX } from 'lucide-react';
import { Modal } from './Modals';
import { BACKS, TABLES, backUrl, setPrefs, usePrefs } from '../lib/prefs';
import { sfx } from '../lib/audio';

function Toggle({ on, onChange, label, icon }: { on: boolean; onChange: (v: boolean) => void; label: string; icon: ReactNode }) {
  return (
    <button
      onClick={() => onChange(!on)}
      className={`flex items-center gap-3 px-4 py-2.5 rounded-xl border-2 transition-colors ${on ? 'bg-[#1b6a4c] border-[#5df08f]' : 'bg-black/30 border-white/20'}`}
    >
      {icon}
      <span className="text-[18px] font-semibold tracking-wide">{label}</span>
      <span className={`ml-2 w-12 h-6 rounded-full relative transition-colors ${on ? 'bg-[#5df08f]' : 'bg-white/25'}`}>
        <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? 'left-[26px]' : 'left-0.5'}`} />
      </span>
    </button>
  );
}

/** Ajustes personales: reverso de las cartas, efectos de sonido, música y volumen. */
export function SettingsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const prefs = usePrefs();
  return (
    <Modal open={open} onClose={onClose} wide>
      <h2 className="font-pixel text-[30px] gold-text mb-1">AJUSTES</h2>
      <p className="text-[15px] text-white/60 mb-4">Solo cambian lo que ves y oyes tú; el resto de jugadores elige lo suyo.</p>

      <h3 className="font-pixel text-[16px] text-[#5df08f] mb-2">REVERSO DE LAS CARTAS</h3>
      <div className="grid grid-cols-7 gap-3 mb-5">
        {BACKS.map((b) => {
          const sel = prefs.back === b.id;
          return (
            <button key={b.id} onClick={() => { setPrefs({ back: b.id }); sfx.play('select'); }} className="flex flex-col items-center gap-1 group">
              <motion.div
                whileHover={{ y: -4, rotate: -2 }}
                className={`w-[78px] h-[110px] rounded-lg overflow-hidden border-2 border-[#1d2440] ${sel ? 'outline outline-[3px] outline-offset-2 outline-[#f5c542]' : ''}`}
                style={{ boxShadow: '3px 4px 0 rgba(0,0,0,.45)' }}
              >
                <img src={backUrl(b.id)} alt={b.name} className="w-full h-full object-cover scale-[1.05]" draggable={false} />
              </motion.div>
              <span className={`text-[13px] leading-tight text-center ${sel ? 'text-[#f5c542] font-semibold' : 'text-white/70 group-hover:text-white'}`}>{b.name}</span>
            </button>
          );
        })}
      </div>

      <h3 className="font-pixel text-[16px] text-[#5df08f] mb-2">FONDO DE LA MESA</h3>
      <div className="grid grid-cols-6 gap-2.5 mb-5">
        {TABLES.map((b) => {
          const sel = prefs.table === b.id;
          return (
            <button key={b.id} onClick={() => { setPrefs({ table: b.id }); sfx.play('select'); }} className="flex flex-col items-center gap-1 group">
              <motion.div whileHover={{ y: -3 }}
                className={`w-full aspect-video rounded-md overflow-hidden border-2 border-[#1d2440] ${sel ? 'outline outline-[3px] outline-offset-2 outline-[#f5c542]' : ''}`}
                style={{ boxShadow: '3px 4px 0 rgba(0,0,0,.45)' }}>
                <img src={`/tables/thumbs/${b.id}.webp`} alt={b.name} className="w-full h-full object-cover" draggable={false} />
              </motion.div>
              <span className={`text-[12px] leading-tight text-center ${sel ? 'text-[#f5c542] font-semibold' : 'text-white/70 group-hover:text-white'}`}>{b.name}</span>
            </button>
          );
        })}
      </div>

      <h3 className="font-pixel text-[16px] text-[#5df08f] mb-2">SONIDO</h3>
      <div className="flex flex-wrap items-center gap-3">
        <Toggle on={prefs.sfx} onChange={(v) => { setPrefs({ sfx: v, muted: v ? false : prefs.muted }); if (v) setTimeout(() => sfx.play('puedo'), 0); }} label="Efectos" icon={prefs.sfx ? <Volume2 size={20} /> : <VolumeX size={20} />} />
        <Toggle on={prefs.music} onChange={(v) => setPrefs({ music: v, muted: v ? false : prefs.muted })} label="Música" icon={<Music size={20} />} />
        <label className="flex items-center gap-3 px-3">
          <span className="text-[16px] text-white/70">Volumen</span>
          <input type="range" min={0} max={1} step={0.05} value={prefs.volume}
            onChange={(e) => setPrefs({ volume: Number(e.target.value) })}
            onPointerUp={() => sfx.play('tick')}
            className="w-40 accent-[#f5c542]" />
        </label>
      </div>
    </Modal>
  );
}
