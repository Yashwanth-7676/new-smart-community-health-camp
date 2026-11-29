"use client";

import { useEffect, useRef, type MutableRefObject } from "react";

export type AuroraThemeVec4 = [number, number, number, number];

interface AuroraGridCanvasProps {
  intensity: number;
  maxDpr: number;
  animate: boolean;
  isMobile: boolean;
  themeTargetRef: MutableRefObject<AuroraThemeVec4>;
  onContextLost?: () => void;
}

const QUAD_VERTEX = `
attribute vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

const AURORA_FRAGMENT = `
precision mediump float;

uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uMouse;
uniform float uScroll;
uniform float uIntensity;
uniform vec4 uThemeMix;

void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float minDim = min(uResolution.x, uResolution.y);
  vec2 p = (gl_FragCoord.xy - 0.5 * uResolution.xy) / max(1.0, minDim);

  vec2 drift = vec2(uMouse.x * 0.055, -uScroll * 0.22 + uMouse.y * 0.04);
  vec2 q = p + drift;

  // Flowing Aurora Curtain 1 (Cyan <-> Mint / Violet adjacent)
  float wave1 = sin(q.x * 1.35 + uTime * 0.16 + 0.5 * sin(q.x * 2.05 - uTime * 0.11)) * 0.28 + 0.18;
  float d1 = abs(q.y - wave1);
  float shimmer1 = 0.72 + 0.28 * sin(q.x * 5.0 + sin(q.y * 2.4 + uTime * 0.18) + uTime * 0.14);
  float band1 = exp(-d1 * 2.05) * shimmer1;

  // Flowing Aurora Curtain 2 (Violet <-> Magenta / Coral on Camps)
  float wave2 = cos(q.x * 1.1 - uTime * 0.13 + 0.45 * cos(q.x * 1.7 + uTime * 0.09)) * 0.30 - 0.12;
  float d2 = abs(q.y - wave2);
  float shimmer2 = 0.72 + 0.28 * cos(q.x * 4.4 - cos(q.y * 2.1 - uTime * 0.16) - uTime * 0.12);
  float band2 = exp(-d2 * 1.9) * shimmer2;

  // High subtle diagonal ribbon 3
  float wave3 = sin((q.x + q.y * 0.42) * 1.55 - uTime * 0.11) * 0.24;
  float band3 = exp(-abs(q.y - wave3) * 2.55) * 0.72;

  // Pure adjacent palette (never cross-muddy)
  vec3 base = vec3(0.031, 0.051, 0.094);      // #080D18
  vec3 cyan = vec3(0.000, 0.851, 1.000);      // #00D9FF
  vec3 mint = vec3(0.176, 0.831, 0.627);      // #2DD4A0
  vec3 violet = vec3(0.545, 0.361, 0.965);    // #8B5CF6
  vec3 magenta = vec3(0.910, 0.475, 0.976);   // #E879F9
  vec3 coral = vec3(1.000, 0.420, 0.357);     // #FF6B5B

  float heroW = uThemeMix.x;
  float aboutW = uThemeMix.y;
  float mintW = uThemeMix.z;
  float coralW = uThemeMix.w;

  // Curtain 1 stays on cool mint -> cyan -> violet arc
  vec3 col1Base = mix(cyan, mint, clamp(mintW * 0.88 + 0.22 * sin(q.x + uTime * 0.08), 0.0, 1.0));
  vec3 col1 = mix(col1Base, violet, clamp(aboutW * 0.65, 0.0, 0.72));

  // Curtain 2 moves cleanly along violet -> magenta -> coral (adjacent warm arc)
  vec3 col2Violet = mix(violet, magenta, clamp(0.45 + 0.4 * sin(q.x * 1.3 - uTime * 0.1), 0.0, 1.0));
  vec3 col2 = mix(col2Violet, mix(magenta, coral, 0.62), clamp(coralW * 0.92, 0.0, 1.0));

  // Subtle ribbon 3 bridges cyan/violet cleanly
  vec3 col3 = mix(cyan, magenta, clamp(0.35 + aboutW * 0.45 - mintW * 0.2 + heroW * 0.1, 0.0, 1.0));

  vec3 ribbon = col1 * band1 * (0.34 + 0.10 * mintW)
              + col2 * band2 * (0.36 + 0.11 * aboutW + 0.10 * coralW)
              + col3 * band3 * 0.18;

  // Radial vignette preserves deep #080D18 framing & text legibility
  float rad = length((uv - 0.5) * vec2(1.12, 1.0));
  float vignette = 1.0 - smoothstep(0.32, 0.96, rad) * 0.50;

  // Micro film grain removes dark gradient banding
  float grain = (fract(sin(dot(gl_FragCoord.xy + mod(uTime * 11.3, 97.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.018;

  vec3 color = base + min(ribbon * uIntensity * vignette, vec3(0.46 * uIntensity + 0.04)) + grain * uIntensity;
  gl_FragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;

const GRID_VERTEX = `
attribute vec2 aPos;
attribute float aAlpha;
attribute float aPointSize;
attribute vec3 aColor;

uniform float uDpr;

varying float vAlpha;
varying vec3 vColor;

void main() {
  vAlpha = aAlpha;
  vColor = aColor;
  gl_Position = vec4(aPos, 0.0, 1.0);
  gl_PointSize = aPointSize * uDpr;
}
`;

const GRID_POINT_FRAGMENT = `
precision mediump float;
varying float vAlpha;
varying vec3 vColor;

void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float dist = length(c) * 2.0;
  if (dist > 1.0) discard;
  float glow = exp(-dist * dist * 4.2);
  float core = smoothstep(0.45, 0.0, dist) * 0.55;
  gl_FragColor = vec4(vColor, clamp((glow + core) * vAlpha, 0.0, 1.0));
}
`;

const GRID_LINE_FRAGMENT = `
precision mediump float;
varying float vAlpha;
varying vec3 vColor;

void main() {
  gl_FragColor = vec4(vColor, vAlpha);
}
`;

interface GridNode {
  x: number;
  y: number;
  depth: number;
  phase: number;
  colorIndex: number; // 0 cyan, 1 mint, 2 violet, 3 coral
}

interface GridEdge {
  a: number;
  b: number;
}

interface GridPulse {
  edgeIndex: number;
  speed: number;
  offset: number;
  colorIndex: number;
}

const NODE_SEEDS: ReadonlyArray<GridNode> = [
  { x: -0.82, y: 0.68, depth: 0.65, phase: 0.3, colorIndex: 0 },
  { x: -0.58, y: 0.42, depth: 0.85, phase: 1.1, colorIndex: 2 },
  { x: -0.76, y: 0.05, depth: 0.55, phase: 2.0, colorIndex: 1 },
  { x: -0.42, y: 0.72, depth: 0.75, phase: 2.8, colorIndex: 0 },
  { x: -0.18, y: 0.52, depth: 0.9, phase: 0.7, colorIndex: 2 },
  { x: 0.14, y: 0.74, depth: 0.6, phase: 1.7, colorIndex: 1 },
  { x: 0.46, y: 0.58, depth: 0.95, phase: 2.4, colorIndex: 0 },
  { x: 0.78, y: 0.64, depth: 0.7, phase: 3.1, colorIndex: 2 },
  { x: 0.86, y: 0.22, depth: 0.8, phase: 0.9, colorIndex: 3 },
  { x: 0.62, y: 0.14, depth: 1.0, phase: 1.8, colorIndex: 0 },
  { x: 0.28, y: 0.24, depth: 0.5, phase: 2.9, colorIndex: 1 },
  { x: -0.05, y: 0.12, depth: 0.45, phase: 3.6, colorIndex: 2 },
  { x: -0.34, y: -0.16, depth: 0.7, phase: 0.4, colorIndex: 0 },
  { x: -0.72, y: -0.38, depth: 0.9, phase: 1.5, colorIndex: 2 },
  { x: -0.44, y: -0.64, depth: 0.6, phase: 2.2, colorIndex: 1 },
  { x: -0.08, y: -0.48, depth: 0.8, phase: 3.3, colorIndex: 0 },
  { x: 0.24, y: -0.32, depth: 0.75, phase: 0.8, colorIndex: 3 },
  { x: 0.54, y: -0.56, depth: 0.9, phase: 1.9, colorIndex: 2 },
  { x: 0.82, y: -0.34, depth: 0.65, phase: 2.6, colorIndex: 1 },
  { x: 0.16, y: -0.74, depth: 0.55, phase: 1.2, colorIndex: 0 },
];

const PALETTE_RGB: ReadonlyArray<[number, number, number]> = [
  [0.0, 0.851, 1.0], // cyan
  [0.176, 0.831, 0.627], // mint
  [0.545, 0.361, 0.965], // violet
  [1.0, 0.42, 0.357], // coral
];

function compileProgram(
  gl: WebGLRenderingContext,
  vsSource: string,
  fsSource: string
): WebGLProgram | null {
  const vs = gl.createShader(gl.VERTEX_SHADER);
  const fs = gl.createShader(gl.FRAGMENT_SHADER);
  if (!vs || !fs) return null;

  gl.shaderSource(vs, vsSource);
  gl.compileShader(vs);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  gl.shaderSource(fs, fsSource);
  gl.compileShader(fs);
  if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }

  const prog = gl.createProgram();
  if (!prog) return null;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

export default function AuroraGridCanvas({
  intensity,
  maxDpr,
  animate,
  isMobile,
  themeTargetRef,
  onContextLost,
}: AuroraGridCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const resumeLoopRef = useRef<(() => void) | null>(null);
  const propsRef = useRef({ intensity, maxDpr, animate, isMobile });
  propsRef.current = { intensity, maxDpr, animate, isMobile };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: "low-power",
      preserveDrawingBuffer: false,
    });

    if (!gl) {
      onContextLost?.();
      return;
    }

    const auroraProg = compileProgram(gl, QUAD_VERTEX, AURORA_FRAGMENT);
    const pointProg = compileProgram(gl, GRID_VERTEX, GRID_POINT_FRAGMENT);
    const lineProg = compileProgram(gl, GRID_VERTEX, GRID_LINE_FRAGMENT);
    if (!auroraProg || !pointProg || !lineProg) {
      onContextLost?.();
      return;
    }

    const activeNodes = propsRef.current.isMobile ? NODE_SEEDS.slice(0, 12) : NODE_SEEDS;
    const edges: GridEdge[] = [];
    for (let i = 0; i < activeNodes.length; i++) {
      for (let j = i + 1; j < activeNodes.length; j++) {
        const dx = activeNodes[i].x - activeNodes[j].x;
        const dy = activeNodes[i].y - activeNodes[j].y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.49 && edges.length < 34) {
          edges.push({ a: i, b: j });
        }
      }
    }

    const pulseCount = Math.min(propsRef.current.isMobile ? 4 : 7, edges.length);
    const pulses: GridPulse[] = Array.from({ length: pulseCount }, (_, idx) => ({
      edgeIndex: Math.floor((idx * edges.length) / Math.max(1, pulseCount)),
      speed: 0.14 + (idx % 3) * 0.04,
      offset: idx * 0.23,
      colorIndex: idx % 4,
    }));

    const quadBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );

    const nodeBuffer = gl.createBuffer();
    const lineBuffer = gl.createBuffer();
    const pulseBuffer = gl.createBuffer();

    const FLOAT_STRIDE = 7;
    const nodeData = new Float32Array(activeNodes.length * FLOAT_STRIDE);
    const lineData = new Float32Array(edges.length * 2 * FLOAT_STRIDE);
    const pulseData = new Float32Array(pulses.length * FLOAT_STRIDE);
    const screenX = new Float32Array(activeNodes.length);
    const screenY = new Float32Array(activeNodes.length);

    // Uniform & attrib lookups
    const aQuadPos = gl.getAttribLocation(auroraProg, "aPos");
    const uRes = gl.getUniformLocation(auroraProg, "uResolution");
    const uTime = gl.getUniformLocation(auroraProg, "uTime");
    const uMouse = gl.getUniformLocation(auroraProg, "uMouse");
    const uScroll = gl.getUniformLocation(auroraProg, "uScroll");
    const uIntensity = gl.getUniformLocation(auroraProg, "uIntensity");
    const uThemeMix = gl.getUniformLocation(auroraProg, "uThemeMix");

    const bindGridAttribs = (prog: WebGLProgram) => ({
      pos: gl.getAttribLocation(prog, "aPos"),
      alpha: gl.getAttribLocation(prog, "aAlpha"),
      size: gl.getAttribLocation(prog, "aPointSize"),
      color: gl.getAttribLocation(prog, "aColor"),
      dpr: gl.getUniformLocation(prog, "uDpr"),
    });
    const ptAttr = bindGridAttribs(pointProg);
    const lnAttr = bindGridAttribs(lineProg);

    let width = 1;
    let height = 1;
    let dpr = 1;
    const resize = () => {
      dpr = Math.min(1.5, propsRef.current.maxDpr, window.devicePixelRatio || 1);
      width = Math.max(1, Math.floor(window.innerWidth * dpr));
      height = Math.max(1, Math.floor(window.innerHeight * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
    };
    resize();
    window.addEventListener("resize", resize);

    let targetMouseX = 0;
    let targetMouseY = 0;
    let curMouseX = 0;
    let curMouseY = 0;
    const onMouseMove = (e: MouseEvent) => {
      targetMouseX = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
      targetMouseY = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1);
    };
    if (!propsRef.current.isMobile) {
      window.addEventListener("mousemove", onMouseMove, { passive: true });
    }

    let targetScroll = 0;
    let curScroll = 0;
    const onScroll = () => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      targetScroll = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const onLost = (e: Event) => {
      e.preventDefault();
      onContextLost?.();
    };
    canvas.addEventListener("webglcontextlost", onLost);

    const themeCur: AuroraThemeVec4 = [1, 0, 0, 0];
    let rafId = 0;
    let elapsed = 0;
    let lastTs = performance.now();
    let disposed = false;

    const uploadGridData = (
      program: WebGLProgram,
      attrs: ReturnType<typeof bindGridAttribs>,
      buffer: WebGLBuffer | null,
      data: Float32Array,
      drawMode: number,
      vertexCount: number
    ) => {
      if (vertexCount === 0 || !buffer) return;
      gl.useProgram(program);
      gl.uniform1f(attrs.dpr, dpr);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);

      const bpe = Float32Array.BYTES_PER_ELEMENT;
      const strideBytes = FLOAT_STRIDE * bpe;
      if (attrs.pos >= 0) {
        gl.enableVertexAttribArray(attrs.pos);
        gl.vertexAttribPointer(attrs.pos, 2, gl.FLOAT, false, strideBytes, 0);
      }
      if (attrs.alpha >= 0) {
        gl.enableVertexAttribArray(attrs.alpha);
        gl.vertexAttribPointer(attrs.alpha, 1, gl.FLOAT, false, strideBytes, 2 * bpe);
      }
      if (attrs.size >= 0) {
        gl.enableVertexAttribArray(attrs.size);
        gl.vertexAttribPointer(attrs.size, 1, gl.FLOAT, false, strideBytes, 3 * bpe);
      }
      if (attrs.color >= 0) {
        gl.enableVertexAttribArray(attrs.color);
        gl.vertexAttribPointer(attrs.color, 3, gl.FLOAT, false, strideBytes, 4 * bpe);
      }
      gl.drawArrays(drawMode, 0, vertexCount);
    };

    const renderFrame = (now: number) => {
      rafId = 0;
      if (disposed) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;

      const { intensity: activeIntensity, animate: shouldRun } = propsRef.current;
      if (shouldRun) {
        elapsed += dt;
      }

      const damp = 1 - Math.exp(-dt * 4.5);
      curMouseX += (targetMouseX - curMouseX) * damp;
      curMouseY += (targetMouseY - curMouseY) * damp;
      curScroll += (targetScroll - curScroll) * damp;

      const themeGoal = themeTargetRef.current;
      const themeDamp = 1 - Math.exp(-dt * 2.2);
      for (let i = 0; i < 4; i++) {
        themeCur[i] += (themeGoal[i] - themeCur[i]) * themeDamp;
      }

      // Pass 1: Full-viewport Aurora shader
      gl.disable(gl.BLEND);
      gl.useProgram(auroraProg);
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
      if (aQuadPos >= 0) {
        gl.enableVertexAttribArray(aQuadPos);
        gl.vertexAttribPointer(aQuadPos, 2, gl.FLOAT, false, 0, 0);
      }
      gl.uniform2f(uRes, width, height);
      gl.uniform1f(uTime, elapsed);
      gl.uniform2f(uMouse, curMouseX, curMouseY);
      gl.uniform1f(uScroll, curScroll);
      gl.uniform1f(uIntensity, activeIntensity);
      gl.uniform4f(uThemeMix, themeCur[0], themeCur[1], themeCur[2], themeCur[3]);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      // Compute gentle parallax coordinates for camp hubs
      for (let i = 0; i < activeNodes.length; i++) {
        const n = activeNodes[i];
        const driftX = Math.sin(elapsed * 0.24 + n.phase) * 0.012;
        const driftY = Math.cos(elapsed * 0.2 + n.phase) * 0.012;
        const px = n.x + driftX + curMouseX * 0.032 * n.depth;
        const py =
          n.y + driftY + curMouseY * 0.028 * n.depth + curScroll * 0.14 * n.depth;
        screenX[i] = px;
        screenY[i] = py;

        const cIdx =
          themeCur[3] > 0.45 && i % 3 === 0
            ? 3
            : themeCur[2] > 0.45 && i % 2 === 0
              ? 1
              : themeCur[1] > 0.45 && i % 2 === 0
                ? 2
                : n.colorIndex;
        const col = PALETTE_RGB[cIdx];
        const breath = 0.72 + 0.28 * Math.sin(elapsed * 0.9 + n.phase);
        const o = i * FLOAT_STRIDE;
        nodeData[o] = px;
        nodeData[o + 1] = py;
        nodeData[o + 2] = (0.34 + 0.24 * n.depth) * breath * activeIntensity;
        nodeData[o + 3] = 8.5 + 5.0 * n.depth;
        nodeData[o + 4] = col[0];
        nodeData[o + 5] = col[1];
        nodeData[o + 6] = col[2];
      }

      // Build edges & travelling pulses
      const lineTint: [number, number, number] = [
        0.15 + themeCur[3] * 0.45 + themeCur[1] * 0.2,
        0.62 + themeCur[2] * 0.22 - themeCur[3] * 0.18,
        0.92 - themeCur[3] * 0.35,
      ];
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        const alpha = 0.14 * activeIntensity;
        const o0 = i * 2 * FLOAT_STRIDE;
        const o1 = o0 + FLOAT_STRIDE;
        lineData[o0] = screenX[e.a];
        lineData[o0 + 1] = screenY[e.a];
        lineData[o0 + 2] = alpha;
        lineData[o0 + 3] = 1;
        lineData[o0 + 4] = lineTint[0];
        lineData[o0 + 5] = lineTint[1];
        lineData[o0 + 6] = lineTint[2];

        lineData[o1] = screenX[e.b];
        lineData[o1 + 1] = screenY[e.b];
        lineData[o1 + 2] = alpha;
        lineData[o1 + 3] = 1;
        lineData[o1 + 4] = lineTint[0];
        lineData[o1 + 5] = lineTint[1];
        lineData[o1 + 6] = lineTint[2];
      }

      for (let i = 0; i < pulses.length; i++) {
        const p = pulses[i];
        const edge = edges[p.edgeIndex];
        const u = (elapsed * p.speed + p.offset) % 1;
        const px = screenX[edge.a] + (screenX[edge.b] - screenX[edge.a]) * u;
        const py = screenY[edge.a] + (screenY[edge.b] - screenY[edge.a]) * u;
        const fade = Math.sin(u * Math.PI);
        const col = PALETTE_RGB[p.colorIndex];
        const o = i * FLOAT_STRIDE;
        pulseData[o] = px;
        pulseData[o + 1] = py;
        pulseData[o + 2] = 0.85 * fade * activeIntensity;
        pulseData[o + 3] = 12.0;
        pulseData[o + 4] = col[0];
        pulseData[o + 5] = col[1];
        pulseData[o + 6] = col[2];
      }

      // Pass 2: Community Grid lines, glowing camp nodes & travelling light pulses
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      uploadGridData(lineProg, lnAttr, lineBuffer, lineData, gl.LINES, edges.length * 2);
      uploadGridData(
        pointProg,
        ptAttr,
        nodeBuffer,
        nodeData,
        gl.POINTS,
        activeNodes.length
      );
      uploadGridData(pointProg, ptAttr, pulseBuffer, pulseData, gl.POINTS, pulses.length);

      if (shouldRun) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const schedule = () => {
      if (disposed || rafId !== 0) return;
      lastTs = performance.now();
      rafId = requestAnimationFrame(renderFrame);
    };
    resumeLoopRef.current = schedule;

    // Always paint initial frame, then keep running only when active & visible
    schedule();

    return () => {
      disposed = true;
      resumeLoopRef.current = null;
      cancelAnimationFrame(rafId);
      rafId = 0;
      window.removeEventListener("resize", resize);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("scroll", onScroll);
      canvas.removeEventListener("webglcontextlost", onLost);
      gl.deleteBuffer(quadBuffer);
      gl.deleteBuffer(nodeBuffer);
      gl.deleteBuffer(lineBuffer);
      gl.deleteBuffer(pulseBuffer);
      gl.deleteProgram(auroraProg);
      gl.deleteProgram(pointProg);
      gl.deleteProgram(lineProg);
    };
  }, [onContextLost, themeTargetRef]);

  // Restart rAF loop cleanly when `animate` resumes (tab visible or back in viewport)
  useEffect(() => {
    if (animate) {
      resumeLoopRef.current?.();
    }
  }, [animate]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none h-full w-full block"
    />
  );
}
