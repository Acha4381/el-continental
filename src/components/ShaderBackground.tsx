import { useEffect, useRef } from 'react';

// Paletas por ronda: [base, remolino, acento]
const PALETTES: [number, number, number][][] = [
  [[0.03, 0.2, 0.15], [0.05, 0.42, 0.3], [0.75, 0.1, 0.18]], // 0: menú / ronda 1 esmeralda
  [[0.03, 0.2, 0.15], [0.05, 0.42, 0.3], [0.75, 0.1, 0.18]],
  [[0.03, 0.12, 0.25], [0.07, 0.3, 0.55], [0.8, 0.15, 0.2]], // azul profundo
  [[0.04, 0.18, 0.22], [0.05, 0.45, 0.45], [0.85, 0.35, 0.12]], // turquesa + ámbar
  [[0.08, 0.06, 0.22], [0.25, 0.14, 0.5], [0.85, 0.1, 0.3]], // violeta
  [[0.02, 0.16, 0.1], [0.12, 0.4, 0.15], [0.9, 0.6, 0.1]], // bosque + oro
  [[0.15, 0.03, 0.06], [0.45, 0.07, 0.12], [0.1, 0.5, 0.45]], // carmesí
  [[0.02, 0.06, 0.18], [0.1, 0.18, 0.45], [0.95, 0.75, 0.2]], // final: noche + oro
];

const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p,0.0,1.0); }`;
const FRAG = `
precision mediump float;
uniform float t;
uniform vec2 res;
uniform vec3 c1; uniform vec3 c2; uniform vec3 c3;
uniform float mode;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float stars(vec2 uv){
  vec2 g = uv * 55.0; vec2 id = floor(g); vec2 f = fract(g) - 0.5;
  float h = hash(id);
  float tw = 0.55 + 0.45 * sin(t * 2.0 + h * 40.0);
  return step(0.985, h) * smoothstep(0.13, 0.0, length(f)) * tw;
}
vec2 warp(vec2 p, float k){
  for (int i = 0; i < 4; i++) p += vec2(sin(p.y*1.25 + t*0.27), cos(p.x*1.05 - t*0.21)) * k;
  return p;
}
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*res) / min(res.x, res.y);
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  vec3 col;
  if (mode < 0.5) {
    // remolino tipo lámpara de lava (el original)
    a += 2.2*(1.2 - r) + t*0.09;
    vec2 p = vec2(cos(a), sin(a)) * r * 3.2;
    for (int i = 0; i < 5; i++) p += vec2(sin(p.y*1.25 + t*0.27), cos(p.x*1.05 - t*0.21)) * 0.42;
    float v = 0.5 + 0.5*sin(length(p)*2.1 - t*0.45);
    float w = 0.5 + 0.5*sin(p.x*1.6 + p.y*0.85 + t*0.12);
    col = mix(c1, c2, smoothstep(0.1, 0.9, v));
    col = mix(col, c3, smoothstep(0.78, 0.99, w) * 0.6);
    col *= 0.72 + 0.28*smoothstep(1.3, 0.0, r);
    col += 0.06 * smoothstep(0.6, 1.0, v) * c3;
  } else if (mode < 1.5) {
    // vórtice de brazos en espiral
    vec2 q = warp(uv * 2.0, 0.16);
    float rr = length(q) + 0.001; float aa = atan(q.y, q.x);
    float b = sin(aa*3.0 + log(rr)*5.0 - t*0.35);
    float b2 = sin(aa*5.0 + log(rr)*9.0 - t*0.5);
    float v = smoothstep(-0.3, 0.9, b) * 0.75 + 0.25 * smoothstep(0.2, 1.0, b2);
    col = mix(c1, c2, v);
    col = mix(col, c3, smoothstep(0.86, 1.0, b) * 0.55);
    col *= 0.62 + 0.38*smoothstep(1.4, 0.0, r);
  } else if (mode < 2.5) {
    // nebulosa con estrellas
    vec2 q = warp(uv * 2.6, 0.45);
    vec2 q2 = warp(uv * 4.1 + 7.0, 0.3);
    float n1 = 0.5 + 0.5*sin(q.x*1.1 + q.y*0.9 + t*0.05);
    float n2 = 0.5 + 0.5*sin(q2.x*0.8 - q2.y*1.2 - t*0.07);
    float n3 = 0.5 + 0.5*sin(length(q - q2)*1.5);
    col = c1;
    col = mix(col, c2, smoothstep(0.35, 0.95, n1) * 0.75);
    col = mix(col, c3, smoothstep(0.45, 1.0, n2 * n3) * 0.65);
    col += c2 * 0.25 * smoothstep(0.7, 1.0, n1 * n2);
    col *= 0.75 + 0.25*smoothstep(1.4, 0.0, r);
    col += vec3(stars(uv) + stars(uv*1.7 + 3.1) * 0.6);
  } else if (mode < 3.5) {
    // sol de medianoche: rayos dorados en espiral
    float aa = a + log(r + 0.02)*1.8 - t*0.06;
    float rays = pow(0.5 + 0.5*sin(aa*22.0), 6.0);
    float rays2 = pow(0.5 + 0.5*sin(aa*9.0 + 1.0), 3.0);
    col = mix(c1, c2, rays2 * 0.6);
    col = mix(col, c3, rays * smoothstep(1.3, 0.1, r) * 0.8);
    col += c3 * 0.35 * smoothstep(0.45, 0.0, r);
    col += stars(uv) * 0.7 * c3;
    col *= 0.7 + 0.3*smoothstep(1.4, 0.0, r);
  } else {
    // tormenta cósmica: vórtice + estrellas + relámpagos
    vec2 q = warp(uv * 2.0, 0.15);
    float rr = length(q) + 0.001; float aa = atan(q.y, q.x);
    float b = sin(aa*2.0 + log(rr)*4.0 - t*0.4);
    col = mix(c1, c2, smoothstep(-0.4, 1.0, b));
    col += vec3(stars(uv) * 0.8);
    float flash = pow(max(0.0, sin(t*0.9) * sin(t*2.3 + 1.0)), 10.0);
    vec2 l = uv * 3.0;
    float seed = floor(t * 0.45);
    float bolt = abs(l.x - 1.6*sin(seed*3.7) + 0.35*sin(l.y*3.0 + seed*7.0) + 0.15*sin(l.y*11.0 + seed));
    col += c3 * smoothstep(0.05, 0.0, bolt) * flash * 2.2;
    col += c3 * 0.22 * flash;
    col *= 0.65 + 0.35*smoothstep(1.4, 0.0, r);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

export interface ShaderPreset { colors: [number, number, number][]; mode: number }

/** Fondo hipnótico en WebGL (shader propio), cambia de paleta con la ronda (o usa un estilo fijo). */
export function ShaderBackground({ round = 0, preset }: { round?: number; preset?: ShaderPreset }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const target = useRef(preset?.colors ?? PALETTES[0]);
  const modeRef = useRef(preset?.mode ?? 0);

  useEffect(() => {
    target.current = preset?.colors ?? PALETTES[Math.min(Math.max(round, 0), 7)];
    modeRef.current = preset?.mode ?? 0;
  }, [round, preset]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const gl = canvas.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) return; // fallback: el gradiente CSS del contenedor
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return;
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uT = gl.getUniformLocation(prog, 't');
    const uRes = gl.getUniformLocation(prog, 'res');
    const uC = [gl.getUniformLocation(prog, 'c1'), gl.getUniformLocation(prog, 'c2'), gl.getUniformLocation(prog, 'c3')];
    const uMode = gl.getUniformLocation(prog, 'mode');
    const cur = target.current.map((c) => c.slice()) as number[][];

    const SCALE = 0.5; // media resolución: suave y ligero
    const resize = () => {
      canvas.width = Math.max(1, Math.floor(window.innerWidth * SCALE));
      canvas.height = Math.max(1, Math.floor(window.innerHeight * SCALE));
      gl.viewport(0, 0, canvas.width, canvas.height);
    };
    resize();
    window.addEventListener('resize', resize);

    let raf = 0;
    const start = performance.now();
    let last = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 1000 / 40) return; // ~40 fps es suficiente
      last = now;
      for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) cur[i][k] += (target.current[i][k] - cur[i][k]) * 0.03;
      gl.uniform1f(uT, (now - start) / 1000);
      gl.uniform2f(uRes, canvas.width, canvas.height);
      gl.uniform1f(uMode, modeRef.current);
      uC.forEach((u, i) => gl.uniform3f(u, cur[i][0], cur[i][1], cur[i][2]));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div className="fixed inset-0 -z-10 bg-[radial-gradient(circle_at_50%_40%,#16443a,#0b1f1a_70%)]">
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  );
}

/** Scanlines + viñeta + parpadeo sutil. No intercepta el ratón. */
export function CRTOverlay() {
  return (
    <>
      <div className="crt pointer-events-none fixed inset-0 z-[100] animate-flicker" aria-hidden />
      <div className="crt-bezel" aria-hidden />
    </>
  );
}
