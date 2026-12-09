// Preferencias personales de cada jugador (solo afectan a lo que ve/oye él). Se guardan en el navegador.
import { useSyncExternalStore } from 'react';

export interface Prefs {
  back: string; // reverso elegido
  sfx: boolean; // efectos de sonido
  music: boolean; // música de fondo
  volume: number; // 0..1
  muted: boolean; // silencio rápido (efectos y música)
}

export const BACKS: { id: string; name: string }[] = [
  { id: 'continental', name: 'El Continental' },
  { id: 'celestial', name: 'Celestial' },
  { id: 'royal', name: 'Royal Recorte' },
  { id: 'geometrico', name: 'Geométrico' },
  { id: 'eclipse', name: 'Eclipse Solar' },
  { id: 'nautilus', name: 'Nautilus Deco' },
  { id: 'amuleto', name: 'Amuleto' },
  { id: 'fenix', name: 'Fénix' },
  { id: 'prisma', name: 'Prisma' },
  { id: 'laberinto', name: 'Laberinto' },
  { id: 'bufon', name: 'Bufón Celestial' },
  { id: 'imperio', name: 'Imperio' },
  { id: 'jester', name: 'Jester Diamond' },
  { id: 'dragon', name: 'Dragon Emblem' },
];

const KEY = 'continental.prefs';
const DEFAULTS: Prefs = { back: 'continental', sfx: true, music: false, volume: 0.7, muted: false };

function load(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    // compatibilidad con la versión anterior (solo había "silenciar")
    const oldMuted = localStorage.getItem('continental.muted') === '1';
    const p = raw ? { ...DEFAULTS, ...JSON.parse(raw) } : { ...DEFAULTS, sfx: !oldMuted };
    if (!BACKS.some((b) => b.id === p.back)) p.back = DEFAULTS.back;
    return p;
  } catch {
    return { ...DEFAULTS };
  }
}

let current: Prefs = typeof localStorage !== 'undefined' ? load() : { ...DEFAULTS };
const listeners = new Set<() => void>();

export function getPrefs(): Prefs {
  return current;
}

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* ignore */ }
  listeners.forEach((l) => l());
}

export function subscribePrefs(l: () => void) {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribePrefs, getPrefs, getPrefs);
}

export const backUrl = (id: string) => `/backs/${id}.webp`;
