// Iconos pixel-art propios (sin emojis), a juego con la estética retro del juego.
import { MOD_ICONS, MOD_PAL } from './modIcons';
export type PixelKind = 'suerte' | 'caos' | 'dificil' | 'regalo' | 'bomba' | 'reloj';

const ART: Record<PixelKind, { grid: string[]; pal: Record<string, string> }> = {
  // trébol de cuatro hojas
  suerte: {
    grid: ['..aa.aa..', '.abaaaba.', '.aaaaaaa.', '..aacaa..', '.aaacaaa.', '.abaaaba.', '..aa.aa..', '....c....', '...c.....'],
    pal: { a: '#5df08f', b: '#d4ffe2', c: '#1b6a4c' },
  },
  // rayo
  caos: {
    grid: ['.....aaa.', '....abc..', '...abc...', '..aaaaaa.', '...ccab..', '....ab...', '...ab....', '..ab.....', '.a.......'],
    pal: { a: '#c79bff', b: '#fff3a8', c: '#7a3fd0' },
  },
  // llama
  dificil: {
    grid: ['....a....', '...aa....', '...aba..a', '..abba.aa', '.aabbbaaa', '.abbcbbba', '.abcccbba', '..abccba.', '...aaaa..'],
    pal: { a: '#ff4b3a', b: '#ffae3b', c: '#fff1a0' },
  },
  regalo: {
    grid: ['..b...b..', '...b.b...', 'aaaabaaaa', 'acccbccca', 'aaaabaaaa', '.aaabaaa.', '.aaabaaa.', '.aaabaaa.', '.aaabaaa.'],
    pal: { a: '#c92a52', b: '#f5c542', c: '#ff6a8a' },
  },
  bomba: {
    grid: ['......c..', '.....c.c.', '....b....', '..aaaa...', '.aabaaa..', '.abaaaa..', '.aaaaaa..', '.aaaaaa..', '..aaaa...'],
    pal: { a: '#2a2f45', b: '#8a93b8', c: '#ffae3b' },
  },
  reloj: {
    grid: ['..aaaaa..', '.abbbbba.', 'abbbcbbba', 'abbbcbbba', 'abbbccbba', 'abbbbbbba', 'abbbbbbba', '.abbbbba.', '..aaaaa..'],
    pal: { a: '#f5c542', b: '#1c2236', c: '#ffffff' },
  },
};

export function PixelIcon({ kind, size = 20, className = '' }: { kind: PixelKind; size?: number; className?: string }) {
  const { grid, pal } = ART[kind];
  const rects: JSX.Element[] = [];
  grid.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== '.') rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={pal[ch]} />);
    }),
  );
  return (
    <svg viewBox="-0.5 -0.5 10 10" width={size} height={size} shapeRendering="crispEdges" className={`shrink-0 ${className}`} aria-hidden
      style={{ filter: 'drop-shadow(1px 1px 0 rgba(0,0,0,.55))' }}>
      {rects}
    </svg>
  );
}

/** Icono propio de cada modificador del modo Frenético. */
export function ModIcon({ id, size = 24, className = '' }: { id: string; size?: number; className?: string }) {
  const grid = MOD_ICONS[id];
  if (!grid) return null;
  const rects: JSX.Element[] = [];
  grid.forEach((row, y) =>
    [...row].forEach((ch, x) => {
      if (ch !== '.') rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={1.02} height={1.02} fill={MOD_PAL[ch]} />);
    }),
  );
  return (
    <svg viewBox="-0.5 -0.5 13 13" width={size} height={size} shapeRendering="crispEdges" className={`shrink-0 ${className}`} aria-hidden
      style={{ filter: 'drop-shadow(1px 1px 0 rgba(0,0,0,.6))' }}>
      {rects}
    </svg>
  );
}
