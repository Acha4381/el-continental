// ─────────────────────────────────────────────────────────────
//  Sonido sintetizado con Web Audio API (sin ficheros de audio).
//  Efectos suaves "de mesa de cartas" (deslizar carta, fichas, campanitas)
//  y una música lounge generativa original. Cada jugador puede activar o
//  desactivar efectos y música desde Ajustes (lib/prefs.ts).
// ─────────────────────────────────────────────────────────────
import { getPrefs, setPrefs, subscribePrefs } from './prefs';

export type SfxName =
  | 'select' | 'draw' | 'discard' | 'puedo' | 'down' | 'attach' | 'joker'
  | 'roundEnd' | 'window' | 'error' | 'click' | 'win' | 'tick';

const N = (n: number) => 440 * Math.pow(2, (n - 69) / 12); // MIDI → Hz

class Sound {
  private ctx: AudioContext | null = null;
  private out: GainNode | null = null; // efectos
  private musicOut: GainNode | null = null;
  private wet: GainNode | null = null;
  private musicTimer: number | null = null;
  private nextBar = 0;
  private bar = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    subscribePrefs(() => this.applyPrefs());
    // los navegadores exigen un gesto del usuario para empezar a sonar
    const unlock = () => {
      this.ensure();
      this.applyPrefs();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
  }

  // ── compatibilidad con la API anterior ──
  /** Silencio rápido: apaga efectos y música sin tocar los ajustes. */
  get muted() { return getPrefs().muted; }
  setMuted(m: boolean) { setPrefs({ muted: m }); }
  onMute(l: (m: boolean) => void) { return subscribePrefs(() => l(getPrefs().muted)); }

  private ensure(): AudioContext | null {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    const ctx = new AC();
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.connect(ctx.destination);
    // reverberación sencilla: retardo con realimentación filtrada
    const delay = ctx.createDelay();
    delay.delayTime.value = 0.13;
    const fb = ctx.createGain();
    fb.gain.value = 0.32;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 2600;
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.22;
    this.wet.connect(delay);
    delay.connect(lp).connect(fb).connect(delay);
    lp.connect(comp);
    this.out = ctx.createGain();
    this.out.connect(comp);
    this.out.connect(this.wet);
    this.musicOut = ctx.createGain();
    this.musicOut.gain.value = 0;
    this.musicOut.connect(comp);
    this.applyPrefs();
    return ctx;
  }

  private applyPrefs() {
    const p = getPrefs();
    if (!this.ctx || !this.out || !this.musicOut) return;
    const t = this.ctx.currentTime;
    this.out.gain.setTargetAtTime(p.sfx && !p.muted ? 0.55 * p.volume : 0, t, 0.02);
    this.musicOut.gain.setTargetAtTime(p.music && !p.muted ? 0.2 * p.volume : 0, t, 0.3);
    if (p.music && !p.muted) this.startMusic();
    else this.stopMusic();
  }

  // ── piezas básicas ──
  private tone(dest: AudioNode, freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.4, slideTo?: number, attack = 0.005) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + start;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(dest);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  private noise(start: number, dur: number, vol: number, type: BiquadFilterType, f0: number, f1?: number) {
    const ctx = this.ctx!;
    const t0 = ctx.currentTime + start;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = 1.2;
    f.frequency.setValueAtTime(f0, t0);
    if (f1) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = ctx.createGain();
    g.gain.value = vol;
    src.connect(f).connect(g).connect(this.out!);
    src.start(t0);
  }

  /** "tin" de ficha/moneda */
  private chip(start: number, pitch = 1, vol = 0.22) {
    this.tone(this.out!, 2093 * pitch, start, 0.18, 'sine', vol);
    this.tone(this.out!, 3136 * pitch, start, 0.09, 'sine', vol * 0.45);
  }

  play(name: SfxName) {
    const pr = getPrefs();
    if (!pr.sfx || pr.muted) return;
    const ctx = this.ensure();
    if (!ctx || !this.out) return;
    const o = this.out;
    switch (name) {
      case 'click':
        this.tone(o, 520, 0, 0.07, 'sine', 0.3, 780);
        break;
      case 'select': // carta que se levanta
        this.noise(0, 0.05, 0.25, 'highpass', 3000);
        this.tone(o, 660, 0, 0.08, 'triangle', 0.22, 990);
        break;
      case 'tick':
        this.chip(0, 1.2, 0.12);
        break;
      case 'draw': // carta que se desliza del mazo
        this.noise(0, 0.13, 0.5, 'bandpass', 1500, 5200);
        this.tone(o, 340, 0.09, 0.07, 'sine', 0.25, 260);
        break;
      case 'discard': // carta que cae sobre el tapete
        this.noise(0, 0.07, 0.6, 'lowpass', 1800, 500);
        this.tone(o, 190, 0, 0.12, 'triangle', 0.45, 120);
        break;
      case 'window':
        this.tone(o, N(84), 0, 0.35, 'sine', 0.18);
        this.tone(o, N(88), 0.08, 0.35, 'sine', 0.16);
        break;
      case 'puedo': // ¡PUEDO!: escalada brillante + fichas
        [72, 76, 79, 84, 88, 91].forEach((n, i) => this.tone(o, N(n), i * 0.045, 0.28, 'triangle', 0.22));
        for (let i = 0; i < 5; i++) this.chip(0.25 + i * 0.05, 1 + i * 0.06, 0.13);
        break;
      case 'down': // bajar jugada: acorde cálido + fichas
        [48, 55, 60, 64, 67].forEach((n) => this.tone(o, N(n), 0, 0.9, 'triangle', 0.12, undefined, 0.03));
        [72, 76, 79].forEach((n, i) => this.tone(o, N(n), 0.12 + i * 0.07, 0.4, 'sine', 0.16));
        for (let i = 0; i < 4; i++) this.chip(0.35 + i * 0.07, 1 + i * 0.04, 0.12);
        break;
      case 'attach':
        this.noise(0, 0.05, 0.35, 'lowpass', 2200, 700);
        this.chip(0.03, 0.9, 0.16);
        break;
      case 'joker': // brillo mágico
        this.tone(o, N(72), 0, 0.6, 'sine', 0.18, N(96));
        for (let i = 0; i < 10; i++) this.tone(o, N(88 + Math.floor(Math.random() * 12)), 0.1 + i * 0.05, 0.25, 'sine', 0.08);
        break;
      case 'roundEnd': // cascada de fichas
        for (let i = 0; i < 9; i++) this.chip(i * (0.11 - i * 0.008), 0.9 + i * 0.03, 0.16);
        [53, 57, 60, 65].forEach((n) => this.tone(o, N(n), 0.6, 1.1, 'triangle', 0.1, undefined, 0.05));
        break;
      case 'win':
        [[60, 64, 67], [62, 65, 69], [64, 67, 72], [65, 69, 72, 77]].forEach((ch, k) =>
          ch.forEach((n) => this.tone(o, N(n), k * 0.28, k === 3 ? 1.4 : 0.3, 'triangle', 0.13, undefined, 0.02)));
        for (let i = 0; i < 12; i++) this.chip(0.9 + i * 0.06, 1 + (i % 4) * 0.1, 0.1);
        break;
      case 'error':
        this.tone(o, 220, 0, 0.18, 'sine', 0.35, 140);
        break;
    }
  }

  // ── Música lounge generativa (original) ──
  // Progresión de 8 compases: Dm9 · G13 · Cmaj9 · Am9 · Fmaj7 · Em7 · Dm9 · E7
  private static CHORDS = [
    [50, 57, 60, 64, 65], [43, 53, 59, 64, 69], [48, 55, 59, 62, 64], [45, 55, 60, 64, 71],
    [41, 52, 57, 60, 64], [40, 50, 55, 59, 62], [50, 57, 60, 64, 65], [40, 50, 56, 59, 62],
  ];
  private static BPM = 84;

  private startMusic() {
    if (!this.ctx || this.musicTimer !== null) return;
    this.nextBar = this.ctx.currentTime + 0.1;
    const barLen = (60 / Sound.BPM) * 4;
    const schedule = () => {
      const ctx = this.ctx!;
      while (this.nextBar < ctx.currentTime + 1.5) {
        this.playBar(this.nextBar, this.bar % 8, barLen);
        this.nextBar += barLen;
        this.bar++;
      }
    };
    schedule();
    this.musicTimer = window.setInterval(schedule, 400);
  }

  private stopMusic() {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  private playBar(t: number, idx: number, barLen: number) {
    const ctx = this.ctx!;
    const out = this.musicOut!;
    const beat = barLen / 4;
    const chord = Sound.CHORDS[idx];
    const at = (start: number) => start - ctx.currentTime;
    // pad suave
    const pad = ctx.createBiquadFilter();
    pad.type = 'lowpass';
    pad.frequency.value = 1100;
    pad.connect(out);
    chord.slice(1).forEach((n) => {
      [0, 4].forEach((det) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.value = N(n);
        osc.detune.value = det;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.05, t + 0.4);
        g.gain.linearRampToValueAtTime(0.0001, t + barLen + 0.2);
        osc.connect(g).connect(pad);
        osc.start(t);
        osc.stop(t + barLen + 0.3);
      });
    });
    // bajo: fundamental en 1 y 3, quinta de paso en el 4
    const root = chord[0] - 12 >= 28 ? chord[0] - 12 : chord[0];
    [[0, root], [2, root], [3.5, root + 7]].forEach(([b, n]) => this.tone(out, N(n), at(t + b * beat), beat * 1.6, 'sine', 0.35, undefined, 0.01));
    // escobillas en los contratiempos
    for (let b = 0; b < 4; b++) {
      const len = Math.floor(ctx.sampleRate * 0.06);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 6000;
      const g = ctx.createGain();
      g.gain.value = 0.05;
      src.connect(hp).connect(g).connect(out);
      src.start(t + (b + 0.5) * beat);
    }
    // campanita ocasional
    if (idx % 2 === 1) {
      const top = chord[chord.length - 1] + 12;
      [0, 1.5, 2.5].forEach((b, i) => this.tone(out, N(top - i * 3), at(t + b * beat), 0.9, 'sine', 0.06));
    }
  }
}

export const sfx = new Sound();
