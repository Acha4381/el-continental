import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';
import { RANK_LABEL, isJoker, type Card } from '@engine';
import { createContext, useContext, type MouseEvent } from 'react';
import { backUrl, usePrefs } from '../lib/prefs';

/** "Cartas doradas" (modo Frenético): ids de las cartas que brillan */
export const GoldenCtx = createContext<Set<string>>(new Set());

/** Reverso elegido por el jugador en Ajustes */
function CardBack() {
  const { back } = usePrefs();
  return <img src={backUrl(back)} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover scale-[1.05] select-none" />;
}

export type CardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

export const CARD_DIM: Record<CardSize, { w: number; h: number; r: number }> = {
  xs: { w: 30, h: 42, r: 4 },
  sm: { w: 46, h: 64, r: 5 },
  md: { w: 70, h: 98, r: 7 },
  lg: { w: 92, h: 130, r: 9 },
  xl: { w: 124, h: 174, r: 12 },
};

interface Props {
  card?: Card | null;
  size?: CardSize;
  faceDown?: boolean;
  selected?: boolean;
  dim?: boolean;
  tilt?: boolean;
  highlight?: boolean;
  /** valor representado (p. ej. un Joker dentro de una escalera) */
  asValue?: number;
  /** índice para la animación de "respiración" en reposo (estilo arcade) */
  idle?: number;
  onClick?: () => void;
  className?: string;
}

/** Carta: sombra dura, inclinación 3D al pasar el ratón, Joker holográfico. Arte 100% propio. */
export function PlayingCard({ card, size = 'md', faceDown, selected, dim, tilt = true, highlight, asValue, idle, onClick, className = '' }: Props) {
  const d = CARD_DIM[size];
  const goldSet = useContext(GoldenCtx);
  const golden = !faceDown && !!card && goldSet.has(card.id);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const rx = useSpring(useTransform(my, [-0.5, 0.5], [14, -14]), { stiffness: 300, damping: 20 });
  const ry = useSpring(useTransform(mx, [-0.5, 0.5], [-16, 16]), { stiffness: 300, damping: 20 });
  const shine = useTransform([mx, my], (v: number[]) => {
    const a = Math.min(0.4, (Math.abs(v[0]) + Math.abs(v[1])) * 0.9); // invisible en reposo
    return `radial-gradient(circle at ${50 + v[0] * 100}% ${50 + v[1] * 100}%, rgba(255,255,255,${a.toFixed(3)}), transparent 55%)`;
  });

  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    if (!tilt) return;
    const r = e.currentTarget.getBoundingClientRect();
    mx.set((e.clientX - r.left) / r.width - 0.5);
    my.set((e.clientY - r.top) / r.height - 0.5);
  };
  const onLeave = () => {
    mx.set(0);
    my.set(0);
  };

  const shadow = Math.max(2, Math.round(d.w / 16));
  return (
    <div
      style={{ perspective: 600, width: d.w, height: d.h, animationDelay: idle !== undefined ? `${(idle % 7) * -0.37}s` : undefined }}
      className={`shrink-0 ${idle !== undefined ? 'animate-bob' : ''} ${className}`}
    >
      <motion.div
        onMouseMove={onMove}
        onMouseLeave={onLeave}
        onClick={onClick}
        style={{
          rotateX: tilt ? rx : 0,
          rotateY: tilt ? ry : 0,
          width: d.w,
          height: d.h,
          borderRadius: d.r,
          boxShadow: highlight && !selected
            ? `0 0 0 3px #5ed2ff, ${shadow}px ${shadow}px 0 rgba(0,0,0,.5)`
            : golden
              ? `0 0 0 3px #f5c542, 0 0 18px 4px rgba(245,197,66,.75), ${shadow}px ${shadow + 1}px 0 rgba(0,0,0,.45)`
              : `${shadow}px ${shadow + 1}px 0 rgba(0,0,0,.45)`,
          outline: selected ? '3px dashed #f5c542' : undefined,
          outlineOffset: selected ? 3 : undefined,
        }}
        className={[
          'relative overflow-hidden border-2 border-[#1d2440] [transform-style:preserve-3d]',
          onClick ? 'cursor-pointer' : '',
          dim ? 'opacity-50 saturate-50' : '',
        ].join(' ')}
      >
        {faceDown || !card ? (
          <CardBack />
        ) : isJoker(card) ? (
          <JokerFace size={size} asValue={asValue} id={card.id} />
        ) : (
          <Face card={card} size={size} />
        )}
        {golden && <div className="pointer-events-none absolute inset-0 gold-shine" />}
        {tilt && !faceDown && <motion.div className="pointer-events-none absolute inset-0" style={{ background: shine }} />}
      </motion.div>
    </div>
  );
}

/** Cara de la carta: diseño de la baraja de referencia (public/cards/faces). Igual para todos los reversos. */
function Face({ card }: { card: Card; size: CardSize }) {
  return (
    <div className="absolute inset-0 bg-white">
      <img src={`/cards/faces/${card.suit}${card.rank}.webp`} alt="" draggable={false}
        className="absolute inset-0 w-full h-full object-cover scale-[1.04] select-none" />
    </div>
  );
}

const JOKER_VARIANTS = ['S', 'H', 'D', 'C'];
function JokerFace({ size, asValue, id }: { size: CardSize; asValue?: number; id: string }) {
  // 4 variantes del Joker: se reparten según la baraja y el nº de Joker
  const n = (parseInt(id, 10) || 0) * 2 + (id.endsWith('2') ? 1 : 0);
  const v = JOKER_VARIANTS[n % 4];
  return (
    <div className="absolute inset-0 bg-[#f3e9ff]">
      <img src={`/cards/faces/joker-${v}.webp`} alt="Joker" draggable={false} className="absolute inset-0 w-full h-full object-cover scale-[1.04] select-none" />
      <div className="absolute inset-0 holo-shine" />
      {asValue !== undefined && size !== 'xs' && (
        <span className="absolute top-[3%] right-[6%] font-pixel text-white rounded px-1 bg-[#27345e]/85" style={{ fontSize: size === 'sm' ? 10 : 13 }}>
          ={RANK_LABEL[asValue]}
        </span>
      )}
    </div>
  );
}
