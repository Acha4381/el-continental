import { useEffect, useMemo, useRef, useState } from 'react';
import { LogOut, Volume2, VolumeX, WifiOff, Check, Settings } from 'lucide-react';
import { SettingsModal } from './SettingsModal';
import { ruleFor, partialContract, contractLabel, contractOptions, freePieces, meldRules, TOTAL_ROUNDS, type GameView } from '@engine';
import { ModChip } from './Frenetic';
import { setPrefs, usePrefs } from '../lib/prefs';

const LOG_COLOR: Record<string, string> = {
  puedo: 'text-[#ffd35e]',
  joker: 'text-[#d39bff]',
  down: 'text-[#7ee0a8]',
  close: 'text-[#f5c542]',
  draw: 'text-white/70',
  discard: 'text-white/70',
  info: 'text-[#7cc4ff]',
};

const MEDALS = [
  { cls: 'bar-gold', text: 'text-[#4a2c05]' },
  { cls: 'bar-silver', text: 'text-[#26303f]' },
  { cls: 'bar-bronze', text: 'text-[#3d1d08]' },
];

/** Casilla de verificación */
function PixelCheck({ ok }: { ok: boolean }) {
  return (
    <span className={`w-[20px] h-[20px] rounded-[4px] border-2 grid place-items-center shrink-0 ${ok ? 'border-white bg-[#0b2a20]' : 'border-white/70 bg-black/30'}`}>
      {ok && <Check size={15} strokeWidth={4} className="text-[#5df08f]" />}
    </span>
  );
}

export function displayName(name: string, isBot: boolean, isMe: boolean) {
  if (isMe) return `TÚ (${name.toUpperCase()})`;
  return isBot ? `BOT ${name.toUpperCase()}` : name.toUpperCase();
}

/** Barra lateral: logo, ronda + jugada, marcador y registro. */
export function HUD({
  view, online, onLeave, turnLeft,
}: { view: GameView; online: Set<string> | null; onHelp?: () => void; onLeave: () => void; turnLeft: number | null }) {
  const rule = ruleFor(view.round);
  const mod = view.mod ?? null;
  const R = useMemo(() => meldRules(mod), [mod]);
  const me = view.players.find((p) => p.id === view.meId);
  const meIdx = view.players.findIndex((p) => p.id === view.meId);
  const { muted } = usePrefs();
  const [settings, setSettings] = useState(false);

  const progress = useMemo(
    () => (me?.laidDown ? { trios: rule.trios, escaleras: rule.escaleras } : partialContract(view.hand, rule.trios, rule.escaleras, R)),
    [view.hand, me?.laidDown, rule.trios, rule.escaleras, R],
  );
  const free = mod === 'tuBola' ? freePieces(view.round) : 0;
  const freeDone = useMemo(() => {
    if (!free) return 0;
    if (me?.laidDown) return free;
    let best = 0;
    for (const [t, e] of contractOptions(view.round, mod)) {
      const p = partialContract(view.hand, t, e, R);
      best = Math.max(best, p.trios + p.escaleras);
    }
    return best;
  }, [free, me?.laidDown, view.hand, view.round, mod, R]);
  const items: { label: string; ok: boolean }[] = free
    ? Array.from({ length: free }, (_, i) => ({ label: `COMB. ${i + 1}`, ok: i < freeDone }))
    : [] = [
    ...Array.from({ length: rule.trios }, (_, i) => ({ label: `${R.trioMin === 4 ? 'CUARTETO' : 'TRÍO'}${rule.trios > 1 ? ` ${i + 1}` : ''}`, ok: i < progress.trios })),
    ...Array.from({ length: rule.escaleras }, (_, i) => ({ label: rule.escaleras > 1 ? `ESCALERA ${i + 1}` : 'ESCALERA', ok: i < progress.escaleras })),
  ];

  // Clasificación por puntos distintos (empates comparten medalla); solo tras la 1ª ronda
  const distinct = [...new Set(view.players.map((p) => p.score))].sort((a, b) => a - b);
  const medalOf = (score: number): number | null => {
    if (!view.results.length) return null;
    const k = distinct.indexOf(score);
    return k >= 0 && k < 3 ? k : null;
  };
  const myTurn = meIdx === view.turnIndex && (view.phase === 'draw' || view.phase === 'play');

  const logRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: 'smooth' });
  }, [view.log.length, view.log[view.log.length - 1]?.t, myTurn]);

  return (
    <aside className="side-rail w-[310px] shrink-0 h-full flex flex-col gap-3 p-3 overflow-y-auto scroll-thin">
      {/* Logo */}
      <img src="/logo-continental.png" alt="El Continental" className="w-full rounded-xl select-none pointer-events-none" draggable={false} />

      {/* Ronda + jugada */}
      <div className="side-panel px-4 py-3 flex flex-col items-center gap-2">
        <div className="font-pixel text-[38px] leading-none tracking-wide">
          <span className="round-green">RONDA {view.round}</span>
          <span className="round-white"> / {TOTAL_ROUNDS}</span>
        </div>
        <div className="w-full h-[2px] bg-[#c9a44a]/40" />
        <div className="text-[15px] font-semibold leading-tight text-center tracking-wide">
          <span className="text-[#5df08f]">JUGADA:</span> <span className="text-white">{contractLabel(view.round, mod).toUpperCase()}</span>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 w-full px-1">
          {items.map((it, i) => (
            <div key={i} className="flex items-center gap-2 text-[15px] font-semibold leading-none">
              <PixelCheck ok={it.ok} />
              <span className={it.ok ? 'text-white' : 'text-white/75'}>{it.label}</span>
            </div>
          ))}
        </div>
        <div className="text-[14px] leading-tight text-white/60 text-center">
          Bajar sin descartar: <span className="text-[#5df08f]">{rule.bonus * (mod === 'premioGordo' ? 2 : 1)} pts</span>
          {view.round === TOTAL_ROUNDS && <div className="text-[#ff9aa2] whitespace-normal">Ronda final: hay que ligar y bajar TODAS las cartas a la vez.</div>}
        </div>
        {view.frenetic && <ModChip view={view} />}
        {turnLeft !== null && (
          <div className={`text-[15px] leading-none ${turnLeft < 10_000 ? 'text-[#ff7a85] animate-pulse' : 'text-white/70'}`}>
            ⏱ {myTurn ? 'Tu turno' : `Turno de ${view.players[view.turnIndex]?.name}`}: {Math.max(0, Math.ceil(turnLeft / 1000))} s
          </div>
        )}
      </div>

      {/* Marcador: 1º oro, 2º plata, 3º bronce (menos puntos = mejor) */}
      <div className="side-panel p-2 flex flex-col gap-2">
        {view.players.map((p, i) => {
          const isTurn = i === view.turnIndex && (view.phase === 'draw' || view.phase === 'play');
          const off = online && !p.isBot && !online.has(p.id);
          const isMe = p.id === view.meId;
          const place = medalOf(p.score);
          const medal = place !== null ? MEDALS[place] : null;
          return (
            <div key={p.id} className={`score-bar ${medal ? medal.cls : ''} relative flex items-center gap-2 pl-2 pr-3 py-2 ${isTurn ? 'score-bar-turn' : ''}`}>
              {medal && <span className={`medal ${medal.cls}-coin shrink-0`} title={`${place! + 1}º puesto`}>{place! + 1}</span>}
              <span className={`flex-1 min-w-0 truncate text-[16px] font-semibold leading-none tracking-wide ${medal ? medal.text : 'text-white'}`}>
                {displayName(p.name, p.isBot, isMe)}:
              </span>
              {off && <WifiOff size={13} className="text-chip-red shrink-0" />}
              {!p.connected && !p.isBot && <span className="text-[11px] px-1 rounded bg-[#8a4fd8] text-white shrink-0" title="Se ha ido: juega una IA hasta que vuelva">IA</span>}
              {p.laidDown && <Check size={15} strokeWidth={3.5} className={medal ? medal.text : 'text-[#7ee0a8]'} />}
              <span className={`text-[21px] font-bold leading-none shrink-0 w-[68px] text-right ${medal ? medal.text : 'text-white'}`}>
                {p.score} <span className="text-[14px] opacity-80">PTS</span>
              </span>
            </div>
          );
        })}
      </div>

      {/* Registro */}
      <div className="side-panel side-log p-2 flex-1 min-h-[70px] flex flex-col">
        <div ref={logRef} className="flex-1 overflow-y-auto scroll-thin pr-1 text-[14px] font-semibold uppercase tracking-wide leading-[1.25] space-y-0.5">
          {view.log.map((l, i) => (
            <div key={`${l.t}-${i}`} className={LOG_COLOR[l.kind ?? 'info']}>{l.text}</div>
          ))}
          {myTurn && <div className="text-[#7ee0a8]">¡TU TURNO!</div>}
        </div>
      </div>

      <div className="flex gap-2">
        <button onClick={() => setSettings(true)} className="side-panel flex-1 py-2 flex items-center justify-center gap-2 hover:brightness-125 text-[15px] font-semibold tracking-wide" title="Ajustes: reverso y sonido">
          <Settings size={18} /> AJUSTES
        </button>
        <button onClick={() => setPrefs({ muted: !muted })} className={`side-panel w-12 py-2 grid place-items-center hover:brightness-125 ${muted ? 'text-[#ff7a85]' : ''}`} title={muted ? 'Activar sonido' : 'Silenciar todo'}>
          {muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
        </button>
        <button onClick={onLeave} className="side-panel w-12 py-2 grid place-items-center hover:brightness-125 text-[#ff7a85]" title="Salir">
          <LogOut size={18} />
        </button>
      </div>
      <SettingsModal open={settings} onClose={() => setSettings(false)} />
    </aside>
  );
}
