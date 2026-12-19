'use client';

import { useEffect, useState, type CSSProperties } from 'react';
import { usePathname } from 'next/navigation';

/**
 * NolenTV — Obsidian Cinema Atelier Motion Engine (React 19 / Next.js 15 Native)
 * - Signature split-shutter cinema opening animation on `/` (click / Space / Esc to skip)
 * - Dual dark/light WebGL anamorphic cinema atmosphere canvas (auto-pauses during video playback/fullscreen)
 * - Razor-thin luminous scroll progress filament
 * - Custom cinema aperture cursor lens & click halo (auto-yields to inputs & ArtPlayer)
 * - 2nd-order damped spring 3D cards + specular spotlight + staggered perspective reveal
 * - Magnetic micro-interactions on header controls
 */

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

interface CardSpring {
  el: HTMLElement;
  rx: number;
  ry: number;
  ty: number;
  sc: number;
  vrx: number;
  vry: number;
  vty: number;
  vsc: number;
  trx: number;
  try: number;
  tty: number;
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

export function CinemaMotion() {
  const pathname = usePathname();
  const isHome = pathname === '/';
  const [showIntro, setShowIntro] = useState(isHome);
  const [leaving, setLeaving] = useState(false);

  // Opening split-shutter cinema entrance controller (homepage initial mount)
  useEffect(() => {
    if (!showIntro) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced || pathname !== '/') {
      document.body.classList.remove('cinema-preloading');
      setShowIntro(false);
      return;
    }

    document.body.classList.add('cinema-preloading');

    const curtain = document.getElementById('cinema-preloader');
    const bar = curtain?.querySelector<HTMLElement>('.cinema-pre-bar');
    const meta = curtain?.querySelector<HTMLElement>('.cinema-pre-meta');
    const timecode = curtain?.querySelector<HTMLElement>('.cinema-pre-timecode');

    const start = performance.now();
    const duration = 1280;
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

      setLeaving(true);
      document.body.classList.remove('cinema-preloading');

      removeTimer = setTimeout(() => {
        setShowIntro(false);
      }, 1050);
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
        doneTimer = setTimeout(dismiss, 160);
      }
    };

    rafId = requestAnimationFrame(step);
    const failsafe = setTimeout(dismiss, 2400);

    return () => {
      cancelAnimationFrame(rafId);
      clearTimeout(failsafe);
      if (doneTimer) clearTimeout(doneTimer);
      if (removeTimer) clearTimeout(removeTimer);
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('cinema-preloading');
    };
  }, [showIntro, pathname]);

  // Persistent 60 FPS motion engine (WebGL atmosphere, cursor lens, 3D card springs, magnetics, scroll progress)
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
      mouseX: (window.innerWidth || 1200) * 0.5,
      mouseY: (window.innerHeight || 800) * 0.4,
      normMouseX: 0.5,
      normMouseY: 0.4,
      trail1X: 0.5,
      trail1Y: 0.4,
      trail2X: 0.5,
      trail2Y: 0.4,
      velX: 0,
      velY: 0,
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

    // --- Dual-Theme WebGL Cinema Atmosphere Canvas ---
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
      }) ||
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);

    const resizeCanvas = () => {
      if (!gl) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.0) * 0.6;
      const w = Math.max(320, Math.floor(state.viewW * scale));
      const h = Math.max(200, Math.floor(state.viewH * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
        gl.viewport(0, 0, w, h);
      }
    };

    if (gl) {
      const vertSrc = `
        attribute vec2 aPos;
        varying vec2 vUv;
        void main() {
          vUv = aPos * 0.5 + 0.5;
          gl_Position = vec4(aPos, 0.0, 1.0);
        }
      `;
      const fragSrc = `
        precision mediump float;
        varying vec2 vUv;
        uniform vec2 uRes;
        uniform float uTime;
        uniform vec2 uMouse;
        uniform vec2 uTrail1;
        uniform vec2 uTrail2;
        uniform float uScroll;
        uniform float uVel;
        uniform float uThemeMix;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }
        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash(i);
          float b = hash(i + vec2(1.0, 0.0));
          float c = hash(i + vec2(0.0, 1.0));
          float d = hash(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = rot * p * 1.95 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }
        void main() {
          vec2 uv = vUv;
          float aspect = uRes.x / max(uRes.y, 1.0);
          vec2 p = (uv - 0.5) * vec2(aspect, 1.0);
          float t = uTime * 0.085;
          vec2 q = vec2(
            fbm(p * 1.35 + vec2(t, uScroll * 0.25)),
            fbm(p * 1.35 + vec2(-t * 0.75, 4.3))
          );
          float flow = fbm(p * 1.7 + q * 1.45 + vec2(t * 0.35, -t * 0.25));

          vec2 m0 = (uMouse - 0.5) * vec2(aspect, 1.0);
          vec2 m1 = (uTrail1 - 0.5) * vec2(aspect, 1.0);
          vec2 m2 = (uTrail2 - 0.5) * vec2(aspect, 1.0);
          float d0 = length(p - m0);
          float d1 = length(p - m1);
          float d2 = length(p - m2);
          float glowBoost = 1.0 + clamp(uVel * 2.5, 0.0, 0.85);

          // Dark obsidian cinema studio palette
          vec3 darkCol = mix(vec3(0.025, 0.035, 0.062), vec3(0.055, 0.078, 0.148), smoothstep(0.18, 0.82, flow));
          darkCol += vec3(0.06, 0.42, 0.54) * smoothstep(0.45, 0.92, q.x) * 0.20;
          darkCol += vec3(0.42, 0.11, 0.24) * smoothstep(0.48, 0.95, q.y) * 0.16;
          darkCol += vec3(0.18, 0.14, 0.40) * smoothstep(0.35, 0.85, flow * q.x) * 0.17;
          float anaY = exp(-pow((uv.y - 0.78) * 5.2, 2.0));
          darkCol += vec3(0.07, 0.28, 0.38) * anaY * (0.65 + 0.35 * sin(uv.x * 4.5 + uTime * 0.35)) * 0.18;
          darkCol += vec3(0.08, 0.46, 0.62) * exp(-d0 * d0 * 5.5) * 0.24 * glowBoost;
          darkCol += vec3(0.26, 0.24, 0.65) * exp(-d1 * d1 * 4.2) * 0.14;
          darkCol += vec3(0.55, 0.16, 0.32) * exp(-d2 * d2 * 3.4) * 0.10;
          float vig = smoothstep(1.38, 0.25, length(p * vec2(0.82, 1.0)));
          darkCol *= mix(0.62, 1.0, vig);

          // Light studio alabaster palette
          vec3 lightCol = mix(vec3(0.955, 0.965, 0.982), vec3(0.915, 0.94, 0.985), smoothstep(0.2, 0.85, flow));
          lightCol = mix(lightCol, vec3(0.85, 0.93, 0.99), smoothstep(0.52, 0.95, q.x) * 0.35);
          lightCol = mix(lightCol, vec3(0.98, 0.90, 0.94), smoothstep(0.54, 0.96, q.y) * 0.28);
          lightCol = mix(lightCol, vec3(0.82, 0.92, 1.0), exp(-d0 * d0 * 5.5) * 0.22);

          vec3 col = mix(darkCol, lightCol, uThemeMix);
          float grain = (hash(uv * uRes + fract(uTime * 17.0)) - 0.5) * mix(0.018, 0.008, uThemeMix);
          col += grain;
          gl_FragColor = vec4(col, 1.0);
        }
      `;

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

      const vs = compile(gl.VERTEX_SHADER, vertSrc);
      const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
      if (vs && fs) {
        const prog = gl.createProgram();
        if (prog) {
          gl.attachShader(prog, vs);
          gl.attachShader(prog, fs);
          gl.linkProgram(prog);
          if (gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            const buf = gl.createBuffer();
            gl.bindBuffer(gl.ARRAY_BUFFER, buf);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
            gl.useProgram(prog);
            const locPos = gl.getAttribLocation(prog, 'aPos');
            gl.enableVertexAttribArray(locPos);
            gl.vertexAttribPointer(locPos, 2, gl.FLOAT, false, 0, 0);

            const uRes = gl.getUniformLocation(prog, 'uRes');
            const uTime = gl.getUniformLocation(prog, 'uTime');
            const uMouse = gl.getUniformLocation(prog, 'uMouse');
            const uTrail1 = gl.getUniformLocation(prog, 'uTrail1');
            const uTrail2 = gl.getUniformLocation(prog, 'uTrail2');
            const uScroll = gl.getUniformLocation(prog, 'uScroll');
            const uVel = gl.getUniformLocation(prog, 'uVel');
            const uThemeMix = gl.getUniformLocation(prog, 'uThemeMix');

            resizeCanvas();
            let elapsed = 0;
            let revealed = false;

            renderWebGL = (dt: number) => {
              if (state.hidden || state.fullscreen || state.videoPlaying) return;
              elapsed += dt;
              const s1 = 1 - Math.exp(-5.5 * dt);
              const s2 = 1 - Math.exp(-2.6 * dt);
              state.trail1X = lerp(state.trail1X, state.normMouseX, s1);
              state.trail1Y = lerp(state.trail1Y, state.normMouseY, s1);
              state.trail2X = lerp(state.trail2X, state.trail1X, s2);
              state.trail2Y = lerp(state.trail2Y, state.trail1Y, s2);
              state.themeMix = lerp(state.themeMix, state.isLight ? 1 : 0, 1 - Math.exp(-6 * dt));

              const speed = Math.hypot(state.velX, state.velY);
              state.velX *= 0.88;
              state.velY *= 0.88;

              gl.uniform2f(uRes, canvas.width, canvas.height);
              gl.uniform1f(uTime, elapsed);
              gl.uniform2f(uMouse, state.normMouseX, 1 - state.normMouseY);
              gl.uniform2f(uTrail1, state.trail1X, 1 - state.trail1Y);
              gl.uniform2f(uTrail2, state.trail2X, 1 - state.trail2Y);
              gl.uniform1f(uScroll, state.maxScroll > 0 ? state.scrollY / state.maxScroll : 0);
              gl.uniform1f(uVel, speed);
              gl.uniform1f(uThemeMix, state.themeMix);
              gl.drawArrays(gl.TRIANGLES, 0, 3);

              if (!revealed) {
                revealed = true;
                canvas.classList.add('is-ready');
                document.documentElement.classList.add('cinema-webgl-ready');
              }
            };
          }
        }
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
      const nx = e.clientX;
      const ny = e.clientY;
      state.velX = (nx - state.mouseX) / Math.max(state.viewW, 1);
      state.velY = (ny - state.mouseY) / Math.max(state.viewH, 1);
      state.mouseX = nx;
      state.mouseY = ny;
      state.normMouseX = clamp(nx / Math.max(state.viewW, 1), 0, 1);
      state.normMouseY = clamp(ny / Math.max(state.viewH, 1), 0, 1);

      if (!isFinePointer) return;
      if (!state.pointerMoved) {
        state.pointerMoved = true;
        ringX = nx;
        ringY = ny;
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
      targetScale = isCard ? 1.46 : isInteractive ? 1.3 : 1;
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

    // --- 2nd-Order Spring 3D Cards + Specular Spotlight + Stagger Reveal ---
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
                setTimeout(() => el.classList.add('is-settled'), 700);
                revealObserver?.unobserve(el);
              });
            },
            { rootMargin: '0px 0px -20px 0px', threshold: 0.03 }
          )
        : null;

    const bindCard = (card: HTMLElement, idx: number) => {
      if (cardBound.has(card)) return;
      cardBound.add(card);

      card.classList.add('cinema-reveal-card');
      card.style.setProperty('--reveal-delay', `${Math.min((idx % 16) * 28, 360)}ms`);
      if (revealObserver) revealObserver.observe(card);
      else card.classList.add('is-visible', 'is-settled');

      if (!isFinePointer) return;

      const s: CardSpring = {
        el: card,
        rx: 0,
        ry: 0,
        ty: 0,
        sc: 1,
        vrx: 0,
        vry: 0,
        vty: 0,
        vsc: 0,
        trx: 0,
        try: 0,
        tty: 0,
        tsc: 1,
        hovered: false,
      };

      const isExpandedMulti = () =>
        Boolean(card.querySelector('[aria-expanded="true"]'));

      card.addEventListener(
        'pointerenter',
        () => {
          if (isExpandedMulti()) return;
          s.hovered = true;
          s.tty = -4;
          s.tsc = 1.028;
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
            s.trx = s.try = s.tty = 0;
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
          // Gentler tilt on wide horizontal search cards vs vertical poster cards
          const maxTilt = r.width > r.height * 1.1 ? 6.5 : 12.5;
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
          s.trx = s.try = s.tty = 0;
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
        v.addEventListener('playing', () => { state.videoPlaying = true; });
        v.addEventListener('pause', () => { state.videoPlaying = false; });
        v.addEventListener('ended', () => { state.videoPlaying = false; });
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

    const onScroll = () => { state.scrollY = window.scrollY || 0; };
    const onResize = () => {
      updateMetrics();
      resizeCanvas();
    };
    const onVisibility = () => { state.hidden = document.hidden; };
    const onFullscreen = () => { state.fullscreen = Boolean(document.fullscreenElement); };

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

        // 2nd-order damped card springs
        if (activeSprings.size > 0) {
          const sdt = Math.min(dt, 0.032);
          const k = 230;
          const d = 18;
          activeSprings.forEach((s) => {
            if (!s.el.isConnected) {
              activeSprings.delete(s);
              return;
            }
            s.vrx += ((s.trx - s.rx) * k - s.vrx * d) * sdt;
            s.vry += ((s.try - s.ry) * k - s.vry * d) * sdt;
            s.vty += ((s.tty - s.ty) * k - s.vty * d) * sdt;
            s.vsc += ((s.tsc - s.sc) * k - s.vsc * d) * sdt;
            s.rx += s.vrx * sdt;
            s.ry += s.vry * sdt;
            s.ty += s.vty * sdt;
            s.sc += s.vsc * sdt;

            const settled =
              !s.hovered &&
              Math.abs(s.rx) < 0.04 &&
              Math.abs(s.ry) < 0.04 &&
              Math.abs(s.ty) < 0.04 &&
              Math.abs(s.sc - 1) < 0.001 &&
              Math.abs(s.vrx) < 0.05 &&
              Math.abs(s.vry) < 0.05;

            if (settled) {
              s.rx = s.ry = s.ty = s.vrx = s.vry = s.vty = s.vsc = 0;
              s.sc = 1;
              s.el.style.transform = '';
              s.el.classList.remove('is-spring-active');
              activeSprings.delete(s);
            } else {
              s.el.style.transform = `perspective(900px) translate3d(0,${s.ty.toFixed(2)}px,0) rotateX(${s.rx.toFixed(2)}deg) rotateY(${s.ry.toFixed(2)}deg) scale(${s.sc.toFixed(4)})`;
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
      <div className="cinema-shutter cinema-shutter-top" />
      <div className="cinema-shutter cinema-shutter-bottom" />
      <div className="cinema-pre-backdrop" />
      <div className="cinema-pre-flare" />
      <div className="cinema-pre-frame">
        <span className="cinema-corner tl" />
        <span className="cinema-corner tr" />
        <span className="cinema-corner bl" />
        <span className="cinema-corner br" />
        <div className="cinema-pre-hud-top">
          <span className="cinema-rec-dot" />
          <span>REC · 24FPS · 2.39:1</span>
        </div>
        <div className="cinema-pre-hud-bottom">
          <span className="cinema-pre-timecode">00:00:00:00</span>
          <span className="cinema-pre-skip">CLICK OR SPACE TO SKIP</span>
        </div>
      </div>
      <div className="cinema-pre-stage">
        <div className="cinema-aperture-wrap">
          <svg className="cinema-aperture-svg" viewBox="0 0 120 120" fill="none">
            <defs>
              <linearGradient id="cinemaRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#22d3ee" />
                <stop offset="50%" stopColor="#818cf8" />
                <stop offset="100%" stopColor="#fb7185" />
              </linearGradient>
            </defs>
            <circle
              className="cinema-ring-outer"
              cx="60"
              cy="60"
              r="52"
              stroke="url(#cinemaRingGrad)"
              strokeWidth="1.4"
              strokeDasharray="327"
              strokeDashoffset="327"
            />
            <circle
              className="cinema-ring-ticks"
              cx="60"
              cy="60"
              r="44"
              stroke="rgba(255,255,255,0.22)"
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
        <div className="cinema-pre-eyebrow">PRIVATE CINEMA ARCHIVE</div>
        <div className="cinema-pre-wordmark">
          {'NOLENTV'.split('').map((ch, idx) => (
            <span key={idx} style={{ '--ci': idx } as CSSProperties}>
              {ch}
            </span>
          ))}
        </div>
        <div className="cinema-pre-tagline">自由观影 · 畅享精彩</div>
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
