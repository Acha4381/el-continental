// Fondos de mesa seleccionables (Ajustes). Todo es arte propio: shaders, CSS/SVG y texturas generadas.
import { useMemo } from 'react';
import { usePrefs } from '../lib/prefs';
import { ShaderBackground, type ShaderPreset } from './ShaderBackground';

const SHADERS: Record<string, ShaderPreset> = {
  carmesi: { mode: 1, colors: [[0.07, 0.0, 0.01], [0.62, 0.05, 0.07], [0.95, 0.28, 0.22]] },
  nebulosa: { mode: 2, colors: [[0.03, 0.02, 0.1], [0.36, 0.12, 0.52], [0.1, 0.56, 0.62]] },
  infierno: { mode: 1, colors: [[0.07, 0.02, 0.0], [0.72, 0.3, 0.04], [1.0, 0.72, 0.22]] },
  purpura: { mode: 1, colors: [[0.17, 0.05, 0.33], [0.48, 0.2, 0.74], [0.82, 0.58, 1.0]] },
  sol: { mode: 3, colors: [[0.1, 0.05, 0.01], [0.42, 0.26, 0.05], [1.0, 0.8, 0.36]] },
  tormenta: { mode: 4, colors: [[0.03, 0.04, 0.14], [0.26, 0.18, 0.52], [0.62, 0.78, 1.0]] },
};

const IMAGES = new Set(['tapete', 'vintage', 'casino', 'madera', 'marmol', 'steampunk', 'bosque']);

/** Fondo a pantalla completa según la preferencia del jugador. */
export function TableBackground({ round, forceId }: { round: number; forceId?: string }) {
  const { table } = usePrefs();
  const id = forceId ?? table;
  if (SHADERS[id]) return <ShaderBackground preset={SHADERS[id]} />;
  if (IMAGES.has(id)) {
    return (
      <div className="fixed inset-0 -z-10 bg-[#0b1f1a]">
        <img src={`/tables/${id}.webp`} alt="" draggable={false} className="w-full h-full object-cover select-none" />
        {id === 'bosque' && <Forest />}
        {id === 'steampunk' && <Gears />}
      </div>
    );
  }
  if (id === 'retrogrid') return <RetroGrid />;
  if (id === 'neon') return <Neon />;
  if (id === 'arcade') return <Arcade />;
  return <ShaderBackground round={round} />;
}

/** Marco decorativo de la zona de juego (tapetes y casino). Va dentro de la mesa, no tapa clics. */
export function TableFrame({ forceId }: { forceId?: string }) {
  const { table } = usePrefs();
  const id = forceId ?? table;
  if (id === 'tapete') return <Frame color="#d4ad55" inset={14} ornate mids emblem double />;
  if (id === 'vintage') return <Frame color="#c9a24a" inset={14} ornate oval />;
  if (id === 'casino') return <Frame color="#e0b252" inset={16} ornate wood />;
  return null;
}

function Frame({ color, inset, ornate, oval, wood, mids, emblem, double }: {
  color: string; inset: number; ornate?: boolean; oval?: boolean; wood?: boolean; mids?: boolean; emblem?: boolean; double?: boolean;
}) {
  const mid = (pos: string, rot: number) => (
    <svg viewBox="0 0 60 60" className={`absolute w-[46px] h-[46px] ${pos}`} style={{ transform: `rotate(${rot}deg)` }} aria-hidden>
      <g fill="none" stroke={color} strokeWidth="2" strokeLinecap="round">
        <path d="M30 6 L44 30 L30 54 L16 30 Z" fill={`${color}22`} />
        <path d="M30 16 L38 30 L30 44 L22 30 Z" fill={color} stroke="none" opacity=".85" />
        <path d="M30 6 C22 0 12 4 10 12 M30 54 C22 60 12 56 10 48" strokeWidth="1.5" />
      </g>
    </svg>
  );
  const corner = (rot: number, pos: string) => (
    <svg viewBox="0 0 100 100" className={`absolute ${ornate ? "w-[124px] h-[124px]" : "w-[86px] h-[86px]"} ${pos}`} style={{ transform: `rotate(${rot}deg)` }} aria-hidden>
      <g fill="none" stroke={color} strokeWidth="2.2" strokeLinecap="round">
        <path d="M6 6 L64 6 M6 6 L6 64" />
        <path d="M12 12 L52 12 M12 12 L12 52" strokeWidth="1.2" opacity=".8" />
        {ornate ? (
          <>
            <path d="M16 16 C40 14 46 34 30 38 C20 40 18 28 26 26 C32 25 33 31 29 32" />
            <path d="M16 16 C14 40 34 46 38 30 C40 20 28 18 26 26" opacity=".85" />
            <path d="M44 9 C52 2 60 14 68 7 M9 44 C2 52 14 60 7 68" strokeWidth="1.6" />
          </>
        ) : (
          <path d="M18 18 L28 18 L28 28 L18 28 Z" transform="rotate(45 23 23)" fill={color} stroke="none" />
        )}
      </g>
    </svg>
  );
  return (
    <div className="pointer-events-none absolute z-0" style={{ inset }} aria-hidden>
      {wood && <div className="absolute -inset-[16px] rounded-[26px] border-[14px] border-[#3a1d0e] shadow-[inset_0_0_30px_rgba(0,0,0,.8),0_0_0_2px_#1c0d05]" />}
      <div className="absolute inset-0 rounded-[18px]" style={{ border: `2px solid ${color}`, boxShadow: `inset 0 0 0 5px transparent, inset 0 0 0 6px ${color}55` }} />
      {double && <div className="absolute inset-[22px] rounded-[10px]" style={{ border: `1.5px solid ${color}99` }} />}
      {mids && (
        <>
          {mid('left-[-21px] top-1/2 -translate-y-1/2', 90)}
          {mid('right-[-21px] top-1/2 -translate-y-1/2', 90)}
          {mid('top-[-21px] left-1/2 -translate-x-1/2', 0)}
          {mid('bottom-[-21px] left-1/2 -translate-x-1/2', 0)}
        </>
      )}
      {emblem && (
        <svg className="absolute left-1/2 top-[44%] -translate-x-1/2 -translate-y-1/2 w-[340px] h-[340px] opacity-[.13]" viewBox="0 0 200 200" aria-hidden>
          <g fill="none" stroke={color} strokeWidth="2">
            <circle cx="100" cy="100" r="92" /><circle cx="100" cy="100" r="84" strokeWidth="1" />
            <circle cx="100" cy="100" r="58" strokeDasharray="2 6" />
          </g>
          <g fill={color} fontSize="34" textAnchor="middle" fontFamily="serif">
            <text x="100" y="52">♠</text><text x="152" y="112">♥</text><text x="100" y="172">♦</text><text x="48" y="112">♣</text>
          </g>
          <path d="M100 78 L118 100 L100 122 L82 100 Z" fill={color} />
        </svg>
      )}
      {corner(0, 'top-0 left-0')}
      {corner(90, 'top-0 right-0')}
      {corner(180, 'bottom-0 right-0')}
      {corner(270, 'bottom-0 left-0')}
      {oval && (
        <svg className="absolute inset-0 w-full h-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
          <ellipse cx="50" cy="44" rx="27" ry="20" fill="none" stroke={color} strokeWidth="0.35" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} opacity=".7" />
          <ellipse cx="50" cy="44" rx="25.5" ry="18.6" fill="none" stroke={color} style={{ strokeWidth: 1 }} vectorEffect="non-scaling-stroke" opacity=".5" />
        </svg>
      )}
    </div>
  );
}

// ── Bosque místico: enredaderas + luciérnagas ───────────────
function Forest() {
  const flies = useMemo(() => Array.from({ length: 26 }, (_, i) => {
    const r = (k: number) => ((Math.sin(i * 91.7 + k * 13.3) + 1) / 2);
    return { left: `${r(1) * 100}%`, top: `${r(2) * 100}%`, d: 3 + r(3) * 5, delay: -r(4) * 8, size: 3 + r(5) * 4 };
  }), []);
  const vine = (d: string, k: number) => (
    <g key={k}>
      <path d={d} fill="none" stroke="#14381c" strokeWidth="9" opacity=".6" />
      <path d={d} fill="none" stroke="#4f9a4f" strokeWidth="4" opacity=".8" />
      <path d={d} fill="none" stroke="#d9b45a" strokeWidth="1.4" opacity=".55" strokeDasharray="3 14" />
    </g>
  );
  return (
    <>
      <svg className="absolute inset-0 w-full h-full" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden>
        {[
          'M0 120 C160 60 220 220 360 160 S520 40 640 110',
          'M1600 90 C1440 40 1380 210 1240 150 S1080 50 960 120',
          'M0 780 C180 860 260 700 420 760 S600 880 720 800',
          'M1600 800 C1430 870 1340 690 1180 760 S1000 880 880 810',
          'M60 0 C20 160 160 260 90 420 S20 640 120 900',
          'M1540 0 C1590 180 1450 280 1520 450 S1590 660 1480 900',
        ].map(vine)}
        {Array.from({ length: 90 }, (_, i) => {
          const x = (Math.sin(i * 12.9) * 0.5 + 0.5) * 1600, y = (Math.cos(i * 7.3) * 0.5 + 0.5) * 900;
          const edge = x < 230 || x > 1370 || y < 150 || y > 750;
          return edge ? <ellipse key={i} cx={x} cy={y} rx="16" ry="7" transform={`rotate(${i * 47} ${x} ${y})`} fill={i % 3 ? '#4f9a4f' : '#2f6b34'} opacity=".75" /> : null;
        })}
      </svg>
      {flies.map((f, i) => (
        <span key={i} className="absolute rounded-full firefly" style={{ left: f.left, top: f.top, width: f.size, height: f.size, animationDuration: `${f.d}s`, animationDelay: `${f.delay}s` }} />
      ))}
    </>
  );
}

// ── Cobre y vapor: engranajes girando ───────────────────────
function gearPath(teeth: number, R: number, depth: number): string {
  const pts: string[] = [];
  for (let i = 0; i < teeth * 4; i++) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const r = i % 4 === 0 || i % 4 === 1 ? R : R - depth;
    pts.push(`${(Math.cos(a) * r).toFixed(1)},${(Math.sin(a) * r).toFixed(1)}`);
  }
  return `M${pts.join('L')}Z`;
}
function Gears() {
  const gears = [
    { x: '2%', y: '4%', R: 190, t: 20, s: 40, dir: 1 },
    { x: '15%', y: '30%', R: 105, t: 12, s: 26, dir: -1 },
    { x: '98%', y: '2%', R: 210, t: 22, s: 50, dir: -1 },
    { x: '86%', y: '30%', R: 95, t: 11, s: 22, dir: 1 },
    { x: '1%', y: '98%', R: 200, t: 21, s: 46, dir: -1 },
    { x: '99%', y: '97%', R: 175, t: 19, s: 38, dir: 1 },
    { x: '88%', y: '70%', R: 85, t: 10, s: 20, dir: -1 },
    { x: '13%', y: '72%', R: 90, t: 11, s: 24, dir: 1 },
  ];
  return (
    <>
      {gears.map((g, i) => (
        <svg key={i} className="absolute gear-spin" viewBox={`${-g.R - 4} ${-g.R - 4} ${2 * g.R + 8} ${2 * g.R + 8}`}
          style={{ left: g.x, top: g.y, width: g.R * 2, height: g.R * 2, transform: 'translate(-50%,-50%)', animationDuration: `${g.s}s`, animationDirection: g.dir > 0 ? 'normal' : 'reverse' }} aria-hidden>
          <path d={gearPath(g.t, g.R, g.R * 0.16)} fill="#9a6631" stroke="#3b2210" strokeWidth="4" opacity=".9" />
          <circle r={g.R * 0.55} fill="none" stroke="#3b2210" strokeWidth="5" opacity=".6" />
          <circle r={g.R * 0.18} fill="#3b2210" opacity=".8" />
          {Array.from({ length: 6 }, (_, k) => {
            const a = (k / 6) * Math.PI * 2;
            return <line key={k} x1={Math.cos(a) * g.R * 0.2} y1={Math.sin(a) * g.R * 0.2} x2={Math.cos(a) * g.R * 0.55} y2={Math.sin(a) * g.R * 0.55} stroke="#3b2210" strokeWidth="7" opacity=".55" />;
          })}
        </svg>
      ))}
    </>
  );
}

// ── Retro grid 80s ──────────────────────────────────────────
function RetroGrid() {
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden" style={{ background: 'linear-gradient(180deg,#070a2b 0%,#151046 45%,#2a0f4d 58%,#0b0a2a 100%)' }}>
      <div className="absolute inset-x-0 top-0 h-[55%] opacity-25"
        style={{ backgroundImage: 'linear-gradient(#5ee7ff22 1px,transparent 1px),linear-gradient(90deg,#5ee7ff22 1px,transparent 1px)', backgroundSize: '60px 60px' }} />
      <div className="absolute left-1/2 top-[52%] w-[70vw] h-[30vh] -translate-x-1/2 -translate-y-1/2 rounded-full blur-3xl opacity-50" style={{ background: 'radial-gradient(#ff4fd8,transparent 70%)' }} />
      <div className="absolute inset-x-[-50%] bottom-[-10%] h-[62%] origin-top retro-floor"
        style={{
          transform: 'perspective(420px) rotateX(62deg)',
          backgroundImage: 'linear-gradient(#5ee7ff 2px,transparent 2px),linear-gradient(90deg,#5ee7ff 2px,transparent 2px)',
          backgroundSize: '80px 80px',
          maskImage: 'linear-gradient(180deg,transparent,black 30%)',
          WebkitMaskImage: 'linear-gradient(180deg,transparent,black 30%)',
          opacity: 0.7,
        }} />
      <div className="absolute inset-x-0 top-[48%] h-[3px] bg-[#ff4fd8] shadow-[0_0_20px_6px_#ff4fd8aa]" />
    </div>
  );
}

// ── Neón cyberpunk ──────────────────────────────────────────
function Neon() {
  const wave = (amp: number, len: number, y: number) => {
    let d = `M0 ${y}`;
    for (let x = 0; x <= 3200; x += 20) d += ` L${x} ${(y + Math.sin((x / len) * Math.PI * 2) * amp * Math.sin(x / 900)).toFixed(1)}`;
    return d;
  };
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden" style={{ background: 'radial-gradient(circle at 50% 45%,#0d1a3d,#050816 75%)' }}>
      <div className="absolute inset-0 opacity-30"
        style={{ backgroundImage: 'linear-gradient(#3ad1ff18 1px,transparent 1px),linear-gradient(90deg,#3ad1ff18 1px,transparent 1px)', backgroundSize: '44px 44px' }} />
      <svg className="absolute left-0 top-0 h-full w-[200%] neon-drift" viewBox="0 0 3200 900" preserveAspectRatio="none" aria-hidden>
        <defs>
          <filter id="nglow"><feGaussianBlur stdDeviation="5" result="b" /><feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        <g fill="none" filter="url(#nglow)" strokeWidth="3">
          <path d={wave(110, 520, 430)} stroke="#ff3fd2" opacity=".75" />
          <path d={wave(80, 380, 450)} stroke="#38e8ff" opacity=".7" />
          <path d={wave(140, 700, 470)} stroke="#7b6bff" opacity=".55" />
        </g>
        <g fill="none" stroke="#38e8ff" strokeWidth="3" opacity=".45">
          <path d="M120 140 L260 140 L300 100 L420 100" /><path d="M2900 160 L2760 160 L2720 120 L2600 120" />
          <path d="M160 780 L300 780 L340 740" /><path d="M1500 120 L1640 120" />
          <rect x="1300" y="740" width="60" height="40" /><circle cx="420" cy="100" r="6" />
        </g>
      </svg>
    </div>
  );
}

// ── Retro arcade 16-bit: tablero con palos ──────────────────
function Arcade() {
  const svg = encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='240' height='240'>
    <rect width='240' height='240' fill='#0f3c46'/><rect width='120' height='120' fill='#145060'/><rect x='120' y='120' width='120' height='120' fill='#145060'/>
    <g fill='#1d6878' font-family='monospace' font-size='70' text-anchor='middle'>
      <text x='60' y='84'>♠</text><text x='180' y='84'>♥</text><text x='60' y='204'>♦</text><text x='180' y='204'>♣</text>
    </g></svg>`);
  return (
    <div className="fixed inset-0 -z-10 overflow-hidden arcade-scroll"
      style={{ backgroundImage: `url("data:image/svg+xml,${svg}")`, backgroundSize: '240px 240px', imageRendering: 'pixelated' }}>
      <div className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 45%,transparent 40%,rgba(0,0,0,.55))' }} />
    </div>
  );
}
