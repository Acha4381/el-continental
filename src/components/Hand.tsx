import { Reorder, motion } from 'framer-motion';
import type { Card } from '@engine';
import { PlayingCard, CARD_DIM, type CardSize } from './PlayingCard';
import { useEffect, useRef, useState } from 'react';

interface Props {
  cards: Card[];
  onReorder: (ids: string[]) => void;
  selected: Set<string>;
  onToggle: (id: string) => void;
  hint?: Set<string>;
  newIds?: Set<string>;
  /** "Cartas giradas": 'middle' = bocabajo menos los extremos; 'all' = todas bocabajo */
  hideMode?: 'none' | 'middle' | 'all';
}

/** Mano en abanico: arrastra para reordenar, clic para seleccionar. */
export function Hand({ cards, onReorder, selected, onToggle, hint, newIds, hideMode = 'none', size = 'lg' }: Props & { size?: CardSize }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = cards.length;
  const W = CARD_DIM[size].w;
  const step = n > 1 ? Math.min(W - 6, (Math.min(width, 1200) - W - 20) / (n - 1)) : 0;
  const mid = (n - 1) / 2;
  const angle = Math.min(2, 22 / Math.max(n, 1));
  const byId = new Map(cards.map((c) => [c.id, c]));

  return (
    <div ref={wrap} className={`w-full flex justify-center ${size === 'lg' ? 'pt-8 pb-2 min-h-[164px]' : 'pt-6 pb-1 min-h-[120px]'}`}>
      <Reorder.Group axis="x" values={cards.map((c) => c.id)} onReorder={onReorder} as="div" className="flex items-end">
        {cards.map((c, i) => {
          const off = i - mid;
          const sel = selected.has(c.id);
          return (
            <Reorder.Item
              key={c.id}
              value={c.id}
              as="div"
              initial={newIds?.has(c.id) ? { y: -220, opacity: 0, rotate: -20 } : false}
              animate={{ y: (sel ? -28 : 0) + off * off * 0.5, rotate: off * angle, opacity: 1 }}
              whileHover={{ y: (sel ? -34 : -14) + off * off * 0.5, zIndex: 50 }}
              whileDrag={{ scale: 1.08, zIndex: 60, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 420, damping: 28 }}
              onTap={() => onToggle(c.id)}
              style={{ marginLeft: i === 0 ? 0 : step - W, zIndex: i, transformOrigin: '50% 120%' }}
              className="cursor-grab active:cursor-grabbing"
            >
              <PlayingCard card={byId.get(c.id)!} faceDown={hideMode === 'all' || (hideMode === 'middle' && i > 0 && i < n - 1)} size={size} selected={sel} highlight={!sel && hint?.has(c.id)} idle={i} />
            </Reorder.Item>
          );
        })}
        {n === 0 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="font-pixel text-[19px] text-white/50 py-10">
            Sin cartas
          </motion.div>
        )}
      </Reorder.Group>
    </div>
  );
}
