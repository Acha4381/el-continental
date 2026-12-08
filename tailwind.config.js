/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      fontFamily: {
        // Tipografía condensada y gruesa como en el diseño de referencia
        pixel: ['Oswald', '"Arial Narrow"', 'sans-serif'],
        vt: ['Oswald', '"Arial Narrow"', 'sans-serif'],
        slab: ['"Roboto Slab"', 'Georgia', 'serif'],
      },
      colors: {
        felt: { 900: '#0b1f1a', 800: '#10302a', 700: '#16443a' },
        ink: { 900: '#0d0f1c', 800: '#161a2e', 700: '#20263f', 600: '#2c3454' },
        chip: { red: '#e03c4a', blue: '#2f7de1', orange: '#f29b2a', green: '#2fae6b', purple: '#8a4fd8', gold: '#f5c542' },
      },
      keyframes: {
        holo: { '0%': { backgroundPosition: '0% 50%' }, '100%': { backgroundPosition: '200% 50%' } },
        floaty: { '0%,100%': { transform: 'translateY(0) rotate(var(--r,0deg))' }, '50%': { transform: 'translateY(-10px) rotate(var(--r,0deg))' } },
        flicker: { '0%,100%': { opacity: '0.97' }, '50%': { opacity: '1' } },
        pulseglow: { '0%,100%': { boxShadow: '0 0 0 0 rgba(245,197,66,.0)' }, '50%': { boxShadow: '0 0 22px 4px rgba(245,197,66,.55)' } },
        shake: { '0%,100%': { transform: 'translateX(0)' }, '25%': { transform: 'translateX(-4px)' }, '75%': { transform: 'translateX(4px)' } },
      },
      animation: {
        holo: 'holo 3.5s linear infinite',
        floaty: 'floaty 4s ease-in-out infinite',
        flicker: 'flicker 0.15s infinite',
        pulseglow: 'pulseglow 1.6s ease-in-out infinite',
        shake: 'shake .25s linear 2',
      },
    },
  },
  plugins: [],
};
