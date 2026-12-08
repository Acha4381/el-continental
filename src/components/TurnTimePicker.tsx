import { Timer } from 'lucide-react';
import { TURN_OPTIONS, turnLabel } from '@engine';
import { sfx } from '../lib/audio';

/** Selector del tiempo por turno (0 = sin límite). Si no es editable, solo lo muestra. */
export function TurnTimePicker({ value, onChange, editable = true }: { value: number; onChange?: (v: number) => void; editable?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="font-pixel text-[14px] text-white/70 flex items-center gap-1.5 whitespace-nowrap">
        <Timer size={13} /> TIEMPO POR TURNO
      </span>
      {editable ? (
        <div className="flex flex-wrap gap-1.5">
          {TURN_OPTIONS.map((sec) => (
            <button
              key={sec}
              onClick={() => { sfx.play('tick'); onChange?.(sec); }}
              className={`font-pixel text-[14px] px-2 py-1.5 rounded border-2 transition-colors ${
                value === sec ? 'bg-[#f5c542] text-ink-900 border-[#9b7a17]' : 'bg-black/30 border-ink-600 hover:bg-white/10'
              }`}
            >
              {turnLabel(sec)}
            </button>
          ))}
        </div>
      ) : (
        <span className="font-pixel text-[17px] text-[#f5c542]">{turnLabel(value)}</span>
      )}
    </div>
  );
}
