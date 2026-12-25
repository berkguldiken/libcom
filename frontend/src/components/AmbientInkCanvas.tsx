"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useSettings } from "@/contexts/SettingsContext";

interface Point2D {
  x: number;
  y: number;
}

interface StrokePt {
  x: number;
  y: number;
  r: number;
  dry: number;
  ang: number;
  dist: number;
  born: number;
}

interface StrokeBloom {
  x: number;
  y: number;
  startR: number;
  curR: number;
  maxR: number;
  rot: number;
  startedAt: number;
  baseBorn: number;
  born: number;
}

interface InkPalette {
  core: [number, number, number];
  edge: [number, number, number];
  alpha: number;
}

interface LiveStroke {
  pts: StrokePt[];
  bloom: StrokeBloom | null;
  pal: InkPalette;
  seed: number;
  ended: boolean;
  isScroll: boolean;
  isAmbient: boolean;
  isSplatter: boolean;
  lifeSec: number;
  fadeStartSec: number;
  lastUpdateMs: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  baseX?: number;
  swaySign?: number;
  smoothV?: number;
  paintedOnScreen?: boolean;
}

interface Box2D {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface AmbientRunner {
  stroke: LiveStroke;
  archetype: string;
  path: Point2D[];
  plannedBox: Box2D;
  cursor: number;
  elapsedMs: number;
  durationMs: number;
  settleBloom: boolean;
  bloomMs: number;
}

const LIVE_PALETTES: InkPalette[] = [
  { core: [0.56, 0.64, 0.86], edge: [0.28, 0.34, 0.54], alpha: 0.56 },
  { core: [0.95, 0.28, 0.34], edge: [0.58, 0.14, 0.18], alpha: 0.48 },
  { core: [0.96, 0.77, 0.38], edge: [0.62, 0.44, 0.18], alpha: 0.44 },
  { core: [0.34, 0.78, 0.86], edge: [0.16, 0.42, 0.52], alpha: 0.40 },
];

export const INK_SPAWN_EVENT = "libcom:ink-spawn";
export const INK_CLEAR_EVENT = "libcom:ink-clear";

export default function AmbientInkCanvas() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const { inkMode } = useSettings();
  const pathname = usePathname();

  const inkModeRef = useRef(inkMode);
  const pathnameRef = useRef(pathname);
  const enterAmbientRef = useRef<(() => void) | null>(null);
  const clearInkRef = useRef<(() => void) | null>(null);
  const resizeRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const prev = inkModeRef.current;
    inkModeRef.current = inkMode;
    if (inkMode === "off") {
      clearInkRef.current?.();
    } else if (inkMode === "ambient" && prev !== "ambient") {
      enterAmbientRef.current?.();
    }
  }, [inkMode]);

  useEffect(() => {
    pathnameRef.current = pathname;
    if (pathname?.startsWith("/reader")) {
      clearInkRef.current?.();
    } else {
      requestAnimationFrame(() => resizeRef.current?.());
    }
  }, [pathname]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "high-performance",
    });
    if (!gl) return;

    function compile(type: number, src: string): WebGLShader | null {
      if (!gl) return null;
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    let w = 0;
    let h = 0;
    let canvasH = 0;
    let bufW = 0;
    let bufH = 0;
    let glScale = 1;
    let anchorY = 0;
    let cachedDocH = 0;
    let canvasDirty = false;
    let frameMutated = true;

    function syncAnchor(force = false) {
      if (!canvas) return;
      cachedDocH = Math.max(h, document.documentElement.scrollHeight || h);
      const maxAnchor = Math.max(0, cachedDocH - canvasH);
      if (maxAnchor <= 0) {
        if (anchorY !== 0 || force) {
          anchorY = 0;
          canvas.style.transform = "translate3d(0, 0px, 0)";
          frameMutated = true;
        }
        return;
      }
      const sy = window.scrollY || 0;
      const margin = h * 0.25;
      if (
        force ||
        (sy < anchorY + margin && anchorY > 0) ||
        (sy + h > anchorY + canvasH - margin && anchorY < maxAnchor)
      ) {
        const nextAnchor = Math.max(
          0,
          Math.min(maxAnchor, Math.floor(sy - (canvasH - h) * 0.45))
        );
        if (nextAnchor !== anchorY || force) {
          anchorY = nextAnchor;
          canvas.style.transform = `translate3d(0, ${anchorY}px, 0)`;
          frameMutated = true;
        }
      }
    }

    function resize() {
      if (!canvas || !gl) return;
      w = window.innerWidth;
      h = window.innerHeight;
      cachedDocH = Math.max(h, document.documentElement.scrollHeight || h);
      glScale = Math.min(1, 1120 / Math.max(1, w));
      const nextCssH = Math.floor(
        Math.min(Math.max(h * 2.0, Math.min(cachedDocH, 2800)), 2800)
      );
      const nextBufW = Math.max(1, Math.round(w * glScale));
      const nextBufH = Math.max(1, Math.round(nextCssH * glScale));
      canvasH = nextCssH;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${nextCssH}px`;
      if (nextBufW !== bufW || nextBufH !== bufH) {
        bufW = nextBufW;
        bufH = nextBufH;
        canvas.width = bufW;
        canvas.height = bufH;
        gl.viewport(0, 0, bufW, bufH);
        canvasDirty = true;
        frameMutated = true;
      }
      syncAnchor(true);
    }

    resizeRef.current = resize;
    window.addEventListener("resize", resize);
    const ro =
      typeof ResizeObserver !== "undefined"
        ? new ResizeObserver(() => {
            const nextDoc = Math.max(h, document.documentElement.scrollHeight || h);
            if (Math.abs(nextDoc - cachedDocH) > 80) {
              resize();
            }
          })
        : null;
    if (ro) ro.observe(document.body);
    resize();

    const STAMP_VS = `#version 300 es
      precision mediump float;
      in vec2 aCorner;
      in vec4 aInstGeom;
      in vec4 aInstState;
      uniform vec2 uRes;
      uniform float uAnchorY;
      out vec2 vLocal;
      out vec4 vState;
      out vec2 vWorldPos;
      void main() {
        float ang = aInstState.x;
        float c = cos(ang);
        float s = sin(ang);
        vec2 scaled = vec2(aCorner.x * aInstGeom.z, aCorner.y * aInstGeom.w);
        vec2 rot = vec2(scaled.x * c - scaled.y * s, scaled.x * s + scaled.y * c);
        vec2 worldPos = aInstGeom.xy + rot;
        vec2 localPos = vec2(worldPos.x, worldPos.y - uAnchorY);
        vec2 clip = (localPos / uRes) * 2.0 - 1.0;
        gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);
        vLocal = aCorner;
        vState = aInstState;
        vWorldPos = worldPos;
      }
    `;

    const STAMP_FS = `#version 300 es
      precision mediump float;
      in vec2 vLocal;
      in vec4 vState;
      in vec2 vWorldPos;
      uniform sampler2D uBristleTex;
      uniform sampler2D uPaperTex;
      uniform float uNowSec;
      uniform float uSeed;
      uniform float uLife;
      uniform float uFadeStart;
      out vec4 fragColor;

      void main() {
        float age = uNowSec - vState.y;
        if (age > uLife || age < -0.05) discard;

        float dryness = clamp(vState.z, 0.0, 1.0);
        float isBloom = vState.w < -0.5 ? 1.0 : 0.0;

        vec3 pTex = texture(uPaperTex, vWorldPos * 0.0044 + vec2(uSeed * 0.13, uSeed * 0.09)).rgb;
        float pFine   = pTex.r;
        float pMid    = pTex.g;
        float pCoarse = pTex.b;
        float paper   = pFine * 0.52 + pMid * 0.32 + pCoarse * 0.16;

        float ink = 0.0;
        float wetCore = 0.0;

        if (isBloom > 0.5) {
          float r2 = dot(vLocal, vLocal);
          if (r2 > 1.0) discard;
          float r = sqrt(r2);
          float ang = atan(vLocal.y, vLocal.x);
          float lobes = 0.036 * sin(ang * 3.0 + uSeed * 2.1)
                      + 0.022 * cos(ang * 5.0 - uSeed * 3.4)
                      + 0.014 * sin(ang * 8.0 + uSeed * 1.7);
          float fiberBleed = (pFine - 0.5) * 0.11 + (pMid - 0.5) * 0.14 + (pCoarse - 0.5) * 0.12;
          float effR = r + lobes + fiberBleed;
          ink = 1.0 - smoothstep(0.62, 0.94, effR);
          ink *= (0.86 + 0.14 * paper);
          wetCore = smoothstep(0.32, 0.88, ink) * (1.0 - smoothstep(0.65, 0.92, effR) * 0.35);
        } else {
          float u = vLocal.x;
          float v = vLocal.y;
          float arc = max(0.0, vState.w);

          float meander = 0.026 * sin(arc * 4.4 + uSeed * 2.7)
                        + 0.012 * cos(arc * 9.8 - uSeed * 4.1);
          float vSample = clamp((v + meander) * 0.5 + 0.5, 0.002, 0.998);
          float ySample = fract(uSeed * 0.173 + arc * 0.055);
          vec4 btex = texture(uBristleTex, vec2(vSample, ySample));

          float hairReach = btex.b;
          float tipTaper = 1.0 - smoothstep(0.34 + hairReach * 0.36, 0.98, abs(u));
          if (tipTaper < 0.01) discard;

          float ridge = mix(btex.r, btex.g, smoothstep(0.10, 0.76, dryness));
          float toothMod = (paper - 0.5) * (0.16 + dryness * 0.40) + (pFine - 0.5) * (0.09 + dryness * 0.22);
          float edgeFall = abs(v) * abs(v);
          float thresh = mix(0.22, 0.56, dryness) + edgeFall * (0.12 + dryness * 0.08);
          float hairInk = smoothstep(thresh - 0.065, thresh + 0.065, ridge * tipTaper + toothMod);

          float stippleNoise = pFine * 0.68 + pMid * 0.32;
          float stippleZone = btex.a * tipTaper * smoothstep(0.08, 0.62, dryness + 0.18);
          float stipple = smoothstep(0.62 - stippleZone * 0.24, 0.72 - stippleZone * 0.20, stippleNoise) * stippleZone * 0.84;

          ink = clamp(max(hairInk, stipple), 0.0, 1.0);
          wetCore = clamp(smoothstep(0.30, 0.90, ridge) * (1.0 - dryness * 0.45) * (1.0 - edgeFall * 0.25), 0.0, 1.0);
        }

        if (ink < 0.015) discard;

        float bornIn = smoothstep(0.0, 0.07, age);
        float fadeT = clamp((age - uFadeStart) / max(0.5, uLife - uFadeStart), 0.0, 1.0);
        float fadeMask = 1.0;
        if (fadeT > 0.001) {
          float thresh = fadeT * 1.24;
          fadeMask = smoothstep(thresh - 0.22, thresh + 0.16, ink * 0.62 + paper * 0.48);
        }

        float outAlpha = ink * bornIn * fadeMask * (1.0 - dryness * 0.08);
        if (outAlpha < 0.005) discard;

        fragColor = vec4(outAlpha, wetCore * outAlpha, 0.0, 1.0);
      }
    `;

    const COMP_VS = `#version 300 es
      precision mediump float;
      in vec2 aQuad;
      void main() {
        gl_Position = vec4(aQuad, 0.0, 1.0);
      }
    `;

    const COMP_FS = `#version 300 es
      precision mediump float;
      uniform sampler2D uStrokeMask;
      uniform vec2 uRes;
      uniform float uMaxAlpha;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      out vec4 fragColor;
      void main() {
        vec4 m = texture(uStrokeMask, gl_FragCoord.xy / uRes);
        float ink = m.r;
        if (ink < 0.004) discard;
        float wetCore = clamp(m.g / max(0.001, ink), 0.0, 1.0);
        vec3 pigment = mix(uEdgeColor, uCoreColor, wetCore);
        float alpha = ink * uMaxAlpha;
        fragColor = vec4(pigment * alpha, alpha);
      }
    `;

    const svs = compile(gl.VERTEX_SHADER, STAMP_VS);
    const sfs = compile(gl.FRAGMENT_SHADER, STAMP_FS);
    const cvs = compile(gl.VERTEX_SHADER, COMP_VS);
    const cfs = compile(gl.FRAGMENT_SHADER, COMP_FS);
    if (!svs || !sfs || !cvs || !cfs) return;

    const stampProg = gl.createProgram()!;
    gl.attachShader(stampProg, svs);
    gl.attachShader(stampProg, sfs);
    gl.linkProgram(stampProg);

    const compProg = gl.createProgram()!;
    gl.attachShader(compProg, cvs);
    gl.attachShader(compProg, cfs);
    gl.linkProgram(compProg);

    const sLocCorner = gl.getAttribLocation(stampProg, "aCorner");
    const sLocGeom = gl.getAttribLocation(stampProg, "aInstGeom");
    const sLocState = gl.getAttribLocation(stampProg, "aInstState");
    const sURes = gl.getUniformLocation(stampProg, "uRes");
    const sUAnchorY = gl.getUniformLocation(stampProg, "uAnchorY");
    const sUBristleTex = gl.getUniformLocation(stampProg, "uBristleTex");
    const sUPaperTex = gl.getUniformLocation(stampProg, "uPaperTex");
    const sUNowSec = gl.getUniformLocation(stampProg, "uNowSec");
    const sUSeed = gl.getUniformLocation(stampProg, "uSeed");
    const sULife = gl.getUniformLocation(stampProg, "uLife");
    const sUFadeStart = gl.getUniformLocation(stampProg, "uFadeStart");

    const cLocQuad = gl.getAttribLocation(compProg, "aQuad");
    const cUStrokeMask = gl.getUniformLocation(compProg, "uStrokeMask");
    const cURes = gl.getUniformLocation(compProg, "uRes");
    const cUMaxAlpha = gl.getUniformLocation(compProg, "uMaxAlpha");
    const cUCoreColor = gl.getUniformLocation(compProg, "uCoreColor");
    const cUEdgeColor = gl.getUniformLocation(compProg, "uEdgeColor");

    // 512x128 38-bristle horsehair comb texture uploaded directly from raw Uint8Array (no alpha premultiplication)
    function synthBristleCombTex(): WebGLTexture | null {
      if (!gl) return null;
      const W = 512;
      const H = 128;
      const d = new Uint8Array(W * H * 4);
      const hash = (n: number) => {
        const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
        return s - Math.floor(s);
      };

      const SPLIT_CENTERS = [-0.54, -0.24, 0.18, 0.48];
      const hairs: Array<{
        baseV: number;
        wetW: number;
        dryW: number;
        wetAmp: number;
        dryAmp: number;
        swayAmp: number;
        swayPhase: number;
        swayFreq: number;
        reach: number;
      }> = [];
      const NUM_HAIRS = 38;
      for (let i = 0; i < NUM_HAIRS; i++) {
        const s = i * 29.7 + 5.3;
        const baseV = -0.88 + (i / (NUM_HAIRS - 1)) * 1.74 + (hash(s) - 0.5) * 0.028;
        let minSplitDist = 1.0;
        for (let k = 0; k < SPLIT_CENTERS.length; k++) {
          const dSplit = Math.abs(baseV - SPLIT_CENTERS[k]);
          if (dSplit < minSplitDist) minSplitDist = dSplit;
        }
        if (minSplitDist < 0.018 && hash(s + 1) < 0.72) continue;

        const nearSplit = minSplitDist < 0.048;
        const wetW = (nearSplit ? 0.02 : 0.036) + hash(s + 2) * 0.024;
        const dryW = 0.01 + hash(s + 4) * 0.014;
        const coreBias = Math.exp(-Math.pow(baseV / 0.78, 2));
        const wetAmp =
          (nearSplit ? 0.56 : 0.92) *
          (0.64 + 0.36 * coreBias) *
          (0.84 + 0.16 * hash(s + 6));
        const dryAmp =
          (0.56 + 0.42 * hash(s + 8)) * (0.7 + 0.3 * coreBias);
        const swayAmp = 0.005 + hash(s + 10) * 0.012;
        const swayPhase = hash(s + 12) * Math.PI * 2;
        const swayFreq = hash(s + 14) < 0.5 ? 1 : 2;
        const reach =
          0.2 + 0.8 * Math.pow(hash(s + 16), 0.75) * (1.0 - Math.abs(baseV) * 0.24);
        hairs.push({
          baseV,
          wetW,
          dryW,
          wetAmp,
          dryAmp,
          swayAmp,
          swayPhase,
          swayFreq,
          reach,
        });
      }

      for (let y = 0; y < H; y++) {
        const theta = (y / H) * Math.PI * 2;
        for (let x = 0; x < W; x++) {
          const v = (x / (W - 1)) * 2 - 1;
          let wetVal = 0;
          let dryVal = 0;
          let reachNum = 0;
          let reachDen = 0.001;

          for (let i = 0; i < hairs.length; i++) {
            const hr = hairs[i];
            const cv =
              hr.baseV + Math.sin(theta * hr.swayFreq + hr.swayPhase) * hr.swayAmp;
            const dv = v - cv;
            const ad = Math.abs(dv);

            if (ad < hr.wetW * 2.3) {
              const wG = Math.exp(-(dv * dv) / (2 * hr.wetW * hr.wetW));
              const pulse = 0.88 + 0.12 * Math.cos(theta + hr.swayPhase * 1.7);
              const contrib = wG * hr.wetAmp * pulse;
              if (contrib > wetVal) wetVal = contrib;
              else wetVal = Math.min(1.0, wetVal + contrib * 0.32);
              reachNum += contrib * hr.reach;
              reachDen += contrib;
            }
            if (ad < hr.dryW * 2.4) {
              const dG = Math.exp(-(dv * dv) / (2 * hr.dryW * hr.dryW));
              const dPulse = 0.84 + 0.16 * Math.sin(theta * 2 + hr.swayPhase);
              const dContrib = dG * hr.dryAmp * dPulse;
              if (dContrib > dryVal) dryVal = dContrib;
            }
          }

          const outerRight = Math.max(0, 1.0 - Math.abs(v - 0.8) / 0.2);
          const outerLeft = Math.max(0, 1.0 - Math.abs(v + 0.84) / 0.14) * 0.42;
          const stippleZone = Math.min(
            1.0,
            Math.pow(Math.max(outerRight, outerLeft), 1.35)
          );
          const edgeGuard =
            Math.abs(v) > 0.94 ? Math.max(0, (1.0 - Math.abs(v)) / 0.06) : 1.0;
          const reachVal = Math.min(1.0, Math.max(0.12, reachNum / reachDen));

          const p = (y * W + x) * 4;
          d[p] = Math.round(Math.min(1, wetVal * edgeGuard) * 255);
          d[p + 1] = Math.round(Math.min(1, dryVal * edgeGuard) * 255);
          d[p + 2] = Math.round(reachVal * 255);
          d[p + 3] = Math.round(Math.min(1, stippleZone * edgeGuard) * 255);
        }
      }

      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(
        gl.TEXTURE_2D,
        gl.TEXTURE_MIN_FILTER,
        gl.LINEAR_MIPMAP_LINEAR
      );
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, W, H, 0, gl.RGBA, gl.UNSIGNED_BYTE, d);
      gl.generateMipmap(gl.TEXTURE_2D);
      return tex;
    }

    function synthPaperGrainTex(): WebGLTexture | null {
      if (!gl) return null;
      const S = 256;
      const raw = new Uint8Array(S * S * 4);
      const h2 = (ix: number, iy: number, p: number) => {
        const x = ((ix % p) + p) % p;
        const y = ((iy % p) + p) % p;
        const n = Math.sin(x * 127.1 + y * 311.7 + p * 19.3) * 43758.5453;
        return n - Math.floor(n);
      };
      const tileNoise = (u: number, v: number, period: number) => {
        const fx = u * period;
        const fy = v * period;
        const ix = Math.floor(fx);
        const iy = Math.floor(fy);
        const tx = fx - ix;
        const ty = fy - iy;
        const ux = tx * tx * (3 - 2 * tx);
        const uy = ty * ty * (3 - 2 * ty);
        const a = h2(ix, iy, period);
        const b = h2(ix + 1, iy, period);
        const c = h2(ix, iy + 1, period);
        const dd = h2(ix + 1, iy + 1, period);
        return (a + (b - a) * ux) * (1 - uy) + (c + (dd - c) * ux) * uy;
      };
      for (let y = 0; y < S; y++) {
        const v = y / S;
        for (let x = 0; x < S; x++) {
          const u = x / S;
          const idx = (y * S + x) * 4;
          raw[idx] = Math.round(tileNoise(u, v, 96) * 255);
          raw[idx + 1] = Math.round(tileNoise(u, v, 32) * 255);
          raw[idx + 2] = Math.round(tileNoise(u, v, 10) * 255);
          raw[idx + 3] = 255;
        }
      }
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S, S, 0, gl.RGBA, gl.UNSIGNED_BYTE, raw);
      return tex;
    }

    const bristleCombTex = synthBristleCombTex();
    const paperGrainTex = synthPaperGrainTex();

    const strokeFbo = gl.createFramebuffer();
    const strokeFboTex = gl.createTexture();
    let fboW = 0;
    let fboH = 0;
    function ensureStrokeFbo(tw: number, th: number) {
      if (!gl || tw <= 0 || th <= 0 || (tw === fboW && th === fboH)) return;
      fboW = tw;
      fboH = th;
      gl.bindTexture(gl.TEXTURE_2D, strokeFboTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        tw,
        th,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        null
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, strokeFbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        strokeFboTex,
        0
      );
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }
    ensureStrokeFbo(canvas.width, canvas.height);

    const stampVao = gl.createVertexArray();
    gl.bindVertexArray(stampVao);
    const cornerBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(sLocCorner);
    gl.vertexAttribPointer(sLocCorner, 2, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(sLocCorner, 0);

    const instBuf = gl.createBuffer();
    let instBufCapFloats = 1024 * 8;
    gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, instBufCapFloats * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(sLocGeom);
    gl.vertexAttribPointer(sLocGeom, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(sLocGeom, 1);
    gl.enableVertexAttribArray(sLocState);
    gl.vertexAttribPointer(sLocState, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(sLocState, 1);

    const compVao = gl.createVertexArray();
    gl.bindVertexArray(compVao);
    const quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(cLocQuad);
    gl.vertexAttribPointer(cLocQuad, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(null);

    let livePalCursor = 0;
    function nextLivePalette(): InkPalette {
      const p = LIVE_PALETTES[livePalCursor % LIVE_PALETTES.length];
      livePalCursor++;
      return p;
    }

    const liveStrokes: LiveStroke[] = [];
    const ambientRunners: AmbientRunner[] = [];
    const MAX_REAL_STROKES = 22;
    const MAX_SPLATTERS = 10;
    let activeMouseStroke: LiveStroke | null = null;
    let activeScrollStroke: LiveStroke | null = null;
    let lastSplatterAt = 0;
    let lastArchetype = "";
    let sectorCursor = 0;

    const pointer = {
      hasPos: false,
      clientX: w * 0.5,
      clientY: h * 0.5,
      targetX: w * 0.5,
      targetY: h * 0.5,
      tipX: w * 0.5,
      tipY: h * 0.5,
      smoothSpeed: 0.4,
      lastMoveAt: 0,
      lastScrollAt: 0,
      lastScrollY: window.scrollY || 0,
      scrollMarginSide: 1,
    };

    function createLiveStroke(
      x: number,
      y: number,
      nowSec: number,
      palette: InkPalette | null,
      isScroll = false,
      isAmbient = false,
      isSplatter = false
    ): LiveStroke {
      if (isSplatter) {
        let spCount = 0;
        let oldestSpIdx = -1;
        for (let i = 0; i < liveStrokes.length; i++) {
          if (liveStrokes[i].isSplatter) {
            if (oldestSpIdx < 0) oldestSpIdx = i;
            spCount++;
          }
        }
        if (spCount >= MAX_SPLATTERS && oldestSpIdx >= 0) {
          liveStrokes.splice(oldestSpIdx, 1);
        }
      } else {
        let realCount = 0;
        let oldestRealIdx = -1;
        for (let i = 0; i < liveStrokes.length; i++) {
          if (!liveStrokes[i].isSplatter) {
            if (oldestRealIdx < 0 && liveStrokes[i].ended) oldestRealIdx = i;
            realCount++;
          }
        }
        if (realCount >= MAX_REAL_STROKES) {
          if (oldestRealIdx < 0) {
            oldestRealIdx = liveStrokes.findIndex((s) => !s.isSplatter);
          }
          if (oldestRealIdx >= 0) liveStrokes.splice(oldestRealIdx, 1);
        }
      }

      const r0 = isSplatter ? 4 : isAmbient ? 28 : isScroll ? 20 : 18;
      const st: LiveStroke = {
        pts: [{ x, y, r: r0, dry: isAmbient ? 0.1 : 0.22, ang: 0, dist: 0, born: nowSec }],
        bloom: null,
        pal: palette || nextLivePalette(),
        seed: Math.random() * 50.0,
        ended: false,
        isScroll,
        isAmbient,
        isSplatter,
        lifeSec: isSplatter ? 4.2 : isAmbient ? 17.5 : 6.4,
        fadeStartSec: isSplatter ? 1.8 : isAmbient ? 11.2 : 3.0,
        lastUpdateMs: performance.now(),
        minX: x - r0,
        maxX: x + r0,
        minY: y - r0,
        maxY: y + r0,
      };
      liveStrokes.push(st);
      return st;
    }

    function expandStrokeBounds(st: LiveStroke, x: number, y: number, pad: number) {
      if (x - pad < st.minX) st.minX = x - pad;
      if (x + pad > st.maxX) st.maxX = x + pad;
      if (y - pad < st.minY) st.minY = y - pad;
      if (y + pad > st.maxY) st.maxY = y + pad;
    }

    function angleDiff(a: number, b: number): number {
      let d = b - a;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      return d;
    }

    function addSplineSample(
      stroke: LiveStroke,
      x: number,
      y: number,
      radius: number,
      dry: number,
      nowSec: number
    ) {
      const pts = stroke.pts;
      const prev = pts[pts.length - 1];
      if (!prev) return;
      const dx = x - prev.x;
      const dy = y - prev.y;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 2.2) return;

      const spacing = Math.max(3.6, Math.min(10.5, radius * 0.25));
      const steps = Math.min(84, Math.max(1, Math.ceil(segLen / spacing)));
      const prevPrev = pts.length >= 2 ? pts[pts.length - 2] : prev;
      const ctrlX = prev.x + (prev.x - prevPrev.x) * 0.3 + dx * 0.35;
      const ctrlY = prev.y + (prev.y - prevPrev.y) * 0.3 + dy * 0.35;

      let curDist = prev.dist;
      let lx = prev.x;
      let ly = prev.y;
      let prevAng = prev.ang;
      for (let i = 1; i <= steps; i++) {
        const t = i / steps;
        const omt = 1 - t;
        const sx = omt * omt * prev.x + 2 * omt * t * ctrlX + t * t * x;
        const sy = omt * omt * prev.y + 2 * omt * t * ctrlY + t * t * y;
        const sdx = sx - lx;
        const sdy = sy - ly;
        const stepD = Math.hypot(sdx, sdy);
        const rawAng = stepD > 0.05 ? Math.atan2(sdy, sdx) : prevAng;
        if (pts.length === 1 && i === 1) {
          prev.ang = rawAng;
          prevAng = rawAng;
        }
        const dAng = angleDiff(prevAng, rawAng);
        const ang = prevAng + dAng * 0.58;
        const turnPress = Math.min(1.0, Math.abs(dAng) * 1.4);
        prevAng = ang;

        curDist += stepD;
        lx = sx;
        ly = sy;
        const sr = (prev.r + (radius - prev.r) * t) * (1.0 + turnPress * 0.14);
        const dragDeplete = stroke.isAmbient ? 0 : Math.min(0.28, curDist / 2400);
        const sdry = Math.max(
          0.04,
          Math.min(0.92, prev.dry + (dry - prev.dry) * t + dragDeplete - turnPress * 0.25)
        );
        pts.push({ x: sx, y: sy, r: sr, dry: sdry, ang, dist: curDist, born: nowSec });
        expandStrokeBounds(stroke, sx, sy, sr * 1.45);
      }
      if (pts.length > 1250) pts.splice(0, pts.length - 1250);
      stroke.lastUpdateMs = performance.now();
      frameMutated = true;
    }

    function emitWhipSplatter(
      x: number,
      y: number,
      vx: number,
      vy: number,
      nowSec: number,
      pal: InkPalette
    ) {
      const nowMs = performance.now();
      if (nowMs - lastSplatterAt < 135) return;
      lastSplatterAt = nowMs;

      const dirLen = Math.hypot(vx, vy) || 1;
      const tx = vx / dirLen;
      const ty = vy / dirLen;
      const nx = -ty;
      const ny = tx;
      const side = Math.random() < 0.5 ? 1 : -1;
      const offN = side * (12 + Math.random() * 24);
      const offT = (Math.random() - 0.2) * 18;
      const sx = x + nx * offN + tx * offT;
      const sy = y + ny * offN + ty * offT;
      const r = 2.6 + Math.random() * 3.0;
      const drop = createLiveStroke(sx, sy, nowSec, pal, false, false, true);
      drop.pts.length = 0;
      drop.bloom = {
        x: sx,
        y: sy,
        startR: r,
        curR: r,
        maxR: r,
        rot: Math.random() * Math.PI * 2,
        startedAt: nowMs,
        baseBorn: nowSec,
        born: nowSec,
      };
      expandStrokeBounds(drop, sx, sy, r * 2.2);
      drop.ended = true;
      frameMutated = true;
    }

    function speedToBrushParams(speedPxMs: number, isScroll = false) {
      const norm = Math.max(0, Math.min(1, (speedPxMs - 0.14) / 1.8));
      const eased = Math.pow(norm, 0.72);
      const maxR = isScroll ? 35 : 37;
      const minR = isScroll ? 10 : 9.5;
      return { r: maxR - (maxR - minR) * eased, dry: 0.06 + eased * 0.78 };
    }

    function evalCatmull(ctrl: Point2D[], samples: number): Point2D[] {
      const pts: Point2D[] = [];
      const segs = ctrl.length - 1;
      for (let i = 0; i <= samples; i++) {
        const gt = (i / samples) * segs;
        const idx = Math.min(segs - 1, Math.floor(gt));
        const t = gt - idx;
        const p0 = ctrl[Math.max(0, idx - 1)];
        const p1 = ctrl[idx];
        const p2 = ctrl[Math.min(segs, idx + 1)];
        const p3 = ctrl[Math.min(segs, idx + 2)];
        const t2 = t * t;
        const t3 = t2 * t;
        pts.push({
          x:
            0.5 *
            (2 * p1.x +
              (-p0.x + p2.x) * t +
              (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
              (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
          y:
            0.5 *
            (2 * p1.y +
              (-p0.y + p2.y) * t +
              (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
              (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
        });
      }
      return pts;
    }

    function resampleUniform(raw: Point2D[], count: number): Point2D[] {
      const cum = [0];
      for (let i = 1; i < raw.length; i++) {
        cum.push(
          cum[i - 1] + Math.hypot(raw[i].x - raw[i - 1].x, raw[i].y - raw[i - 1].y)
        );
      }
      const total = cum[cum.length - 1] || 1;
      const out: Point2D[] = [];
      let j = 0;
      for (let i = 0; i <= count; i++) {
        const target = (i / count) * total;
        while (j < cum.length - 2 && cum[j + 1] < target) j++;
        const span = Math.max(0.0001, cum[j + 1] - cum[j]);
        const f = (target - cum[j]) / span;
        out.push({
          x: raw[j].x + (raw[j + 1].x - raw[j].x) * f,
          y: raw[j].y + (raw[j + 1].y - raw[j].y) * f,
        });
      }
      return out;
    }

    function transformLocalPts(
      localPts: Point2D[],
      ox: number,
      oy: number,
      scale: number,
      angleRad: number,
      mirrorX: boolean
    ): Point2D[] {
      const ca = Math.cos(angleRad);
      const sa = Math.sin(angleRad);
      const mx = mirrorX ? -1 : 1;
      return localPts.map((p) => {
        const lx = p.x * scale * mx;
        const ly = p.y * scale;
        return { x: ox + lx * ca - ly * sa, y: oy + lx * sa + ly * ca };
      });
    }

    function buildAmbientPath(archetype: string, ox: number, oy: number) {
      const baseScale = Math.min(w, h) * (0.34 + Math.random() * 0.24);
      const mirror = Math.random() < 0.5;
      let localCtrl: Point2D[] = [];
      let angle = Math.random() * Math.PI * 2;
      let settleBloom = false;

      if (archetype === "enso_grand") {
        const r = 0.48;
        const sweep = Math.PI * (1.56 + Math.random() * 0.28);
        for (let i = 0; i <= 10; i++) {
          const a = (i / 10) * sweep;
          const wobble = 1 + Math.sin(a * 2.3) * 0.045 + (Math.random() - 0.5) * 0.04;
          localCtrl.push({ x: Math.cos(a) * r * wobble, y: Math.sin(a) * r * wobble });
        }
        settleBloom = Math.random() < 0.25;
      } else if (archetype === "crescent_fude") {
        const r = 0.52;
        const sweep = Math.PI * (1.02 + Math.random() * 0.24);
        for (let i = 0; i <= 8; i++) {
          const t = i / 8;
          const a = -sweep * 0.52 + t * sweep;
          const rx = r * (0.94 + 0.14 * Math.sin(t * Math.PI));
          const ry = r * 1.12;
          localCtrl.push({ x: Math.cos(a) * rx, y: Math.sin(a) * ry });
        }
      } else if (archetype === "caoshu_whip") {
        localCtrl = [
          { x: -0.62, y: -0.44 },
          { x: -0.68, y: 0.06 },
          { x: -0.36, y: 0.34 },
          { x: 0.14, y: 0.04 },
          { x: 0.54, y: -0.22 },
          { x: 0.68, y: -0.02 },
          { x: 0.28, y: 0.52 },
        ];
        angle = (Math.random() - 0.5) * 0.95;
      } else if (archetype === "dragon_coil") {
        for (let i = 0; i <= 10; i++) {
          const t = i / 10;
          const a = t * Math.PI * 1.95;
          const rad = 0.56 * (1.0 - t * 0.58);
          localCtrl.push({ x: Math.cos(a) * rad, y: Math.sin(a) * rad * 0.88 });
        }
      } else if (archetype === "hane_arc") {
        localCtrl = [
          { x: -0.66, y: -0.34 },
          { x: -0.26, y: -0.24 },
          { x: 0.24, y: -0.02 },
          { x: 0.58, y: 0.28 },
          { x: 0.34, y: 0.5 },
          { x: 0.06, y: 0.38 },
        ];
      } else {
        localCtrl = [
          { x: -0.72, y: 0.18 },
          { x: -0.4, y: -0.32 },
          { x: -0.04, y: 0.26 },
          { x: 0.34, y: -0.3 },
          { x: 0.7, y: 0.18 },
        ];
        angle = (Math.random() - 0.5) * 1.1;
      }

      const worldCtrl = transformLocalPts(localCtrl, ox, oy, baseScale, angle, mirror);
      const pts = resampleUniform(evalCatmull(worldCtrl, 200), 150);
      return { pts, settleBloom };
    }

    function evalAmbientBrushDynamics(archetype: string, u: number) {
      if (archetype === "enso_grand") {
        const startPress = 0.68 + 0.32 * Math.min(1, u / 0.08);
        const tailLift = 1.0 - 0.26 * Math.pow(Math.max(0, (u - 0.82) / 0.18), 1.5);
        const r = 56 * (1.0 - 0.2 * Math.pow(u, 1.25)) * startPress * tailLift;
        const dry = 0.03 + 0.82 * Math.pow(u, 1.32);
        return { r: Math.max(16, r), dry: Math.min(0.86, dry) };
      }
      if (archetype === "crescent_fude") {
        const belly = Math.sin(u * Math.PI);
        return {
          r: 21 + 44 * Math.pow(belly, 0.55),
          dry: Math.min(0.86, 0.28 + 0.42 * Math.pow(u, 1.15) + (1.0 - belly) * 0.2),
        };
      }
      if (archetype === "caoshu_whip") {
        const bend1 = Math.exp(-Math.pow((u - 0.22) / 0.16, 2));
        const bend2 = Math.exp(-Math.pow((u - 0.75) / 0.14, 2));
        const bridge = Math.exp(-Math.pow((u - 0.5) / 0.15, 2));
        const r =
          19 +
          35 * bend1 +
          34 * bend2 -
          5 * bridge -
          8 * Math.pow(Math.max(0, (u - 0.86) / 0.14), 1.4);
        const dry = 0.1 + 0.62 * bridge + 0.38 * Math.pow(u, 1.6) - 0.28 * bend2;
        return { r: Math.max(12, r), dry: Math.max(0.05, Math.min(0.86, dry)) };
      }
      if (archetype === "dragon_coil") {
        const r =
          51 * (1.0 - 0.54 * Math.pow(u, 0.9)) * (0.68 + 0.32 * Math.min(1, u / 0.08));
        return { r: Math.max(12, r), dry: Math.min(0.86, 0.06 + 0.78 * Math.pow(u, 1.12)) };
      }
      if (archetype === "hane_arc") {
        const press = Math.exp(-Math.pow((u - 0.64) / 0.18, 2));
        const flick = Math.pow(Math.max(0, (u - 0.74) / 0.26), 1.3);
        const r = 38 * (0.76 + 0.52 * press) * (1.0 - 0.62 * flick);
        const dry = 0.14 + 0.32 * u + 0.44 * flick - 0.2 * press;
        return { r: Math.max(11, r), dry: Math.max(0.06, Math.min(0.86, dry)) };
      }
      const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 3.0);
      const env = Math.sin(u * Math.PI);
      return {
        r: Math.max(12, (18 + 35 * wave) * (0.56 + 0.44 * Math.pow(env, 0.42))),
        dry: Math.min(0.86, 0.12 + (1.0 - wave) * 0.52 + u * 0.2),
      };
    }

    function getPageAmbientBands(): Box2D[] {
      const docH = Math.max(h, cachedDocH || h);
      const visLeft = 56;
      const visRight = Math.max(visLeft + 240, w - 56);
      let startY = 92;
      const heroEl = document.getElementById("hero-stage");
      if (heroEl) {
        const heroBot = heroEl.offsetTop + heroEl.offsetHeight - 60;
        if (docH - heroBot >= 300) startY = Math.max(92, heroBot);
      }
      const endY = Math.max(startY + 260, docH - 44);
      const span = endY - startY;
      const bandCount = Math.max(1, Math.min(6, Math.ceil(span / Math.max(460, h * 0.82))));
      const bandH = span / bandCount;
      const bands: Box2D[] = [];
      for (let i = 0; i < bandCount; i++) {
        bands.push({
          minX: visLeft,
          maxX: visRight,
          minY: startY + i * bandH,
          maxY: startY + (i + 1) * bandH,
        });
      }
      return bands;
    }

    function getVisibleSafeZone(): Box2D {
      const sy = window.scrollY || 0;
      let visTop = sy + 92;
      const visBot = sy + h - 42;
      const visLeft = 56;
      const visRight = Math.max(visLeft + 240, w - 56);
      const heroEl = document.getElementById("hero-stage");
      if (heroEl) {
        const heroBot = heroEl.offsetTop + heroEl.offsetHeight - 40;
        if (heroBot > visTop && visBot - heroBot >= 240) {
          visTop = heroBot;
        }
      }
      return { minX: visLeft, maxX: visRight, minY: visTop, maxY: Math.max(visTop + 200, visBot) };
    }

    function pickAmbientBandZone(existingBoxes: Box2D[], forceBandIdx = -1): Box2D {
      const bands = getPageAmbientBands();
      if (forceBandIdx >= 0 && forceBandIdx < bands.length) return bands[forceBandIdx];
      if (bands.length === 1) return bands[0];
      let minCount = Infinity;
      const candidates: Box2D[] = [];
      for (let b = 0; b < bands.length; b++) {
        const band = bands[b];
        let cnt = 0;
        for (let i = 0; i < existingBoxes.length; i++) {
          const cy = (existingBoxes[i].minY + existingBoxes[i].maxY) * 0.5;
          if (cy >= band.minY && cy <= band.maxY) cnt++;
        }
        if (cnt < minCount) {
          minCount = cnt;
          candidates.length = 0;
          candidates.push(band);
        } else if (cnt === minCount) {
          candidates.push(band);
        }
      }
      return candidates[Math.floor(Math.random() * candidates.length)];
    }

    function computePathBox(pts: Point2D[], pad: number): Box2D {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      return { minX: minX - pad, maxX: maxX + pad, minY: minY - pad, maxY: maxY + pad };
    }

    function fitPathToZone(pts: Point2D[], pad: number, zone: Box2D): Box2D {
      let box = computePathBox(pts, pad);
      const bw = Math.max(1, box.maxX - box.minX);
      const bh = Math.max(1, box.maxY - box.minY);
      const zw = Math.max(140, zone.maxX - zone.minX);
      const zh = Math.max(140, zone.maxY - zone.minY);
      const shrink = Math.min(1, (zw * 0.92) / bw, (zh * 0.92) / bh);
      if (shrink < 0.99) {
        const cx = (box.minX + box.maxX) * 0.5;
        const cy = (box.minY + box.maxY) * 0.5;
        for (let i = 0; i < pts.length; i++) {
          pts[i].x = cx + (pts[i].x - cx) * shrink;
          pts[i].y = cy + (pts[i].y - cy) * shrink;
        }
        box = computePathBox(pts, pad);
      }
      let dx = 0;
      let dy = 0;
      if (box.minX < zone.minX) dx = zone.minX - box.minX;
      else if (box.maxX > zone.maxX) dx = zone.maxX - box.maxX;
      if (box.minY < zone.minY) dy = zone.minY - box.minY;
      else if (box.maxY > zone.maxY) dy = zone.maxY - box.maxY;
      if (dx !== 0 || dy !== 0) {
        for (let i = 0; i < pts.length; i++) {
          pts[i].x += dx;
          pts[i].y += dy;
        }
        box = { minX: box.minX + dx, maxX: box.maxX + dx, minY: box.minY + dy, maxY: box.maxY + dy };
      }
      return box;
    }

    function collectActiveBoxes(nowSec: number): Box2D[] {
      const boxes: Box2D[] = [];
      for (let i = 0; i < liveStrokes.length; i++) {
        const st = liveStrokes[i];
        const lastPt = st.pts[st.pts.length - 1];
        const latestBorn = st.bloom
          ? Math.max(lastPt ? lastPt.born : 0, st.bloom.born)
          : lastPt
          ? lastPt.born
          : 0;
        if (!latestBorn || nowSec - latestBorn > st.lifeSec - 1.5) continue;
        boxes.push({ minX: st.minX, maxX: st.maxX, minY: st.minY, maxY: st.maxY });
      }
      for (let i = 0; i < ambientRunners.length; i++) {
        boxes.push(ambientRunners[i].plannedBox);
      }
      return boxes;
    }

    function evaluateOverlap(cand: Box2D, existingBoxes: Box2D[]) {
      const cArea = Math.max(1, (cand.maxX - cand.minX) * (cand.maxY - cand.minY));
      let maxSingle = 0;
      let totalInter = 0;
      for (let i = 0; i < existingBoxes.length; i++) {
        const e = existingBoxes[i];
        const ix = Math.max(0, Math.min(cand.maxX, e.maxX) - Math.max(cand.minX, e.minX));
        const iy = Math.max(0, Math.min(cand.maxY, e.maxY) - Math.max(cand.minY, e.minY));
        if (ix <= 0 || iy <= 0) continue;
        const inter = ix * iy;
        const eArea = Math.max(1, (e.maxX - e.minX) * (e.maxY - e.minY));
        const ratio = inter / Math.min(cArea, eArea);
        if (ratio > maxSingle) maxSingle = ratio;
        totalInter += inter;
      }
      return { maxSingle, totalCoverage: totalInter / cArea };
    }

    function spawnAmbientGesture(manualTrigger = false, forceBandIdx = -1): boolean {
      const archetypes = [
        "enso_grand",
        "crescent_fude",
        "caoshu_whip",
        "dragon_coil",
        "hane_arc",
        "zen_wave",
      ];
      let archetype = archetypes[Math.floor(Math.random() * archetypes.length)];
      if (archetype === lastArchetype) {
        archetype = archetypes[(archetypes.indexOf(archetype) + 2) % archetypes.length];
      }
      lastArchetype = archetype;

      const nowSec = performance.now() * 0.001;
      const existingBoxes = collectActiveBoxes(nowSec);
      const zone =
        manualTrigger && forceBandIdx < 0
          ? getVisibleSafeZone()
          : pickAmbientBandZone(existingBoxes, forceBandIdx);
      const zw = zone.maxX - zone.minX;
      const zh = zone.maxY - zone.minY;

      const sectors: [number, number][] = [
        [0.18, 0.34],
        [0.82, 0.34],
        [0.5, 0.66],
        [0.8, 0.68],
        [0.2, 0.68],
        [0.5, 0.34],
        [0.34, 0.5],
        [0.68, 0.5],
      ];
      const pad = 48;
      let best: { built: { pts: Point2D[]; settleBloom: boolean }; box: Box2D; ov: { maxSingle: number; totalCoverage: number } } | null = null;
      let bestScore = Infinity;

      for (let k = 0; k < 18; k++) {
        const sec = sectors[(sectorCursor + k) % sectors.length];
        const ox = zone.minX + Math.max(0.1, Math.min(0.9, sec[0] + (Math.random() - 0.5) * 0.22)) * zw;
        const oy = zone.minY + Math.max(0.14, Math.min(0.86, sec[1] + (Math.random() - 0.5) * 0.24)) * zh;
        const built = buildAmbientPath(archetype, ox, oy);
        const box = fitPathToZone(built.pts, pad, zone);
        const ov = evaluateOverlap(box, existingBoxes);
        const score = Math.max(ov.maxSingle, ov.totalCoverage);
        if (score < bestScore) {
          bestScore = score;
          best = { built, box, ov };
        }
        if (ov.maxSingle < 0.08 && ov.totalCoverage < 0.12) break;
      }
      sectorCursor = (sectorCursor + 3) % sectors.length;

      if (!best || (!manualTrigger && (best.ov.maxSingle >= 0.36 || best.ov.totalCoverage >= 0.44))) {
        return false;
      }

      const { pts, settleBloom } = best.built;
      const durationMs =
        archetype === "enso_grand"
          ? 4200 + Math.random() * 1300
          : archetype === "dragon_coil" || archetype === "zen_wave"
          ? 3600 + Math.random() * 1200
          : 3100 + Math.random() * 1100;

      const stroke = createLiveStroke(pts[0].x, pts[0].y, nowSec, nextLivePalette(), false, true, false);
      ambientRunners.push({
        stroke,
        archetype,
        path: pts,
        plannedBox: best.box,
        cursor: 0,
        elapsedMs: 0,
        durationMs,
        settleBloom,
        bloomMs: 0,
      });
      return true;
    }

    const ambientTimers: ReturnType<typeof setTimeout>[] = [];
    enterAmbientRef.current = () => {
      if (pathnameRef.current?.startsWith("/reader")) return;
      if (ambientRunners.length === 0) {
        spawnAmbientGesture(true);
        const bands = getPageAmbientBands();
        for (let b = 1; b < Math.min(3, bands.length); b++) {
          const tid = setTimeout(() => {
            if (inkModeRef.current === "ambient" && !pathnameRef.current?.startsWith("/reader")) {
              spawnAmbientGesture(false, b);
            }
          }, 350 * b);
          ambientTimers.push(tid);
        }
      }
    };

    clearInkRef.current = () => {
      liveStrokes.length = 0;
      ambientRunners.length = 0;
      activeMouseStroke = null;
      activeScrollStroke = null;
      frameMutated = true;
    };

    const onSpawnEvent = () => {
      spawnAmbientGesture(true);
    };
    const onClearEvent = () => {
      clearInkRef.current?.();
    };
    window.addEventListener(INK_SPAWN_EVENT, onSpawnEvent);
    window.addEventListener(INK_CLEAR_EVENT, onClearEvent);

    const onPointerMove = (e: PointerEvent) => {
      if (inkModeRef.current !== "interactive" || pathnameRef.current?.startsWith("/reader")) return;
      if (e.pointerType === "touch") return;
      const nowMs = performance.now();
      const nowSec = nowMs * 0.001;
      const sy = window.scrollY || 0;
      const evts = typeof e.getCoalescedEvents === "function" ? e.getCoalescedEvents() : null;
      const samples = evts && evts.length > 0 ? evts : [e];

      for (let k = 0; k < samples.length; k++) {
        const ev = samples[k];
        const docX = ev.clientX;
        const docY = ev.clientY + sy;

        if (!pointer.hasPos) {
          pointer.hasPos = true;
          pointer.clientX = ev.clientX;
          pointer.clientY = ev.clientY;
          pointer.targetX = docX;
          pointer.targetY = docY;
          pointer.tipX = docX;
          pointer.tipY = docY;
          pointer.lastMoveAt = nowMs;
          continue;
        }

        const dt = Math.max(3, Math.min(80, k === 0 ? nowMs - pointer.lastMoveAt : 4));
        const jump = Math.hypot(docX - pointer.targetX, docY - pointer.targetY);
        if (jump < 1.2) continue;

        const instSpeed = Math.min(4.0, jump / dt);
        pointer.smoothSpeed = pointer.smoothSpeed * 0.72 + instSpeed * 0.28;

        const wasResting =
          activeMouseStroke &&
          (activeMouseStroke.bloom !== null || nowMs - pointer.lastMoveAt > 260);
        if (!activeMouseStroke || activeMouseStroke.ended || wasResting) {
          if (activeMouseStroke) activeMouseStroke.ended = true;
          pointer.tipX = docX;
          pointer.tipY = docY;
          pointer.smoothSpeed = Math.min(1.2, instSpeed);
          activeMouseStroke = createLiveStroke(docX, docY, nowSec, null, false, false, false);
        } else {
          const prevTipX = pointer.tipX;
          const prevTipY = pointer.tipY;
          const blend = samples.length > 1 ? 0.72 : Math.min(0.84, 0.48 + pointer.smoothSpeed * 0.16);
          pointer.tipX += (docX - pointer.tipX) * blend;
          pointer.tipY += (docY - pointer.tipY) * blend;
          const { r, dry } = speedToBrushParams(pointer.smoothSpeed, false);
          addSplineSample(activeMouseStroke, pointer.tipX, pointer.tipY, r, dry, nowSec);
          if (pointer.smoothSpeed > 1.75 && Math.random() < 0.1) {
            emitWhipSplatter(
              pointer.tipX,
              pointer.tipY,
              pointer.tipX - prevTipX,
              pointer.tipY - prevTipY,
              nowSec,
              activeMouseStroke.pal
            );
          }
        }

        pointer.clientX = ev.clientX;
        pointer.clientY = ev.clientY;
        pointer.targetX = docX;
        pointer.targetY = docY;
      }
      pointer.lastMoveAt = nowMs;
    };

    const onPointerLeave = () => {
      if (activeMouseStroke) activeMouseStroke.ended = true;
      activeMouseStroke = null;
    };

    let pendingScrollY = window.scrollY || 0;
    let pendingScrollAt = 0;
    let scrollChanged = false;
    const onScroll = () => {
      pendingScrollY = window.scrollY || 0;
      pendingScrollAt = performance.now();
      scrollChanged = true;
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerleave", onPointerLeave);
    window.addEventListener("scroll", onScroll, { passive: true });

    function processBatchedScroll(nowMs: number, nowSec: number) {
      if (!scrollChanged) return;
      if (nowMs - pointer.lastScrollAt < 28) return;
      scrollChanged = false;
      const sy = pendingScrollY;
      const prevY = pointer.lastScrollY;
      pointer.lastScrollY = sy;

      if (inkModeRef.current !== "interactive" || pathnameRef.current?.startsWith("/reader")) return;
      const dy = sy - prevY;
      if (Math.abs(dy) < 2) return;

      const dt = Math.max(8, Math.min(90, nowMs - pointer.lastScrollAt));
      const vScroll = Math.abs(dy) / dt;
      const isNew =
        !activeScrollStroke || activeScrollStroke.ended || nowMs - pointer.lastScrollAt > 220;

      let baseX: number;
      if (pointer.hasPos && nowMs - pointer.lastMoveAt < 4000) {
        baseX = pointer.clientX;
      } else {
        if (isNew) pointer.scrollMarginSide *= -1;
        baseX =
          pointer.scrollMarginSide > 0
            ? w * (0.78 + Math.random() * 0.11)
            : w * (0.11 + Math.random() * 0.11);
      }

      const anchorYDoc = sy + (pointer.hasPos ? pointer.clientY : h * 0.48);
      if (isNew || !activeScrollStroke) {
        if (activeScrollStroke) activeScrollStroke.ended = true;
        activeScrollStroke = createLiveStroke(baseX, anchorYDoc, nowSec, null, true, false, false);
        activeScrollStroke.baseX = baseX;
        activeScrollStroke.swaySign = Math.random() < 0.5 ? 1 : -1;
        activeScrollStroke.smoothV = vScroll;
      }

      const scrollStroke = activeScrollStroke;
      scrollStroke.smoothV = (scrollStroke.smoothV || vScroll) * 0.72 + vScroll * 0.28;
      const { r, dry } = speedToBrushParams(scrollStroke.smoothV * 0.92, true);
      const swayX =
        (scrollStroke.baseX || baseX) +
        Math.sin(anchorYDoc * 0.0046 + scrollStroke.seed) *
          34 *
          (scrollStroke.swaySign || 1) +
        Math.cos(anchorYDoc * 0.011 + scrollStroke.seed) * 10;

      addSplineSample(scrollStroke, swayX, anchorYDoc, r, dry, nowSec);
      pointer.lastScrollAt = pendingScrollAt || nowMs;
    }

    let instScratch = new Float32Array(1024 * 8);

    function drawLiveStroke(
      st: LiveStroke,
      nowSec: number,
      viewTop: number,
      viewBot: number
    ) {
      if (!gl) return;
      const pts = st.pts;
      const hasBloom = st.bloom !== null;
      const n = pts.length;
      if (n < 2 && !hasBloom) return;

      const pad = 32;
      const clipMinY = Math.max(st.minY - pad, viewTop);
      const clipMaxY = Math.min(st.maxY + pad, viewBot);
      if (clipMaxY <= clipMinY) return;

      const localMinY = clipMinY - anchorY;
      const localMaxY = clipMaxY - anchorY;
      if (localMaxY < 0 || localMinY > canvasH) return;

      const sx = Math.max(0, Math.floor((st.minX - pad) * glScale));
      const ex = Math.min(bufW, Math.ceil((st.maxX + pad) * glScale));
      const syTop = Math.max(0, Math.floor(localMinY * glScale));
      const syBot = Math.min(bufH, Math.ceil(localMaxY * glScale));
      const sw = ex - sx;
      const sh = syBot - syTop;
      if (sw <= 1 || sh <= 1) return;
      const glSy = Math.max(0, bufH - syBot);

      const needed = (n + (hasBloom ? 1 : 0)) * 8;
      if (instScratch.length < needed) instScratch = new Float32Array(needed * 2);
      let count = 0;
      let ptr = 0;

      const totalDist = n > 0 ? pts[n - 1].dist : 0;
      const b = st.bloom;
      const bloomDeltaR = b ? Math.max(0, b.curR - b.startR) : 0;
      const maxLife = st.lifeSec + 0.08;

      for (let i = 0; i < n; i++) {
        const p = pts[i];
        if (nowSec - p.born > maxLife) continue;
        if (p.y + p.r * 1.6 < viewTop || p.y - p.r * 1.6 > viewBot) continue;

        const entry = Math.min(1.0, Math.pow((p.dist + 10) / 26, 0.58));
        const breath = 1.0 + 0.06 * Math.sin(p.dist * 0.024 + st.seed);
        let baseR = Math.max(4.5, p.r * (0.54 + 0.46 * entry) * breath);
        let effDry = p.dry;
        let effBorn = p.born;

        if (b && bloomDeltaR > 0.2) {
          const dFromTip = Math.max(0, totalDist - p.dist);
          if (dFromTip < 64) {
            const wt = Math.pow(1.0 - dFromTip / 64, 1.6);
            baseR += bloomDeltaR * wt * 0.86;
            effDry = p.dry * (1.0 - wt * 0.9);
            effBorn = Math.max(p.born, b.born - (1.0 - wt) * 0.45);
          }
        }

        const isExitTip = st.ended && i >= n - 4;
        const rxFactor = isExitTip ? 0.72 + effDry * 0.3 : 0.46 + effDry * 0.24;
        const rx = Math.max(8.0, baseR * rxFactor);

        instScratch[ptr++] = p.x;
        instScratch[ptr++] = p.y;
        instScratch[ptr++] = rx;
        instScratch[ptr++] = baseR;
        instScratch[ptr++] = p.ang;
        instScratch[ptr++] = effBorn;
        instScratch[ptr++] = effDry;
        instScratch[ptr++] = p.dist * 0.0025;
        count++;
      }

      if (b && nowSec - b.born <= maxLife && b.y + b.curR >= viewTop && b.y - b.curR <= viewBot) {
        instScratch[ptr++] = b.x;
        instScratch[ptr++] = b.y;
        instScratch[ptr++] = b.curR;
        instScratch[ptr++] = b.curR;
        instScratch[ptr++] = b.rot;
        instScratch[ptr++] = b.born;
        instScratch[ptr++] = 0.0;
        instScratch[ptr++] = -1.0;
        count++;
      }
      if (count === 0) return;

      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(sx, glSy, sw, sh);

      gl.bindFramebuffer(gl.FRAMEBUFFER, strokeFbo);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);

      gl.useProgram(stampProg);
      gl.bindVertexArray(stampVao);
      gl.uniform2f(sURes, w, canvasH);
      gl.uniform1f(sUAnchorY, anchorY);
      gl.uniform1f(sUNowSec, nowSec);
      gl.uniform1f(sUSeed, st.seed);
      gl.uniform1f(sULife, st.lifeSec);
      gl.uniform1f(sUFadeStart, st.fadeStartSec);
      gl.uniform1i(sUBristleTex, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bristleCombTex);
      gl.uniform1i(sUPaperTex, 1);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, paperGrainTex);

      const floatsCount = count * 8;
      gl.bindBuffer(gl.ARRAY_BUFFER, instBuf);
      if (floatsCount > instBufCapFloats) {
        instBufCapFloats = Math.max(floatsCount, instBufCapFloats * 2);
        gl.bufferData(gl.ARRAY_BUFFER, instBufCapFloats * 4, gl.DYNAMIC_DRAW);
      }
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, instScratch.subarray(0, floatsCount));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);

      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      gl.useProgram(compProg);
      gl.bindVertexArray(compVao);
      gl.uniform2f(cURes, bufW, bufH);
      gl.uniform1f(cUMaxAlpha, st.pal.alpha);
      gl.uniform3fv(cUCoreColor, st.pal.core);
      gl.uniform3fv(cUEdgeColor, st.pal.edge);
      gl.uniform1i(cUStrokeMask, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, strokeFboTex);

      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.bindVertexArray(null);
      gl.disable(gl.SCISSOR_TEST);
    }

    function calligraphicEase(t: number): number {
      if (t < 0.16) return (t / 0.16) * (t / 0.16) * 0.1;
      const u = (t - 0.16) / 0.84;
      return 0.1 + 0.9 * (1 - Math.pow(1 - u, 2.2));
    }

    let lastTime = performance.now();
    let cooldown = 2100;
    let rafId = 0;

    if (inkModeRef.current === "ambient" && !pathnameRef.current?.startsWith("/reader")) {
      enterAmbientRef.current();
    }

    function tick(now: number) {
      if (!gl) return;
      const dt = Math.min(48, now - lastTime);
      lastTime = now;
      const nowSec = now * 0.001;

      const mode = inkModeRef.current;
      const isReader = Boolean(pathnameRef.current?.startsWith("/reader"));
      const isActive = mode !== "off" && !isReader;

      processBatchedScroll(now, nowSec);

      if (isActive && mode === "ambient") {
        cooldown -= dt;
        const bandsCount = getPageAmbientBands().length;
        const maxAmbStrokes = Math.min(10, Math.max(4, bandsCount * 3));
        const maxAmbRunners = Math.min(3, Math.max(2, bandsCount));
        const realAmbientCount = liveStrokes.reduce(
          (acc, s) => acc + (s.isAmbient ? 1 : 0),
          0
        );
        if (
          ambientRunners.length < maxAmbRunners &&
          realAmbientCount < maxAmbStrokes &&
          cooldown <= 0
        ) {
          const spawned = spawnAmbientGesture(false);
          cooldown = spawned ? 2600 + Math.random() * 2200 : 1200;
        }
        for (let i = ambientRunners.length - 1; i >= 0; i--) {
          const r = ambientRunners[i];
          r.elapsedMs += dt;
          const rawP = Math.min(1, r.elapsedMs / r.durationMs);
          const targetIdx = Math.min(
            r.path.length - 1,
            Math.floor(calligraphicEase(rawP) * (r.path.length - 1))
          );
          while (r.cursor < targetIdx) {
            const prevPt = r.path[r.cursor];
            r.cursor++;
            const nextPt = r.path[r.cursor];
            const stepDist = Math.hypot(nextPt.x - prevPt.x, nextPt.y - prevPt.y);
            const u = r.cursor / (r.path.length - 1);
            const dyn = evalAmbientBrushDynamics(r.archetype, u);
            addSplineSample(r.stroke, nextPt.x, nextPt.y, dyn.r, dyn.dry, nowSec);
            if (r.archetype === "hane_arc" && u > 0.78 && stepDist > 2 && Math.random() < 0.08) {
              emitWhipSplatter(
                nextPt.x,
                nextPt.y,
                nextPt.x - prevPt.x,
                nextPt.y - prevPt.y,
                nowSec,
                r.stroke.pal
              );
            }
          }
          if (rawP >= 1) {
            if (r.settleBloom && r.bloomMs < 1800) {
              r.bloomMs += dt;
              const lastPt = r.stroke.pts[r.stroke.pts.length - 1];
              if (lastPt) {
                if (!r.stroke.bloom) {
                  const startR = Math.max(10, lastPt.r);
                  r.stroke.bloom = {
                    x: lastPt.x,
                    y: lastPt.y,
                    startR,
                    curR: startR,
                    maxR: Math.min(58, startR + 18),
                    rot: Math.random() * Math.PI * 2,
                    startedAt: now,
                    baseBorn: lastPt.born,
                    born: lastPt.born,
                  };
                }
                const bu = Math.min(1, r.bloomMs / 1800);
                const bg = bu * bu * (3 - 2 * bu);
                r.stroke.bloom.curR =
                  r.stroke.bloom.startR +
                  (r.stroke.bloom.maxR - r.stroke.bloom.startR) * bg;
                expandStrokeBounds(
                  r.stroke,
                  r.stroke.bloom.x,
                  r.stroke.bloom.y,
                  r.stroke.bloom.curR * 1.3
                );
                frameMutated = true;
              }
            } else {
              r.stroke.ended = true;
              ambientRunners.splice(i, 1);
            }
          }
        }
      } else if (ambientRunners.length > 0) {
        ambientRunners.forEach((r) => {
          r.stroke.ended = true;
        });
        ambientRunners.length = 0;
      }

      const isIdle = !isActive || liveStrokes.length === 0;
      if (isIdle) {
        if (canvasDirty) {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null);
          gl.disable(gl.SCISSOR_TEST);
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          canvasDirty = false;
        }
        rafId = requestAnimationFrame(tick);
        return;
      }

      ensureStrokeFbo(bufW, bufH);
      syncAnchor(false);

      if (mode === "interactive") {
        if (activeMouseStroke && !activeMouseStroke.ended) {
          const idleMs = now - pointer.lastMoveAt;
          const dx = pointer.targetX - pointer.tipX;
          const dy = pointer.targetY - pointer.tipY;
          const rem = Math.hypot(dx, dy);

          if (rem > 1.8) {
            const prevTipX = pointer.tipX;
            const prevTipY = pointer.tipY;
            const follow = Math.min(0.68, 0.36 + pointer.smoothSpeed * 0.16);
            pointer.tipX += dx * follow;
            pointer.tipY += dy * follow;
            const { r, dry } = speedToBrushParams(pointer.smoothSpeed, false);
            addSplineSample(activeMouseStroke, pointer.tipX, pointer.tipY, r, dry, nowSec);
            if (pointer.smoothSpeed > 1.45 && Math.random() < 0.14) {
              emitWhipSplatter(
                pointer.tipX,
                pointer.tipY,
                pointer.tipX - prevTipX,
                pointer.tipY - prevTipY,
                nowSec,
                activeMouseStroke.pal
              );
            }
          } else if (idleMs > 140 && activeMouseStroke.pts.length >= 2) {
            const lastPt = activeMouseStroke.pts[activeMouseStroke.pts.length - 1];
            if (!activeMouseStroke.bloom) {
              const startR = Math.max(5, lastPt.r);
              const maxR = Math.min(50, Math.max(34, startR + 22));
              activeMouseStroke.bloom = {
                x: lastPt.x,
                y: lastPt.y,
                startR,
                curR: startR,
                maxR,
                rot: Math.random() * Math.PI * 2,
                startedAt: now,
                baseBorn: lastPt.born,
                born: lastPt.born,
              };
            }
            const b = activeMouseStroke.bloom;
            const soakSec = (now - b.startedAt) * 0.001;
            const u = Math.min(1.0, soakSec / 3.0);
            const grow = u * u * (3.0 - 2.0 * u);
            b.curR = b.startR + (b.maxR - b.startR) * grow;
            b.born = Math.min(nowSec, b.baseBorn + Math.min(soakSec * 0.55, 1.25));
            expandStrokeBounds(activeMouseStroke, b.x, b.y, b.curR * 1.3);
            frameMutated = true;
            if (soakSec > 3.15) activeMouseStroke.ended = true;
          }
        }

        if (activeScrollStroke && !activeScrollStroke.ended && now - pointer.lastScrollAt > 200) {
          activeScrollStroke.ended = true;
        }
      }

      const curScrollY = window.scrollY || 0;
      const viewTop = curScrollY - 36;
      const viewBot = curScrollY + h + 36;
      let needsRedraw = frameMutated || !canvasDirty;

      for (let i = liveStrokes.length - 1; i >= 0; i--) {
        const st = liveStrokes[i];
        const pts = st.pts;
        const firstPt = pts.length ? pts[0] : null;
        const lastPt = pts.length ? pts[pts.length - 1] : null;
        const latestBorn = st.bloom
          ? Math.max(lastPt ? lastPt.born : 0, st.bloom.born)
          : lastPt
          ? lastPt.born
          : 0;
        if (!latestBorn || nowSec - latestBorn > st.lifeSec + 0.15) {
          if (st === activeMouseStroke) activeMouseStroke = null;
          if (st === activeScrollStroke) activeScrollStroke = null;
          liveStrokes.splice(i, 1);
          needsRedraw = true;
          continue;
        }
        const isVisible = !(st.maxY + 40 < viewTop || st.minY - 40 > viewBot);
        if (!isVisible) {
          st.paintedOnScreen = false;
          continue;
        }
        if (!st.paintedOnScreen) needsRedraw = true;
        const oldestBorn = firstPt ? firstPt.born : st.bloom ? st.bloom.born : latestBorn;
        if (nowSec - latestBorn < 0.12 || nowSec - oldestBorn >= st.fadeStartSec - 0.1) {
          needsRedraw = true;
        }
      }

      if (!needsRedraw) {
        rafId = requestAnimationFrame(tick);
        return;
      }

      frameMutated = false;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.disable(gl.SCISSOR_TEST);
      gl.blendEquation(gl.FUNC_ADD);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      canvasDirty = true;

      for (let i = 0; i < liveStrokes.length; i++) {
        const st = liveStrokes[i];
        if (st.maxY + 40 < viewTop || st.minY - 40 > viewBot) continue;
        drawLiveStroke(st, nowSec, viewTop, viewBot);
        st.paintedOnScreen = true;
      }

      rafId = requestAnimationFrame(tick);
    }

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      ambientTimers.forEach(clearTimeout);
      ro?.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener(INK_SPAWN_EVENT, onSpawnEvent);
      window.removeEventListener(INK_CLEAR_EVENT, onClearEvent);
    };
  }, []);

  if (pathname?.startsWith("/reader")) return null;

  return (
    <canvas
      id="ink-canvas"
      ref={canvasRef}
      aria-hidden="true"
      className="absolute top-0 left-0 pointer-events-none z-0"
    />
  );
}
