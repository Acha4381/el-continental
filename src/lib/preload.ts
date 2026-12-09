// Descarga todas las cartas al abrir la web para que nunca aparezcan en blanco durante la partida.
import { BACKS, backUrl, getPrefs, subscribePrefs } from './prefs';

const keep: HTMLImageElement[] = []; // mantener referencias para que el navegador no las descarte

function load(src: string) {
  const img = new Image();
  img.decoding = 'async';
  img.src = src;
  keep.push(img);
  // decode() deja la imagen lista para pintarse al instante
  void img.decode?.().catch(() => undefined);
}

export function preloadCards() {
  const done = new Set<string>();
  const add = (src: string) => { if (!done.has(src)) { done.add(src); load(src); } };
  add('/logo-continental.png');
  add(backUrl(getPrefs().back));
  for (const s of ['S', 'H', 'D', 'C']) {
    for (let r = 1; r <= 13; r++) add(`/cards/faces/${s}${r}.webp`);
    add(`/cards/faces/joker-${s}.webp`);
  }
  // el reverso elegido primero; los demás (para Ajustes) después, sin prisa
  setTimeout(() => BACKS.forEach((b) => add(backUrl(b.id))), 3000);
  subscribePrefs(() => add(backUrl(getPrefs().back)));
}
