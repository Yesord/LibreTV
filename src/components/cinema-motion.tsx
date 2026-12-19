'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { usePathname } from 'next/navigation';

/**
 * NolenTV — 3D Private Cinema Auditorium Motion Engine (Locked 60 FPS)
 *
 * Architecture:
 *  1. 3D Cinema Lobby Double-Door Opening Sequence (true CSS 3D rotateY doors + synchronized WebGL dolly-in)
 *  2. Real-Time 3D WebGL Auditorium Shader:
 *     - Analytic 3D perspective cinema tunnel (curved acoustic ribs, warm champagne-gold aisle floor guides,
 *       wall sconces, subtle terraced theater seating silhouettes, breathing front silver screen)
 *     - Volumetric projector cone (Tyndall beam from upper projection booth with organic 24fps shimmer)
 *     - Smooth mouse-driven 3D head-look (yaw/pitch), scroll depth dolly, and dual dark/light theme interpolation
 *  3. 3D Perspective Floating Dust Motes (WebGL gl.POINTS bokeh sprites illuminated inside the projector beam)
 *  4. 2nd-Order Damped Spring 3D Poster Lightboxes + Specular Glare + Scroll-Aware Entrance
 *  5. Custom Cinema Aperture Cursor Lens, Magnetic Controls & Razor-Thin Film-Reel Progress Filament
 */

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface CardSpring {
  el: HTMLElement;
  rx: number;
  ry: number;
  ty: number;
  tz: number;
  sc: number;
  vrx: number;
  vry: number;
  vty: number;
  vtz: number;
  vsc: number;
  trx: number;
  try: number;
  tty: number;
  ttz: number;
  tsc: number;
  hovered: boolean;
}

interface MagneticItem {
  el: HTMLElement;
  x: number;
  y: number;
  tx: number;
  ty: number;
  strength: number;
  active: boolean;
}

// Shared intro dolly target so WebGL camera smoothly pushes forward into the screening hall as the 3D doors swing open
let introDollyTarget = 1;

export function CinemaMotion() {
  const pathname = usePathname();
  const isHome = pathname === '/';
  const [showIntro, setShowIntro] = useState(isHome);
  const [leaving, setLeaving] = useState(false);

  // --------------------------------------------------------------------------
  // MODULE 1: 3D Cinema Velvet Double-Door Opening Sequence (Homepage fresh load)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!showIntro) {
      introDollyTarget = 1;
      return;
    }

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || pathname !== '/') {
      introDollyTarget = 1;
      document.body.classList.remove('cinema-preloading');
      setShowIntro(false);
      return;
    }

    introDollyTarget = 0;
    document.body.classList.add('cinema-preloading');

    const curtain = document.getElementById('cinema-preloader');
    const bar = curtain?.querySelector<HTMLElement>('.cinema-pre-bar');
    const meta = curtain?.querySelector<HTMLElement>('.cinema-pre-meta');
    const timecode = curtain?.querySelector<HTMLElement>('.cinema-pre-timecode');

    const start = performance.now();
    const duration = 1380;
    let dismissed = false;
    let rafId = 0;
    let doneTimer: ReturnType<typeof setTimeout> | undefined;
    let removeTimer: ReturnType<typeof setTimeout> | undefined;

    const dismiss = () => {
      if (dismissed) return;
      dismissed = true;
      cancelAnimationFrame(rafId);
      if (doneTimer) clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKey);

      if (bar) bar.style.transform = 'scaleX(1)';
      if (meta) meta.textContent = '100%';
      if (timecode) timecode.textContent = '00:00:01:24';

      // Trigger 3D doors swinging open + WebGL camera dollying into the theater!
      introDollyTarget = 1;
      setLeaving(true);
      document.body.classList.remove('cinema-preloading');

      removeTimer = setTimeout(() => {
        setShowIntro(false);
      }, 1150);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Escape' || e.key === 'Enter') {
        dismiss();
      }
    };

    curtain?.addEventListener('pointerdown', dismiss, { once: true });
    window.addEventListener('keydown', onKey);

    const step = (now: number) => {
      if (dismissed) return;
      const t = clamp((now - start) / duration, 0, 1);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

      if (bar) bar.style.transform = `scaleX(${eased.toFixed(4)})`;
      if (meta) {
        const pct = Math.round(eased * 100);
        meta.textContent = `${pct < 10 ? '0' : ''}${pct}%`;
      }
      if (timecode) {
        const totalFrames = Math.round(eased * 48);
        const sec = Math.floor(totalFrames / 24);
        const frm = totalFrames % 24;
        timecode.textContent = `00:00:0${sec}:${frm < 10 ? '0' : ''}${frm}`;
      }

      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        doneTimer = setTimeout(dismiss, 180);
      }
    };

    rafId = requestAnimationFrame(step);
    const failsafe = setTimeout(dismiss, 2600);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(failsafe);
      if (doneTimer) clearTimeout(doneTimer);
      if (removeTimer) clearTimeout(removeTimer);
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('cinema-preloading');
      introDollyTarget = 1;
    };
  }, [showIntro, pathname]);

  // --------------------------------------------------------------------------
  // MODULE 2..6: Persistent 60 FPS 3D Cinema Auditorium + Spatial UI Engine
  // --------------------------------------------------------------------------
  useEffect(() => {
    const prefersReduced =
      window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const isFinePointer =
      window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    const state = {
      viewW: window.innerWidth || 1,
      viewH: window.innerHeight || 1,
      maxScroll: 0,
      scrollY: window.scrollY || 0,
      smoothScroll: 0,
      mouseX: (window.innerWidth || 1200) * 0.5,
      mouseY: (window.innerHeight || 800) * 0.45,
      normMouseX: 0.5,
      normMouseY: 0.45,
      camYaw: 0,
      camPitch: 0,
      introDolly: introDollyTarget,
      pointerMoved: false,
      pointerDown: false,
      hidden: document.hidden,
      fullscreen: Boolean(document.fullscreenElement),
      videoPlaying: false,
      isLight: !document.documentElement.classList.contains('dark'),
      themeMix: document.documentElement.classList.contains('dark') ? 0 : 1,
    };

    const updateMetrics = () => {
      state.viewW = window.innerWidth || 1;
      state.viewH = window.innerHeight || 1;
      state.maxScroll = Math.max(0, document.documentElement.scrollHeight - state.viewH);
    };
    updateMetrics();

    // --- Scroll Progress Filament ---
    const progressBar = document.createElement('div');
    progressBar.id = 'cinema-scroll-progress';
    progressBar.setAttribute('aria-hidden', 'true');
    document.body.appendChild(progressBar);
    let smoothProgress = 0;

    // --- Real-Time 3D Cinema Auditorium WebGL Canvas (2 ultra-fast passes: Hall + 3D Dust Motes) ---
    const canvas = document.createElement('canvas');
    canvas.id = 'cinema-webgl-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.insertBefore(canvas, document.body.firstChild);

    let renderWebGL: ((dt: number) => void) | null = null;
    const gl =
      canvas.getContext('webgl', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        powerPreference: 'default',
        preserveDrawingBuffer: false,
      }) || (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    const resizeCanvas = () => {
      if (!gl) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.25) * 0.68;
      const w = Math.max(360, Math.floor(state.viewW * scale));
      const h = Math.max(220, Math.floor(state.viewH * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    if (gl) {
      const compile = (type: number, source: string) => {
        const sh = gl.createShader(type);
        if (!sh) return null;
        gl.shaderSource(sh, source);
        gl.compileShader(sh);
        if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
          gl.deleteShader(sh);
          return null;
        }
        return sh;
      };

      const linkProgram = (vsSrc: string, fsSrc: string) => {
        const vs = compile(gl.VERTEX_SHADER, vsSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
        if (!vs || !fs) return null;
        const p = gl.createProgram();
        if (!p) return null;
        gl.attachShader(p, vs);
        gl.attachShader(p, fs);
        gl.linkProgram(p);
        if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
          gl.deleteProgram(p);
          return null;
        }
        return p;
      };

      // PASS 1: Analytic 3D Perspective Cinema Screening Hall + Volumetric Projector Cone
      const hallVert = `
        attribute vec2 aPos;
        varying vec2 vUv;
        void main() {
          vUv = aPos * 0.5 + 0.5;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;

      const hallFrag = `
        precision mediump float;
        varying vec2 vUv;
        uniform vec2 uRes;
        uniform float uTime;
        uniform vec2 uCam;       // smooth camera yaw/pitch from mouse
        uniform float uScroll;   // normalized scroll 0..1
        uniform float uDolly;    // intro walk-in dolly 0..1
        uniform float uThemeMix; // 0 = dark IMAX theater, 1 = bright screening gallery

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        void main() {
          vec2 uv = vUv;
          float aspect = uRes.x / max(uRes.y, 1.0);

          // 3D Camera Ray Setup (wide anamorphic 35mm cinema lens)
          vec2 ndc = (uv - 0.5) * 2.0;
          vec3 rd = normalize(vec3(ndc.x * aspect * 0.72, ndc.y * 0.72, 1.38));

          // Apply subtle head-look yaw & pitch
          float yaw = uCam.x * 0.16;
          float pitch = uCam.y * 0.10;
          float cy = cos(yaw), sy = sin(yaw);
          float cp = cos(pitch), sp = sin(pitch);
          rd.yz = mat2(cp, -sp, sp, cp) * rd.yz;
          rd.xz = mat2(cy, -sy, sy, cy) * rd.xz;

          // Camera position inside auditorium: walks forward during intro dolly + subtly glides on scroll
          float camZ = mix(-2.6, 0.0, uDolly) + uScroll * 2.1;
          vec3 ro = vec3(uCam.x * 0.24, -0.05 + uCam.y * 0.11, camZ);

          // Auditorium Box Dimensions (Half-width W, Floor Yf, Ceiling Yc, Front Screen Zs)
          float W = 2.42;
          float Yf = -1.26;
          float Yc = 1.44;
          float Zs = 6.8;

          // Analytic ray intersections with Left/Right walls, Floor, Ceiling, and Front Screen
          float tWallX = (rd.x > 0.0) ? (W - ro.x) / max(rd.x, 0.0001) : (-W - ro.x) / min(rd.x, -0.0001);
          float tFloor = (rd.y < -0.0001) ? (Yf - ro.y) / rd.y : 1e5;
          float tCeil  = (rd.y >  0.0001) ? (Yc - ro.y) / rd.y : 1e5;
          float tScreen = (rd.z > 0.0001) ? (Zs - ro.z) / rd.z : 1e5;

          float tMin = min(min(tWallX, tFloor), min(tCeil, tScreen));
          vec3 hit = ro + rd * tMin;

          // Identify surface: 0=screen, 1=wall, 2=floor, 3=ceiling
          int surf = 0;
          if (tWallX <= tFloor && tWallX <= tCeil && tWallX <= tScreen) surf = 1;
          else if (tFloor <= tCeil && tFloor <= tScreen) surf = 2;
          else if (tCeil <= tScreen) surf = 3;

          // Organic 24fps subtle cinema projector luminance modulation
          float filmPulse = 0.94 + 0.06 * sin(uTime * 1.4) + 0.02 * sin(uTime * 11.5);
          vec3 screenGlowCol = mix(
            vec3(0.14, 0.64, 0.86),
            vec3(0.76, 0.28, 0.54),
            0.5 + 0.5 * sin(uTime * 0.28 + hit.x * 0.35)
          );
          vec3 warmAmber = vec3(1.0, 0.72, 0.34);

          // Dark Obsidian IMAX Hall Shading
          vec3 darkCol = vec3(0.018, 0.024, 0.042);

          // Distance attenuation from screen & camera
          float distToScreen = max(0.2, Zs - hit.z);
          float screenBounce = exp(-distToScreen * 0.22) * filmPulse;

          if (surf == 0) {
            // GIANT FRONT CURVED SILVER SCREEN
            vec2 sp = vec2(hit.x / (W * 0.86), (hit.y - 0.14) / 1.05);
            float inFrame = smoothstep(1.04, 0.96, abs(sp.x)) * smoothstep(1.04, 0.96, abs(sp.y));
            float bevel = smoothstep(1.09, 1.01, abs(sp.x)) * smoothstep(1.09, 1.01, abs(sp.y)) - inFrame;

            // Soft animated cinema projection canvas on the distant screen
            float wave1 = sin(sp.x * 2.4 + uTime * 0.32) * cos(sp.y * 1.8 - uTime * 0.22);
            float wave2 = sin((sp.x - sp.y) * 3.1 - uTime * 0.45);
            vec3 proj = mix(vec3(0.05, 0.14, 0.24), vec3(0.16, 0.42, 0.58), 0.5 + 0.5 * wave1);
            proj += vec3(0.32, 0.10, 0.22) * (0.5 + 0.5 * wave2) * 0.48;
            proj += warmAmber * exp(-length(sp - vec2(0.0, 0.05)) * 2.2) * 0.14;

            // Soft vignette on the screen surface
            float scrVig = smoothstep(1.45, 0.15, length(sp * vec2(0.85, 1.0)));
            vec3 frameDark = vec3(0.014, 0.018, 0.032);
            darkCol = mix(frameDark, proj * scrVig * filmPulse * 0.82, inFrame);
            // Subtle luminous screen border
            darkCol += vec3(0.38, 0.78, 0.95) * max(0.0, bevel) * 0.24;
            // Stage footlight wash under screen
            float footWash = exp(-abs(hit.y - (Yf + 0.12)) * 4.5) * smoothstep(2.4, 0.0, abs(hit.x));
            darkCol += warmAmber * footWash * 0.16;
          } else if (surf == 1) {
            // LEFT & RIGHT ACOUSTIC RIBBED THEATER WALLS + WARM WALL SCONCES
            float ribFreq = 1.65;
            float ribPhase = fract(hit.z * ribFreq);
            float rib = smoothstep(0.0, 0.12, ribPhase) * smoothstep(1.0, 0.88, ribPhase);
            float ribD = (ribPhase - 0.08) * 14.0;
            float ribHighlight = exp(-(ribD * ribD));

            // Base acoustic velvet panel
            darkCol = vec3(0.024, 0.032, 0.056) * (0.55 + 0.45 * rib);
            darkCol += screenGlowCol * screenBounce * (0.16 + 0.22 * ribHighlight);

            // Warm luxury wall sconces repeating along the hall
            float sconceZ = abs(fract(hit.z * 0.52 + 0.25) - 0.5) * 1.92;
            float sconceY = hit.y - 0.20;
            float sconceCore = exp(-(sconceZ * sconceZ * 24.0 + sconceY * sconceY * 30.0));
            float sconceCone = exp(-(sconceZ * sconceZ * 4.4 + sconceY * sconceY * 1.8)) * smoothstep(-1.1, 0.65, sconceY);
            float zMask = smoothstep(-0.5, 1.1, hit.z) * smoothstep(Zs, Zs - 1.0, hit.z);
            darkCol += warmAmber * (sconceCore * 1.05 + sconceCone * 0.32) * zMask;

            // Thin cyan-gold architectural rail trim along upper wall
            float upperTrim = exp(-abs(hit.y - 1.15) * 34.0) * zMask;
            darkCol += mix(vec3(0.22, 0.74, 0.92), warmAmber, 0.35) * upperTrim * 0.35;
          } else if (surf == 2) {
            // AUDITORIUM FLOOR + TWIN GLOWING WARM-GOLD AISLE STRIPS + TERRACED SEATING SHADOWS
            float aisleX = 0.78;
            float stripDist = abs(abs(hit.x) - aisleX);
            float aisleGlow = exp(-stripDist * 28.0);
            float aisleHalo = exp(-stripDist * 5.2);

            // Repeating step-light dashes along the aisle
            float stepDash = 0.45 + 0.55 * smoothstep(0.25, 0.75, sin(hit.z * 4.8));
            float zMask = smoothstep(-1.0, 0.8, hit.z) * smoothstep(Zs, Zs - 0.6, hit.z);

            // Subtle floor reflection of the silver screen
            darkCol = vec3(0.018, 0.023, 0.040);
            darkCol += screenGlowCol * screenBounce * 0.22 * smoothstep(2.4, 0.0, abs(hit.x));
            darkCol += warmAmber * (aisleGlow * 0.88 * stepDash + aisleHalo * 0.18) * zMask;

            // Subtle tiered seating row silhouettes outside the center aisle
            float inSeating = smoothstep(aisleX + 0.08, aisleX + 0.28, abs(hit.x));
            float seatRows = smoothstep(0.15, 0.85, sin(hit.z * 3.8));
            darkCol *= mix(1.0, 0.52 + 0.30 * seatRows, inSeating);
          } else {
            // CURVED ACOUSTIC CEILING RIBS + SOFT PROJECTION BOOTH GLOW
            float archRib = 0.5 + 0.5 * cos(hit.z * 1.65 * 6.28318);
            darkCol = vec3(0.016, 0.022, 0.042) * (0.7 + 0.3 * archRib);
            darkCol += screenGlowCol * screenBounce * 0.16;
            // Overhead recess cove strip
            float cove = exp(-abs(abs(hit.x) - 1.55) * 18.0) * smoothstep(-0.5, 1.5, hit.z);
            darkCol += vec3(0.20, 0.62, 0.85) * cove * 0.22;
          }

          // Atmospheric hall depth fog
          float fog = 1.0 - exp(-tMin * 0.09);
          darkCol = mix(darkCol, vec3(0.022, 0.032, 0.058), fog * 0.55);

          // VOLUMETRIC PROJECTOR CONE (Tyndall beam from upper-center booth sweeping toward center)
          vec2 beamOrigin = vec2(0.0 + uCam.x * 0.14, 1.06 + uCam.y * 0.08);
          vec2 toP = vec2((uv.x - 0.5) * aspect, uv.y) - beamOrigin;
          float beamDist = max(0.08, -toP.y);
          float coneWidth = 0.06 + beamDist * 0.62;
          float beamX = toP.x / coneWidth;
          float beamProfile = exp(-(beamX * beamX) * 2.6);
          float beamFade = smoothstep(0.0, 0.16, -toP.y) * exp(-beamDist * 1.12);
          float beamStreaks = 0.78 + 0.22 * sin(beamX * 9.0 + uTime * 0.55) * cos(beamDist * 5.0 - uTime * 0.4);
          vec3 beamCol = mix(vec3(0.32, 0.78, 0.96), warmAmber, 0.34 + 0.18 * sin(uTime * 0.35));
          darkCol += beamCol * beamProfile * beamFade * beamStreaks * 0.26 * filmPulse;

          // Subtle foreground velvet vignette
          float vig = smoothstep(1.52, 0.32, length(ndc * vec2(0.78, 0.92)));
          darkCol *= mix(0.55, 1.0, vig);

          // Light Mode: Bright Architectural Screening Gallery (same 3D geometry cues, airy alabaster palette)
          vec3 lightBase = mix(vec3(0.955, 0.964, 0.982), vec3(0.905, 0.932, 0.976), clamp(tMin * 0.09, 0.0, 1.0));
          float lightRib = 0.5 + 0.5 * cos(hit.z * 1.65 * 6.28318);
          if (surf == 1) lightBase -= vec3(0.035, 0.032, 0.025) * lightRib;
          if (surf == 2) {
            float lStrip = exp(-abs(abs(hit.x) - 0.78) * 14.0);
            lightBase = mix(lightBase, vec3(0.84, 0.91, 0.99), lStrip * 0.45);
          }
          lightBase += vec3(0.18, 0.52, 0.88) * beamProfile * beamFade * 0.10;

          vec3 finalCol = mix(darkCol, lightBase, uThemeMix);

          // Delicate 35mm film grain
          float grain = (hash(uv * 320.0 + fract(uTime * 12.0) * 17.0) - 0.5) * mix(0.018, 0.008, uThemeMix);
          finalCol += grain;

          gl_FragColor = vec4(finalCol, 1.0);
        }
      `;

      // PASS 2: 3D Perspective Floating Dust Motes Illuminated by Projector Beam
      const dustVert = `
        attribute vec3 aSeed; // x: -1..1, y: -1..1, z: 0..1 depth phase
        attribute float aSize;
        uniform float uTime;
        uniform vec2 uCam;
        uniform float uScroll;
        uniform float uDolly;
        uniform vec2 uRes;
        varying float vAlpha;
        varying float vWarm;

        void main() {
          float z = fract(aSeed.z - uTime * 0.028 - uScroll * 0.35 - uDolly * 0.25);
          float depth = mix(1.0, 8.5, z);

          // Gentle organic buoyancy drift in 3D space
          float x = aSeed.x * 2.2 + sin(uTime * 0.42 + aSeed.y * 6.28 + aSeed.z * 9.0) * 0.16;
          float y = aSeed.y * 1.35 + cos(uTime * 0.35 + aSeed.x * 5.2 + aSeed.z * 7.0) * 0.14;

          // Subtle camera parallax matching hall ray rotation
          x -= uCam.x * (0.28 + depth * 0.12);
          y -= uCam.y * (0.18 + depth * 0.08);

          float aspect = uRes.x / max(uRes.y, 1.0);
          vec2 proj = vec2(x / (depth * 0.72 * aspect), y / (depth * 0.72));

          gl_Position = vec4(proj, 0.0, 1.0);

          // Depth-of-field bokeh size
          float px = (aSize * 9.5) / depth;
          gl_PointSize = clamp(px * (uRes.y / 680.0), 1.5, 11.0);

          // Brighter inside the center projector beam cone, smoothly fades at near/far planes
          float beamProjX = proj.x / (0.28 + max(0.0, 0.9 - proj.y) * 0.48);
          float inBeam = exp(-(beamProjX * beamProjX) * 2.2);
          float depthFade = smoothstep(0.02, 0.18, z) * smoothstep(0.98, 0.72, z);
          float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + aSeed.x * 19.0 + aSeed.y * 13.0);
          vAlpha = depthFade * (0.14 + 0.76 * inBeam) * twinkle;
          vWarm = fract(aSeed.x * 13.7 + aSeed.y * 7.3);
        }
      `;

      const dustFrag = `
        precision mediump float;
        uniform float uThemeMix;
        varying float vAlpha;
        varying float vWarm;

        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float r = length(c);
          if (r > 0.5) discard;
          float soft = pow(max(0.0001, 1.0 - r * 2.0), 2.2);

          vec3 cyanTint = vec3(0.42, 0.86, 1.0);
          vec3 goldTint = vec3(1.0, 0.82, 0.48);
          vec3 col = mix(cyanTint, goldTint, step(0.45, vWarm));
          float alpha = soft * vAlpha * mix(0.62, 0.18, uThemeMix);
          gl_FragColor = vec4(col * alpha, alpha);
        }
      `;

      const hallProg = linkProgram(hallVert, hallFrag);
      const dustProg = linkProgram(dustVert, dustFrag);

      if (hallProg && dustProg) {
        // Hall fullscreen triangle buffer
        const hallBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, hallBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

        const hallPosLoc = gl.getAttribLocation(hallProg, 'aPos');
        const hRes = gl.getUniformLocation(hallProg, 'uRes');
        const hTime = gl.getUniformLocation(hallProg, 'uTime');
        const hCam = gl.getUniformLocation(hallProg, 'uCam');
        const hScroll = gl.getUniformLocation(hallProg, 'uScroll');
        const hDolly = gl.getUniformLocation(hallProg, 'uDolly');
        const hTheme = gl.getUniformLocation(hallProg, 'uThemeMix');

        // 150 3D dust motes (deterministic pseudo-random layout)
        const COUNT = 150;
        const seeds = new Float32Array(COUNT * 4);
        let rng = 1337;
        const nextRand = () => {
          rng = (rng * 16807) % 2147483647;
          return (rng - 1) / 2147483646;
        };
        for (let i = 0; i < COUNT; i++) {
          seeds[i * 4 + 0] = nextRand() * 2 - 1;
          seeds[i * 4 + 1] = nextRand() * 2 - 1;
          seeds[i * 4 + 2] = nextRand();
          seeds[i * 4 + 3] = 0.55 + nextRand() * 1.15;
        }
        const dustBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
        gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);

        const dustSeedLoc = gl.getAttribLocation(dustProg, 'aSeed');
        const dustSizeLoc = gl.getAttribLocation(dustProg, 'aSize');
        const dTime = gl.getUniformLocation(dustProg, 'uTime');
        const dCam = gl.getUniformLocation(dustProg, 'uCam');
        const dScroll = gl.getUniformLocation(dustProg, 'uScroll');
        const dDolly = gl.getUniformLocation(dustProg, 'uDolly');
        const dRes = gl.getUniformLocation(dustProg, 'uRes');
        const dTheme = gl.getUniformLocation(dustProg, 'uThemeMix');

        resizeCanvas();
        let elapsed = 0;
        let revealed = false;

        renderWebGL = (dt: number) => {
          if (state.hidden || state.fullscreen || state.videoPlaying) return;
          elapsed += dt;

          // Smooth 3D camera yaw/pitch + breathing motion + intro walk-in dolly
          const targetYaw = (state.normMouseX - 0.5) * 2.0 + Math.sin(elapsed * 0.22) * 0.08;
          const targetPitch = (0.5 - state.normMouseY) * 2.0 + Math.cos(elapsed * 0.18) * 0.05;
          const camEase = 1 - Math.exp(-3.8 * dt);
          state.camYaw = lerp(state.camYaw, targetYaw, camEase);
          state.camPitch = lerp(state.camPitch, targetPitch, camEase);

          const targetScroll = state.maxScroll > 10 ? clamp(state.scrollY / state.maxScroll, 0, 1) : 0;
          state.smoothScroll = lerp(state.smoothScroll, targetScroll, 1 - Math.exp(-6.5 * dt));
          state.introDolly = lerp(state.introDolly, introDollyTarget, 1 - Math.exp(-2.8 * dt));
          state.themeMix = lerp(state.themeMix, state.isLight ? 1 : 0, 1 - Math.exp(-5.5 * dt));

          // Publish camera tilt variables for subtle 3D spatial parallax on the marquee hero
          document.documentElement.style.setProperty('--cam-ry', `${(state.camYaw * 3.2).toFixed(2)}deg`);
          document.documentElement.style.setProperty('--cam-rx', `${(state.camPitch * 2.4).toFixed(2)}deg`);

          // Pass 1: 3D Cinema Auditorium
          gl.disable(gl.BLEND);
          gl.useProgram(hallProg);
          gl.bindBuffer(gl.ARRAY_BUFFER, hallBuf);
          gl.enableVertexAttribArray(hallPosLoc);
          gl.vertexAttribPointer(hallPosLoc, 2, gl.FLOAT, false, 0, 0);
          if (dustSizeLoc >= 0) gl.disableVertexAttribArray(dustSizeLoc);

          gl.uniform2f(hRes, canvas.width, canvas.height);
          gl.uniform1f(hTime, elapsed);
          gl.uniform2f(hCam, state.camYaw, state.camPitch);
          gl.uniform1f(hScroll, state.smoothScroll);
          gl.uniform1f(hDolly, state.introDolly);
          gl.uniform1f(hTheme, state.themeMix);
          gl.drawArrays(gl.TRIANGLES, 0, 3);

          // Pass 2: 3D Floating Dust Motes in Projector Cone
          gl.enable(gl.BLEND);
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.useProgram(dustProg);
          gl.bindBuffer(gl.ARRAY_BUFFER, dustBuf);
          gl.enableVertexAttribArray(dustSeedLoc);
          gl.vertexAttribPointer(dustSeedLoc, 3, gl.FLOAT, false, 16, 0);
          if (dustSizeLoc >= 0) {
            gl.enableVertexAttribArray(dustSizeLoc);
            gl.vertexAttribPointer(dustSizeLoc, 1, gl.FLOAT, false, 16, 12);
          }
          gl.uniform1f(dTime, elapsed);
          gl.uniform2f(dCam, state.camYaw, state.camPitch);
          gl.uniform1f(dScroll, state.smoothScroll);
          gl.uniform1f(dDolly, state.introDolly);
          gl.uniform2f(dRes, canvas.width, canvas.height);
          gl.uniform1f(dTheme, state.themeMix);
          gl.drawArrays(gl.POINTS, 0, COUNT);

          if (!revealed) {
            revealed = true;
            canvas.classList.add('is-ready');
            document.documentElement.classList.add('cinema-webgl-ready');
          }
        };
      }
      if (!renderWebGL) canvas.remove();
    } else {
      canvas.remove();
    }

    // --- Custom Cinema Aperture Cursor Lens ---
    let cursorDot: HTMLDivElement | null = null;
    let cursorRing: HTMLDivElement | null = null;
    let ringX = state.mouseX;
    let ringY = state.mouseY;
    let ringScale = 1;
    let targetScale = 1;

    const setCursorCls = (cls: string, on: boolean) => {
      document.documentElement.classList.toggle(cls, on);
    };

    if (isFinePointer) {
      cursorDot = document.createElement('div');
      cursorDot.className = 'cinema-cursor-dot';
      cursorDot.setAttribute('aria-hidden', 'true');
      cursorRing = document.createElement('div');
      cursorRing.className = 'cinema-cursor-ring';
      cursorRing.setAttribute('aria-hidden', 'true');
      document.body.appendChild(cursorDot);
      document.body.appendChild(cursorRing);
      setCursorCls('cinema-cursor-ready', true);
    }

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      state.mouseX = e.clientX;
      state.mouseY = e.clientY;
      state.normMouseX = clamp(e.clientX / Math.max(state.viewW, 1), 0, 1);
      state.normMouseY = clamp(e.clientY / Math.max(state.viewH, 1), 0, 1);

      if (!isFinePointer) return;
      if (!state.pointerMoved) {
        state.pointerMoved = true;
        ringX = e.clientX;
        ringY = e.clientY;
        setCursorCls('cinema-cursor-visible', true);
      }
      const el = e.target as HTMLElement | null;
      const isNative = Boolean(el?.closest('.art-video-player, video, iframe'));
      const isText = Boolean(el?.closest('input, textarea, select, [contenteditable="true"]'));
      const isCard = Boolean(el?.closest('.card'));
      const isInteractive = Boolean(el?.closest('a, button, label, [role="button"]'));

      setCursorCls('cinema-cursor-native', isNative);
      setCursorCls('cinema-cursor-text', isText);
      setCursorCls('cinema-cursor-card', !isNative && !isText && isCard);
      setCursorCls('cinema-cursor-hover', !isNative && !isText && !isCard && isInteractive);
      targetScale = isCard ? 1.48 : isInteractive ? 1.32 : 1;
    };

    const onPointerDown = (e: PointerEvent) => {
      if (!isFinePointer || (e.pointerType && e.pointerType !== 'mouse')) return;
      state.pointerDown = true;
      setCursorCls('cinema-cursor-down', true);
      const el = e.target as HTMLElement | null;
      if (el?.closest('.art-video-player, video, input, textarea')) return;
      const halo = document.createElement('div');
      halo.className = 'cinema-click-halo';
      halo.style.setProperty('--hx', `${e.clientX}px`);
      halo.style.setProperty('--hy', `${e.clientY}px`);
      document.body.appendChild(halo);
      setTimeout(() => halo.remove(), 540);
    };

    const onPointerUp = () => {
      state.pointerDown = false;
      setCursorCls('cinema-cursor-down', false);
    };
    const onMouseLeave = () => setCursorCls('cinema-cursor-visible', false);
    const onMouseEnter = () => {
      if (state.pointerMoved) setCursorCls('cinema-cursor-visible', true);
    };

    // --- 2nd-Order Elastic 3D Poster Lightboxes + Specular Glare + Perspective Reveal ---
    const activeSprings = new Set<CardSpring>();
    const cardBound = new WeakSet<HTMLElement>();
    const activeMagnetics = new Set<MagneticItem>();
    const magneticBound = new WeakSet<HTMLElement>();

    const revealObserver =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              entries.forEach((entry) => {
                if (!entry.isIntersecting) return;
                const el = entry.target as HTMLElement;
                el.classList.add('is-visible');
                setTimeout(() => el.classList.add('is-settled'), 740);
                revealObserver?.unobserve(el);
              });
            },
            { rootMargin: '0px 0px -18px 0px', threshold: 0.03 }
          )
        : null;

    const bindCard = (card: HTMLElement, idx: number) => {
      if (cardBound.has(card)) return;
      cardBound.add(card);

      card.classList.add('cinema-reveal-card');
      card.style.setProperty('--reveal-delay', `${Math.min((idx % 16) * 30, 380)}ms`);
      if (revealObserver) revealObserver.observe(card);
      else card.classList.add('is-visible', 'is-settled');

      if (!isFinePointer) return;

      const s: CardSpring = {
        el: card,
        rx: 0,
        ry: 0,
        ty: 0,
        tz: 0,
        sc: 1,
        vrx: 0,
        vry: 0,
        vty: 0,
        vtz: 0,
        vsc: 0,
        trx: 0,
        try: 0,
        tty: 0,
        ttz: 0,
        tsc: 1,
        hovered: false,
      };

      const isExpandedMulti = () => Boolean(card.querySelector('[aria-expanded="true"]'));

      card.addEventListener(
        'pointerenter',
        () => {
          if (isExpandedMulti()) return;
          s.hovered = true;
          s.tty = -6;
          s.ttz = 18;
          s.tsc = 1.036;
          card.classList.add('is-spring-active');
          card.style.setProperty('--spot-o', '1');
          activeSprings.add(s);
        },
        { passive: true }
      );

      card.addEventListener(
        'pointermove',
        (e) => {
          if (isExpandedMulti()) {
            s.trx = s.try = s.tty = s.ttz = 0;
            s.tsc = 1;
            card.style.setProperty('--spot-o', '0');
            activeSprings.add(s);
            return;
          }
          const r = card.getBoundingClientRect();
          if (r.width < 12 || r.height < 12) return;
          const px = clamp((e.clientX - r.left) / r.width, 0, 1);
          const py = clamp((e.clientY - r.top) / r.height, 0, 1);
          card.style.setProperty('--spot-x', `${(px * 100).toFixed(1)}%`);
          card.style.setProperty('--spot-y', `${(py * 100).toFixed(1)}%`);

          const maxTilt = r.width > r.height * 1.1 ? 7.5 : 15;
          s.trx = (0.5 - py) * maxTilt;
          s.try = (px - 0.5) * maxTilt;
          activeSprings.add(s);
        },
        { passive: true }
      );

      card.addEventListener(
        'pointerleave',
        () => {
          s.hovered = false;
          s.trx = s.try = s.tty = s.ttz = 0;
          s.tsc = 1;
          card.style.setProperty('--spot-o', '0');
          activeSprings.add(s);
        },
        { passive: true }
      );
    };

    const bindMagnetic = (el: HTMLElement, strength = 5.5) => {
      if (!isFinePointer || magneticBound.has(el)) return;
      magneticBound.add(el);
      const m: MagneticItem = { el, x: 0, y: 0, tx: 0, ty: 0, strength, active: false };
      el.addEventListener(
        'pointerenter',
        () => {
          m.active = true;
          activeMagnetics.add(m);
        },
        { passive: true }
      );
      el.addEventListener(
        'pointermove',
        (e) => {
          const r = el.getBoundingClientRect();
          if (r.width < 8 || r.height < 8) return;
          const dx = (e.clientX - (r.left + r.width * 0.5)) / (r.width * 0.5);
          const dy = (e.clientY - (r.top + r.height * 0.5)) / (r.height * 0.5);
          m.tx = clamp(dx, -1, 1) * m.strength;
          m.ty = clamp(dy, -1, 1) * m.strength;
          activeMagnetics.add(m);
        },
        { passive: true }
      );
      el.addEventListener(
        'pointerleave',
        () => {
          m.active = false;
          m.tx = m.ty = 0;
          activeMagnetics.add(m);
        },
        { passive: true }
      );
    };

    const watchVideos = () => {
      document.querySelectorAll<HTMLVideoElement>('video').forEach((v) => {
        if (v.dataset.cinemaWatched === '1') return;
        v.dataset.cinemaWatched = '1';
        v.addEventListener('playing', () => {
          state.videoPlaying = true;
          document.documentElement.classList.add('cinema-playing');
        });
        v.addEventListener('pause', () => {
          state.videoPlaying = false;
          document.documentElement.classList.remove('cinema-playing');
        });
        v.addEventListener('ended', () => {
          state.videoPlaying = false;
          document.documentElement.classList.remove('cinema-playing');
        });
      });
    };

    const scanDOM = () => {
      document.querySelectorAll<HTMLElement>('.card').forEach((card, i) => bindCard(card, i));
      document
        .querySelectorAll<HTMLElement>('header nav button, header nav a, .cinema-magnetic')
        .forEach((el) => bindMagnetic(el, 5));
      watchVideos();
      updateMetrics();
    };
    scanDOM();

    let scanTimer: ReturnType<typeof setTimeout> | undefined;
    const domObserver = new MutationObserver(() => {
      if (scanTimer) clearTimeout(scanTimer);
      scanTimer = setTimeout(scanDOM, 50);
    });
    domObserver.observe(document.body, { childList: true, subtree: true });

    const themeObserver = new MutationObserver(() => {
      state.isLight = !document.documentElement.classList.contains('dark');
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });

    const onScroll = () => {
      state.scrollY = window.scrollY || 0;
    };
    const onResize = () => {
      updateMetrics();
      resizeCanvas();
    };
    const onVisibility = () => {
      state.hidden = document.hidden;
    };
    const onFullscreen = () => {
      state.fullscreen = Boolean(document.fullscreenElement);
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('pointerdown', onPointerDown, { passive: true });
    document.addEventListener('pointerup', onPointerUp, { passive: true });
    document.addEventListener('mouseleave', onMouseLeave);
    document.addEventListener('mouseenter', onMouseEnter);
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onResize, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('fullscreenchange', onFullscreen);

    // --- Unified 60 FPS Ticker ---
    let last = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now;

      if (!state.hidden) {
        if (renderWebGL) renderWebGL(dt);

        // Scroll progress filament
        const targetProg = state.maxScroll > 10 ? clamp(state.scrollY / state.maxScroll, 0, 1) : 0;
        smoothProgress = lerp(smoothProgress, targetProg, 1 - Math.exp(-14 * dt));
        if (Math.abs(smoothProgress - targetProg) < 0.0005) smoothProgress = targetProg;
        progressBar.style.transform = `scaleX(${smoothProgress.toFixed(4)})`;

        // Cursor lens
        if (cursorDot && cursorRing && state.pointerMoved) {
          const follow = 1 - Math.exp(-15 * dt);
          ringX = lerp(ringX, state.mouseX, follow);
          ringY = lerp(ringY, state.mouseY, follow);
          const wanted = state.pointerDown ? targetScale * 0.8 : targetScale;
          ringScale = lerp(ringScale, wanted, 1 - Math.exp(-16 * dt));
          cursorDot.style.transform = `translate3d(${state.mouseX.toFixed(1)}px,${state.mouseY.toFixed(1)}px,0)`;
          cursorRing.style.transform = `translate3d(${ringX.toFixed(1)}px,${ringY.toFixed(1)}px,0) scale(${ringScale.toFixed(3)})`;
        }

        // 2nd-order damped 3D card springs
        if (activeSprings.size > 0) {
          const sdt = Math.min(dt, 0.032);
          const k = 225;
          const d = 17.5;
          activeSprings.forEach((s) => {
            if (!s.el.isConnected) {
              activeSprings.delete(s);
              return;
            }
            s.vrx += ((s.trx - s.rx) * k - s.vrx * d) * sdt;
            s.vry += ((s.try - s.ry) * k - s.vry * d) * sdt;
            s.vty += ((s.tty - s.ty) * k - s.vty * d) * sdt;
            s.vtz += ((s.ttz - s.tz) * k - s.vtz * d) * sdt;
            s.vsc += ((s.tsc - s.sc) * k - s.vsc * d) * sdt;

            s.rx += s.vrx * sdt;
            s.ry += s.vry * sdt;
            s.ty += s.vty * sdt;
            s.tz += s.vtz * sdt;
            s.sc += s.vsc * sdt;

            const settled =
              !s.hovered &&
              Math.abs(s.rx) < 0.04 &&
              Math.abs(s.ry) < 0.04 &&
              Math.abs(s.ty) < 0.04 &&
              Math.abs(s.tz) < 0.08 &&
              Math.abs(s.sc - 1) < 0.001 &&
              Math.abs(s.vrx) < 0.05 &&
              Math.abs(s.vry) < 0.05;

            if (settled) {
              s.rx = s.ry = s.ty = s.tz = s.vrx = s.vry = s.vty = s.vtz = s.vsc = 0;
              s.sc = 1;
              s.el.style.transform = '';
              s.el.classList.remove('is-spring-active');
              activeSprings.delete(s);
            } else {
              s.el.style.transform = `perspective(960px) translate3d(0,${s.ty.toFixed(2)}px,${s.tz.toFixed(1)}px) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) scale(${s.sc.toFixed(4)})`;
            }
          });
        }

        // Magnetic controls
        if (activeMagnetics.size > 0) {
          const mk = 1 - Math.exp(-14 * dt);
          activeMagnetics.forEach((m) => {
            if (!m.el.isConnected) {
              activeMagnetics.delete(m);
              return;
            }
            m.x = lerp(m.x, m.tx, mk);
            m.y = lerp(m.y, m.ty, mk);
            if (!m.active && Math.abs(m.x) < 0.05 && Math.abs(m.y) < 0.05) {
              m.x = m.y = 0;
              m.el.style.transform = '';
              activeMagnetics.delete(m);
            } else {
              m.el.style.transform = `translate3d(${m.x.toFixed(2)}px,${m.y.toFixed(2)}px,0)`;
            }
          });
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      if (scanTimer) clearTimeout(scanTimer);
      domObserver.disconnect();
      themeObserver.disconnect();
      revealObserver?.disconnect();
      document.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('pointerup', onPointerUp);
      document.removeEventListener('mouseleave', onMouseLeave);
      document.removeEventListener('mouseenter', onMouseEnter);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('fullscreenchange', onFullscreen);
      progressBar.remove();
      canvas.remove();
      cursorDot?.remove();
      cursorRing?.remove();
      document.documentElement.classList.remove(
        'cinema-webgl-ready',
        'cinema-playing',
        'cinema-cursor-ready',
        'cinema-cursor-visible',
        'cinema-cursor-hover',
        'cinema-cursor-card',
        'cinema-cursor-down',
        'cinema-cursor-text',
        'cinema-cursor-native'
      );
    };
  }, []);

  if (!showIntro) return null;

  return (
    <div id="cinema-preloader" className={leaving ? 'is-leaving' : undefined} aria-hidden="true">
      {/* 3D Velvet Cinema Auditorium Doors (swing open in true perspective!) */}
      <div className="cinema-doors-3d">
        <div className="cinema-door cinema-door-left">
          <div className="cinema-door-panel" />
          <div className="cinema-door-trim" />
          <div className="cinema-door-handle" />
        </div>
        <div className="cinema-door cinema-door-right">
          <div className="cinema-door-panel" />
          <div className="cinema-door-trim" />
          <div className="cinema-door-handle" />
        </div>
      </div>

      {/* Projector Light Leaking Through the Door Seam */}
      <div className="cinema-door-seam-glow" />
      <div className="cinema-pre-backdrop" />
      <div className="cinema-pre-flare" />

      {/* Cinema Viewfinder Registration Frame & SMPTE HUD */}
      <div className="cinema-pre-frame">
        <span className="cinema-corner tl" />
        <span className="cinema-corner tr" />
        <span className="cinema-corner bl" />
        <span className="cinema-corner br" />
        <div className="cinema-pre-hud-top">
          <span className="cinema-rec-dot" />
          <span>SCREEN 01 · IMAX 2.39:1 · 24FPS</span>
        </div>
        <div className="cinema-pre-hud-bottom">
          <span className="cinema-pre-timecode">00:00:00:00</span>
          <span className="cinema-pre-skip">CLICK OR SPACE TO ENTER</span>
        </div>
      </div>

      {/* Floating 3D Cinema Crest & Split-Letter Wordmark */}
      <div className="cinema-pre-stage">
        <div className="cinema-aperture-wrap">
          <svg className="cinema-aperture-svg" viewBox="0 0 120 120" fill="none">
            <defs>
              <linearGradient id="cinemaRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="48%" stopColor="#fbbf24" />
                <stop offset="100%" stopColor="#fb7185" />
              </linearGradient>
            </defs>
            <circle
              className="cinema-ring-outer"
              cx="60"
              cy="60"
              r="52"
              stroke="url(#cinemaRingGrad)"
              strokeWidth="1.5"
              strokeDasharray="327"
              strokeDashoffset="327"
            />
            <circle
              className="cinema-ring-ticks"
              cx="60"
              cy="60"
              r="44"
              stroke="rgba(251, 191, 36, 0.32)"
              strokeWidth="1"
              strokeDasharray="2 7"
            />
            <path
              className="cinema-ring-cam"
              d="M71 55.2L80.1 50.65A2 2 0 0183 52.44v15.12a2 2 0 01-2.9 1.79L71 64.8M43 72h22a4 4 0 004-4V52a4 4 0 00-4-4H43a4 4 0 00-4 4v16a4 4 0 004 4z"
              stroke="url(#cinemaRingGrad)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
        <div className="cinema-pre-eyebrow">NOW ENTERING · PRIVATE SCREENING HALL</div>
        <div className="cinema-pre-wordmark">
          {'NOLENTV'.split('').map((ch, idx) => (
            <span key={idx} style={{ '--ci': idx } as CSSProperties}>
              {ch}
            </span>
          ))}
        </div>
        <div className="cinema-pre-tagline">步入光影 · 自由观影</div>
        <div className="cinema-pre-progress-wrap">
          <div className="cinema-pre-track">
            <div className="cinema-pre-bar" />
          </div>
          <div className="cinema-pre-meta">00%</div>
        </div>
      </div>
    </div>
  );
}
