import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { sfx } from '../lib/audio';

const COLORS = {
  red: 'bg-gradient-to-b from-[#f2575c] to-[#c92a33] border-[#7d141b]',
  blue: 'bg-gradient-to-b from-[#5b97ec] to-[#2f62c4] border-[#183a7a]',
  orange: 'bg-gradient-to-b from-[#ffb54d] to-[#e2841a] border-[#8a4c09]',
  green: 'bg-gradient-to-b from-[#3bcf9f] to-[#17946f] border-[#0b5640] shadow-[0_0_16px_rgba(59,207,159,.45)]',
  purple: 'bg-gradient-to-b from-[#a77cf0] to-[#7442c9] border-[#3f1f7a]',
  gold: 'bg-gradient-to-b from-[#ffe27a] to-[#e2a722] border-[#7a4a06] text-[#4a2c05]',
  gray: 'bg-gradient-to-b from-[#5d6888] to-[#3b4466] border-[#1d2238]',
} as const;

const SIZES = {
  sm: 'px-3 py-1.5 text-[14px] border-b-4 active:border-b-[1px]',
  md: 'px-5 py-2.5 text-[19px] border-b-[6px] active:border-b-2',
  lg: 'px-7 py-3 text-[23px] border-b-[7px] active:border-b-2',
  xl: 'px-8 py-4 text-[28px] border-b-[8px] active:border-b-2',
} as const;

export interface ArcadeButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  color?: keyof typeof COLORS;
  size?: keyof typeof SIZES;
  children: ReactNode;
  silent?: boolean;
}

/** Botón grueso estilo arcade con bisel inferior que se hunde al pulsar. */
export function ArcadeButton({ color = 'blue', size = 'md', className = '', children, silent, onClick, disabled, ...rest }: ArcadeButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled}
      onClick={(e) => {
        if (!silent) sfx.play('click');
        onClick?.(e);
      }}
      className={[
        'font-pixel uppercase tracking-wide rounded-xl text-white select-none transition-[transform,filter] duration-75 hover:brightness-110',
        'border-x-2 border-t-2 ring-[3px] ring-[#0d1426] active:translate-y-1',
        '[box-shadow:inset_0_2px_0_rgba(255,255,255,.35)]',
        'disabled:opacity-40 disabled:pointer-events-none disabled:grayscale',
        '[text-shadow:0_2px_0_rgba(0,0,0,0.55)] inline-flex items-center justify-center gap-2 leading-tight',
        COLORS[color],
        SIZES[size],
        className,
      ].join(' ')}
    >
      {children}
    </button>
  );
}
