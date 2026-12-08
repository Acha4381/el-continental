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
void main(){
  vec2 uv = (gl_FragCoord.xy - 0.5*res) / min(res.x, res.y);
  float r = length(uv);
  float a = atan(uv.y, uv.x);
  a += 2.2*(1.2 - r) + t*0.09;
  vec2 p = vec2(cos(a), sin(a)) * r * 3.2;
  for (int i = 0; i < 5; i++) {
    p += vec2(sin(p.y*1.25 + t*0.27), cos(p.x*1.05 - t*0.21)) * 0.42;
  }
  float v = 0.5 + 0.5*sin(length(p)*2.1 - t*0.45);
  float w = 0.5 + 0.5*sin(p.x*1.6 + p.y*0.85 + t*0.12);
  vec3 col = mix(c1, c2, smoothstep(0.1, 0.9, v));
  col = mix(col, c3, smoothstep(0.78, 0.99, w) * 0.6);
  col *= 0.72 + 0.28*smoothstep(1.3, 0.0, r);
  // brillo suave tipo lámpara de lava
  col += 0.06 * smoothstep(0.6, 1.0, v) * c3;
  gl_FragColor = vec4(col, 1.0);
}`;

/** Fondo hipnótico en WebGL (shader propio), cambia de paleta con la ronda. */
export function ShaderBackground({ round = 0 }: { round?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const target = useRef(PALETTES[0]);

  useEffect(() => {
    target.current = PALETTES[Math.min(Math.max(round, 0), 7)];
  }, [round]);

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
