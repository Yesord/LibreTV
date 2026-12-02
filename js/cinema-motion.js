/*!
 * NolenTV — Obsidian Cinema Atelier Motion Engine
 * Locked 60 FPS for Safari & Chrome:
 *  - Lightweight WebGL Anamorphic Cinema Atmosphere Shader (pauses during video playback/fullscreen)
 *  - Minimal Editorial Opening Curtain (Aperture Wipe on index page)
 *  - Razor-Thin Luminous Scroll Progress Filament
 *  - Custom Cinema Aperture Cursor Lens & Click Halo (yields cleanly to inputs & DPlayer)
 *  - 2nd-Order Damped Spring 3D Poster & Search Cards + Specular Rim Spotlight
 *  - MutationObserver Stagger Choreography for Douban, Search, Episodes, History & Chips
 *  - Sliding Segmented Pill Indicator for Movie/TV Switch
 *  - Magnetic Micro-Interactions, Frosted Drawer Scrim, ESC Close & Password Error Shake
 */
(function () {
    'use strict';

    const prefersReduced =
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isFinePointer =
        window.matchMedia &&
        window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    if (prefersReduced) {
        document.addEventListener('DOMContentLoaded', function () {
            const pre = document.getElementById('cinema-preloader');
            if (pre && pre.parentNode) pre.parentNode.removeChild(pre);
            document.body.classList.remove('cinema-preloading');
            document.body.classList.add('cinema-entered');
        });
        return;
    }

    const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
    const lerp = (a, b, t) => a + (b - a) * t;
    const isPlayerPage =
        Boolean(document.getElementById('playerContainer')) ||
        /player\.html/i.test(window.location.pathname);
    const isHomePage = Boolean(document.getElementById('searchArea'));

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
        videoPlaying: false,
        fullscreen: Boolean(document.fullscreenElement)
    };

    function updateViewportMetrics() {
        state.viewW = window.innerWidth || 1;
        state.viewH = window.innerHeight || 1;
        state.maxScroll = Math.max(
            0,
            document.documentElement.scrollHeight - state.viewH
        );
    }

    /* ========================================================================
       MODULE 1: Signature Cinema Aperture & Split-Shutter Entrance Animation
       ======================================================================== */
    function initPreloader() {
        const existingCurtain = document.getElementById('cinema-preloader');
        if (!isHomePage || !existingCurtain) {
            if (existingCurtain && existingCurtain.parentNode) {
                existingCurtain.parentNode.removeChild(existingCurtain);
            }
            document.body.classList.remove('cinema-preloading');
            requestAnimationFrame(() => {
                document.body.classList.add('cinema-entered');
            });
            return;
        }

        const curtain = existingCurtain;
        const bar = curtain.querySelector('.cinema-pre-bar');
        const meta = curtain.querySelector('.cinema-pre-meta');
        const timecode = curtain.querySelector('.cinema-pre-timecode');
        const start = performance.now();
        const duration = 1280;
        let dismissed = false;

        function onSkipKey(e) {
            if (e.code === 'Space' || e.key === 'Escape' || e.key === 'Enter') {
                dismiss();
            }
        }

        function dismiss() {
            if (dismissed) return;
            dismissed = true;
            document.removeEventListener('keydown', onSkipKey);
            if (bar) bar.style.transform = 'scaleX(1)';
            if (meta) meta.textContent = '100%';
            if (timecode) timecode.textContent = '00:00:01:24';

            curtain.classList.add('is-leaving');
            document.body.classList.remove('cinema-preloading');

            // Trigger synchronized camera pull-back & hero choreography right as shutters part
            setTimeout(() => {
                document.body.classList.add('cinema-entered');
            }, 190);

            setTimeout(() => {
                if (curtain.parentNode) curtain.parentNode.removeChild(curtain);
                updateViewportMetrics();
            }, 1050);
        }

        curtain.addEventListener('pointerdown', dismiss, { once: true });
        document.addEventListener('keydown', onSkipKey);

        function step(now) {
            if (dismissed) return;
            const t = clamp((now - start) / duration, 0, 1);
            // Smooth cinema acceleration + gentle settle at end
            const eased = t < 0.5
                ? 4 * t * t * t
                : 1 - Math.pow(-2 * t + 2, 3) / 2;

            if (bar) bar.style.transform = 'scaleX(' + eased.toFixed(4) + ')';
            if (meta) {
                const pct = Math.round(eased * 100);
                meta.textContent = (pct < 10 ? '0' + pct : String(pct)) + '%';
            }
            if (timecode) {
                const totalFrames = Math.round(eased * 48); // 2 seconds at 24fps
                const sec = Math.floor(totalFrames / 24);
                const frm = totalFrames % 24;
                timecode.textContent =
                    '00:00:0' + sec + ':' + (frm < 10 ? '0' + frm : String(frm));
            }

            if (t < 1) {
                requestAnimationFrame(step);
            } else {
                setTimeout(dismiss, 160);
            }
        }

        requestAnimationFrame(step);
        // Hard failsafe so preloader can never block the page
        setTimeout(dismiss, 2400);
    }

    /* ========================================================================
       MODULE 2: Ultra-Lightweight WebGL Anamorphic Cinema Atmosphere Shader
       - Zero float-FBO dependency (works universally on Safari/Chrome/Mobile)
       - Capped resolution for < 0.25ms/frame GPU budget
       - Auto-pauses when tab is hidden, fullscreen, or video is playing
       ======================================================================== */
    function initCinemaWebGL() {
        const canvas = document.createElement('canvas');
        canvas.id = 'cinema-webgl-canvas';
        canvas.setAttribute('aria-hidden', 'true');
        document.body.insertBefore(canvas, document.body.firstChild);

        const gl =
            canvas.getContext('webgl', {
                alpha: false,
                antialias: false,
                depth: false,
                stencil: false,
                powerPreference: 'default',
                preserveDrawingBuffer: false
            }) || canvas.getContext('experimental-webgl');

        if (!gl) {
            canvas.remove();
            return null;
        }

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

                // Obsidian cinema studio palette
                vec3 baseVoid = vec3(0.025, 0.035, 0.062);
                vec3 deepIndigo = vec3(0.055, 0.075, 0.145);
                vec3 cinemaCyan = vec3(0.06, 0.42, 0.54);
                vec3 cinemaRose = vec3(0.42, 0.11, 0.24);
                vec3 cinemaViolet = vec3(0.18, 0.14, 0.40);

                vec3 col = mix(baseVoid, deepIndigo, smoothstep(0.18, 0.82, flow));
                col += cinemaCyan * smoothstep(0.45, 0.92, q.x) * 0.20;
                col += cinemaRose * smoothstep(0.48, 0.95, q.y) * 0.17;
                col += cinemaViolet * smoothstep(0.35, 0.85, flow * q.x) * 0.18;

                // Soft anamorphic horizontal lens shimmer near top third
                float anamorphicY = exp(-pow((uv.y - 0.78) * 5.2, 2.0));
                float anamorphicWave = 0.65 + 0.35 * sin(uv.x * 4.5 + uTime * 0.35);
                col += vec3(0.07, 0.28, 0.38) * anamorphicY * anamorphicWave * 0.18;

                // Interactive cursor velvet light bloom + silky wake trail
                vec2 m0 = (uMouse - 0.5) * vec2(aspect, 1.0);
                vec2 m1 = (uTrail1 - 0.5) * vec2(aspect, 1.0);
                vec2 m2 = (uTrail2 - 0.5) * vec2(aspect, 1.0);

                float d0 = length(p - m0);
                float d1 = length(p - m1);
                float d2 = length(p - m2);

                float glowBoost = 1.0 + clamp(uVel * 2.5, 0.0, 0.85);
                col += vec3(0.08, 0.46, 0.62) * exp(-d0 * d0 * 5.5) * 0.24 * glowBoost;
                col += vec3(0.26, 0.24, 0.65) * exp(-d1 * d1 * 4.2) * 0.14;
                col += vec3(0.55, 0.16, 0.32) * exp(-d2 * d2 * 3.4) * 0.10;

                // Subtle fine cinema grain
                float grain = (hash(uv * uRes + fract(uTime * 17.0)) - 0.5) * 0.018;
                col += grain;

                // Edge theater vignette
                float vig = smoothstep(1.38, 0.25, length(p * vec2(0.82, 1.0)));
                col *= mix(0.62, 1.0, vig);

                gl_FragColor = vec4(col, 1.0);
            }
        `;

        function compile(type, source) {
            const sh = gl.createShader(type);
            gl.shaderSource(sh, source);
            gl.compileShader(sh);
            if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                gl.deleteShader(sh);
                return null;
            }
            return sh;
        }

        const vs = compile(gl.VERTEX_SHADER, vertSrc);
        const fs = compile(gl.FRAGMENT_SHADER, fragSrc);
        if (!vs || !fs) {
            canvas.remove();
            return null;
        }

        const prog = gl.createProgram();
        gl.attachShader(prog, vs);
        gl.attachShader(prog, fs);
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
            canvas.remove();
            return null;
        }

        const buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.bufferData(
            gl.ARRAY_BUFFER,
            new Float32Array([-1, -1, 3, -1, -1, 3]),
            gl.STATIC_DRAW
        );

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

        function resizeCanvas() {
            const scale = Math.min(window.devicePixelRatio || 1, 1.0) * 0.62;
            const w = Math.max(320, Math.floor(state.viewW * scale));
            const h = Math.max(200, Math.floor(state.viewH * scale));
            if (canvas.width !== w || canvas.height !== h) {
                canvas.width = w;
                canvas.height = h;
                gl.viewport(0, 0, w, h);
            }
        }

        resizeCanvas();
        window.addEventListener('resize', resizeCanvas, { passive: true });

        let elapsed = 0;
        let revealed = false;

        return function render(dt) {
            if (state.hidden || state.fullscreen || state.videoPlaying) return;

            elapsed += dt;
            const smooth1 = 1 - Math.exp(-5.5 * dt);
            const smooth2 = 1 - Math.exp(-2.6 * dt);
            state.trail1X = lerp(state.trail1X, state.normMouseX, smooth1);
            state.trail1Y = lerp(state.trail1Y, state.normMouseY, smooth1);
            state.trail2X = lerp(state.trail2X, state.trail1X, smooth2);
            state.trail2Y = lerp(state.trail2Y, state.trail1Y, smooth2);

            const speed = Math.hypot(state.velX, state.velY);
            state.velX *= 0.88;
            state.velY *= 0.88;

            gl.uniform2f(uRes, canvas.width, canvas.height);
            gl.uniform1f(uTime, elapsed);
            gl.uniform2f(uMouse, state.normMouseX, 1.0 - state.normMouseY);
            gl.uniform2f(uTrail1, state.trail1X, 1.0 - state.trail1Y);
            gl.uniform2f(uTrail2, state.trail2X, 1.0 - state.trail2Y);
            gl.uniform1f(
                uScroll,
                state.maxScroll > 0 ? state.scrollY / state.maxScroll : 0
            );
            gl.uniform1f(uVel, speed);

            gl.drawArrays(gl.TRIANGLES, 0, 3);

            if (!revealed) {
                revealed = true;
                canvas.classList.add('is-ready');
            }
        };
    }

    /* ========================================================================
       MODULE 3: Scroll Progress Filament
       ======================================================================== */
    function initScrollProgress() {
        const bar = document.createElement('div');
        bar.id = 'cinema-scroll-progress';
        bar.setAttribute('aria-hidden', 'true');
        document.body.appendChild(bar);

        let current = 0;
        return function update(dt) {
            const target =
                state.maxScroll > 10
                    ? clamp(state.scrollY / state.maxScroll, 0, 1)
                    : 0;
            current = lerp(current, target, 1 - Math.exp(-14 * dt));
            if (Math.abs(current - target) < 0.0005) current = target;
            bar.style.transform = 'scaleX(' + current.toFixed(4) + ')';
        };
    }

    /* ========================================================================
       MODULE 4: Cinema Aperture Cursor Lens & Click Ripple Halo
       ======================================================================== */
    function initCinemaCursor() {
        if (!isFinePointer) return null;

        const dot = document.createElement('div');
        dot.className = 'cinema-cursor-dot';
        dot.setAttribute('aria-hidden', 'true');

        const ring = document.createElement('div');
        ring.className = 'cinema-cursor-ring';
        ring.setAttribute('aria-hidden', 'true');

        document.body.appendChild(dot);
        document.body.appendChild(ring);
        document.documentElement.classList.add('cinema-cursor-ready');

        let ringX = state.mouseX;
        let ringY = state.mouseY;
        let ringScale = 1;
        let targetScale = 1;

        function setCursorClass(cls, active) {
            document.documentElement.classList.toggle(cls, active);
        }

        document.addEventListener(
            'pointermove',
            function (e) {
                if (e.pointerType && e.pointerType !== 'mouse') return;
                const nx = e.clientX;
                const ny = e.clientY;
                state.velX = (nx - state.mouseX) / Math.max(state.viewW, 1);
                state.velY = (ny - state.mouseY) / Math.max(state.viewH, 1);
                state.mouseX = nx;
                state.mouseY = ny;
                state.normMouseX = clamp(nx / Math.max(state.viewW, 1), 0, 1);
                state.normMouseY = clamp(ny / Math.max(state.viewH, 1), 0, 1);

                if (!state.pointerMoved) {
                    state.pointerMoved = true;
                    ringX = nx;
                    ringY = ny;
                    setCursorClass('cinema-cursor-visible', true);
                }

                const el = e.target;
                const isNative = Boolean(
                    el && el.closest && el.closest('#player, .dplayer, video, iframe')
                );
                const isText = Boolean(
                    el &&
                        el.closest &&
                        el.closest('input, textarea, select, [contenteditable="true"]')
                );
                const isCard = Boolean(
                    el &&
                        el.closest &&
                        el.closest('.cinema-poster-card, #results > .card-hover')
                );
                const isInteractive = Boolean(
                    el &&
                        el.closest &&
                        el.closest('a, button, label, .history-item, .search-tag')
                );

                setCursorClass('cinema-cursor-native', isNative);
                setCursorClass('cinema-cursor-text', isText);
                setCursorClass('cinema-cursor-card', !isNative && !isText && isCard);
                setCursorClass(
                    'cinema-cursor-hover',
                    !isNative && !isText && !isCard && isInteractive
                );

                if (isCard) {
                    targetScale = 1.48;
                } else if (isInteractive) {
                    targetScale = 1.32;
                } else {
                    targetScale = 1.0;
                }
            },
            { passive: true }
        );

        document.addEventListener(
            'pointerdown',
            function (e) {
                if (e.pointerType && e.pointerType !== 'mouse') return;
                state.pointerDown = true;
                setCursorClass('cinema-cursor-down', true);

                // Skip halo inside DPlayer or inputs
                if (
                    e.target &&
                    e.target.closest &&
                    e.target.closest('#player, .dplayer, input, textarea')
                ) {
                    return;
                }
                const halo = document.createElement('div');
                halo.className = 'cinema-click-halo';
                halo.style.setProperty('--hx', e.clientX + 'px');
                halo.style.setProperty('--hy', e.clientY + 'px');
                document.body.appendChild(halo);
                setTimeout(() => {
                    if (halo.parentNode) halo.parentNode.removeChild(halo);
                }, 540);
            },
            { passive: true }
        );

        document.addEventListener(
            'pointerup',
            function () {
                state.pointerDown = false;
                setCursorClass('cinema-cursor-down', false);
            },
            { passive: true }
        );

        document.addEventListener('mouseleave', function () {
            setCursorClass('cinema-cursor-visible', false);
        });

        document.addEventListener('mouseenter', function () {
            if (state.pointerMoved) {
                setCursorClass('cinema-cursor-visible', true);
            }
        });

        return function update(dt) {
            if (!state.pointerMoved) return;
            const follow = 1 - Math.exp(-15 * dt);
            ringX = lerp(ringX, state.mouseX, follow);
            ringY = lerp(ringY, state.mouseY, follow);

            const wantedScale = state.pointerDown ? targetScale * 0.8 : targetScale;
            ringScale = lerp(ringScale, wantedScale, 1 - Math.exp(-16 * dt));

            dot.style.transform =
                'translate3d(' +
                state.mouseX.toFixed(1) +
                'px,' +
                state.mouseY.toFixed(1) +
                'px,0)';
            ring.style.transform =
                'translate3d(' +
                ringX.toFixed(1) +
                'px,' +
                ringY.toFixed(1) +
                'px,0) scale(' +
                ringScale.toFixed(3) +
                ')';
        };
    }

    /* ========================================================================
       MODULE 5: 2nd-Order Elastic Spring 3D Cards + Specular Rim Spotlight
       ======================================================================== */
    const activeCardSprings = new Set();
    const cardStateMap = new WeakMap();

    function bindCardSpring(card) {
        if (!isFinePointer || cardStateMap.has(card)) return;

        const spring = {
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
            hovered: false
        };
        cardStateMap.set(card, spring);

        card.addEventListener(
            'pointerenter',
            function () {
                spring.hovered = true;
                spring.tty = -5;
                spring.tsc = 1.032;
                card.classList.add('is-spring-active');
                card.style.setProperty('--spot-o', '1');
                activeCardSprings.add(spring);
            },
            { passive: true }
        );

        card.addEventListener(
            'pointermove',
            function (e) {
                const rect = card.getBoundingClientRect();
                if (rect.width < 10 || rect.height < 10) return;
                const px = clamp((e.clientX - rect.left) / rect.width, 0, 1);
                const py = clamp((e.clientY - rect.top) / rect.height, 0, 1);

                card.style.setProperty('--spot-x', (px * 100).toFixed(1) + '%');
                card.style.setProperty('--spot-y', (py * 100).toFixed(1) + '%');

                // Tactile 3D tilt (max ±7.5deg)
                spring.trx = (0.5 - py) * 14;
                spring.try = (px - 0.5) * 14;
                activeCardSprings.add(spring);
            },
            { passive: true }
        );

        card.addEventListener(
            'pointerleave',
            function () {
                spring.hovered = false;
                spring.trx = 0;
                spring.try = 0;
                spring.tty = 0;
                spring.tsc = 1;
                card.style.setProperty('--spot-o', '0');
                activeCardSprings.add(spring);
            },
            { passive: true }
        );
    }

    function stepCardSprings(dt) {
        if (activeCardSprings.size === 0) return;
        const stepDt = Math.min(dt, 0.032);
        const stiffness = 230;
        const damping = 18;

        activeCardSprings.forEach((s) => {
            if (!s.el.isConnected) {
                activeCardSprings.delete(s);
                return;
            }

            const arx = (s.trx - s.rx) * stiffness - s.vrx * damping;
            const ary = (s.try - s.ry) * stiffness - s.vry * damping;
            const aty = (s.tty - s.ty) * stiffness - s.vty * damping;
            const asc = (s.tsc - s.sc) * stiffness - s.vsc * damping;

            s.vrx += arx * stepDt;
            s.vry += ary * stepDt;
            s.vty += aty * stepDt;
            s.vsc += asc * stepDt;

            s.rx += s.vrx * stepDt;
            s.ry += s.vry * stepDt;
            s.ty += s.vty * stepDt;
            s.sc += s.vsc * stepDt;

            const settled =
                !s.hovered &&
                Math.abs(s.rx) < 0.04 &&
                Math.abs(s.ry) < 0.04 &&
                Math.abs(s.ty) < 0.04 &&
                Math.abs(s.sc - 1) < 0.001 &&
                Math.abs(s.vrx) < 0.05 &&
                Math.abs(s.vry) < 0.05;

            if (settled) {
                s.rx = s.ry = s.ty = 0;
                s.sc = 1;
                s.vrx = s.vry = s.vty = s.vsc = 0;
                s.el.style.transform = '';
                s.el.classList.remove('is-spring-active');
                activeCardSprings.delete(s);
            } else {
                s.el.style.transform =
                    'perspective(900px) translate3d(0,' +
                    s.ty.toFixed(2) +
                    'px,0) rotateX(' +
                    s.rx.toFixed(2) +
                    'deg) rotateY(' +
                    s.ry.toFixed(2) +
                    'deg) scale(' +
                    s.sc.toFixed(4) +
                    ')';
            }
        });
    }

    /* ========================================================================
       MODULE 6: Magnetic Pull Micro-Interactions
       ======================================================================== */
    const activeMagnetics = new Set();
    const magneticBound = new WeakSet();

    function bindMagnetic(el, strength) {
        if (!isFinePointer || !el || magneticBound.has(el)) return;
        magneticBound.add(el);

        const m = {
            el,
            x: 0,
            y: 0,
            tx: 0,
            ty: 0,
            strength: strength || 7,
            active: false
        };

        el.addEventListener(
            'pointerenter',
            function () {
                if (el.disabled) return;
                m.active = true;
                activeMagnetics.add(m);
            },
            { passive: true }
        );

        el.addEventListener(
            'pointermove',
            function (e) {
                if (el.disabled) return;
                const r = el.getBoundingClientRect();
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
            function () {
                m.active = false;
                m.tx = 0;
                m.ty = 0;
                activeMagnetics.add(m);
            },
            { passive: true }
        );
    }

    function stepMagnetics(dt) {
        if (activeMagnetics.size === 0) return;
        const k = 1 - Math.exp(-14 * dt);
        activeMagnetics.forEach((m) => {
            if (!m.el.isConnected) {
                activeMagnetics.delete(m);
                return;
            }
            m.x = lerp(m.x, m.tx, k);
            m.y = lerp(m.y, m.ty, k);
            if (!m.active && Math.abs(m.x) < 0.05 && Math.abs(m.y) < 0.05) {
                m.x = 0;
                m.y = 0;
                m.el.style.transform = '';
                activeMagnetics.delete(m);
            } else {
                m.el.style.transform =
                    'translate3d(' +
                    m.x.toFixed(2) +
                    'px,' +
                    m.y.toFixed(2) +
                    'px,0)';
            }
        });
    }

    function initMagnetics() {
        const selectors = [
            '.cinema-fab-btn',
            '#douban-refresh',
            '.cinema-player-nav-btn',
            '#acceptDisclaimerBtn',
            '#lockToggle'
        ];
        document.querySelectorAll(selectors.join(',')).forEach((el) => {
            bindMagnetic(el, 6.5);
        });

        // Refresh button spring spin feedback
        const refreshBtn = document.getElementById('douban-refresh');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', function () {
                refreshBtn.classList.remove('is-spinning');
                void refreshBtn.offsetWidth;
                refreshBtn.classList.add('is-spinning');
                setTimeout(() => refreshBtn.classList.remove('is-spinning'), 720);
            });
        }
    }

    /* ========================================================================
       MODULE 7: Sliding Segmented Pill Indicator (Movie / TV Switch)
       ======================================================================== */
    function initSegmentedSwitch() {
        const movieBtn = document.getElementById('douban-movie-toggle');
        const tvBtn = document.getElementById('douban-tv-toggle');
        if (!movieBtn || !tvBtn) return;

        const wrapper = movieBtn.parentElement;
        if (!wrapper) return;
        wrapper.classList.add('cinema-segmented-switch');

        let thumb = wrapper.querySelector('.cinema-segmented-thumb');
        if (!thumb) {
            thumb = document.createElement('div');
            thumb.className = 'cinema-segmented-thumb';
            thumb.setAttribute('aria-hidden', 'true');
            wrapper.insertBefore(thumb, wrapper.firstChild);
        }

        function syncThumb() {
            const activeBtn = tvBtn.classList.contains('bg-pink-600')
                ? tvBtn
                : movieBtn;
            const left = activeBtn.offsetLeft - 4;
            const width = activeBtn.offsetWidth;
            if (width > 0) {
                thumb.style.width = width + 'px';
                thumb.style.transform = 'translate3d(' + left + 'px, 0, 0)';
            }
        }

        const mo = new MutationObserver(() => requestAnimationFrame(syncThumb));
        mo.observe(movieBtn, { attributes: true, attributeFilter: ['class'] });
        mo.observe(tvBtn, { attributes: true, attributeFilter: ['class'] });

        const area = document.getElementById('doubanArea');
        if (area) {
            const areaMo = new MutationObserver(() =>
                requestAnimationFrame(syncThumb)
            );
            areaMo.observe(area, { attributes: true, attributeFilter: ['class'] });
        }

        window.addEventListener('resize', syncThumb, { passive: true });
        requestAnimationFrame(syncThumb);
        setTimeout(syncThumb, 120);
    }

    /* ========================================================================
       MODULE 8: Dynamic Content Choreography (Cards, Episodes, History, Tags)
       ======================================================================== */
    let revealObserver = null;

    function getRevealObserver() {
        if (revealObserver) return revealObserver;
        if (!('IntersectionObserver' in window)) return null;

        revealObserver = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (!entry.isIntersecting) return;
                    const el = entry.target;
                    el.classList.add('is-visible');
                    setTimeout(() => el.classList.add('is-settled'), 750);
                    revealObserver.unobserve(el);
                });
            },
            { rootMargin: '0px 0px -24px 0px', threshold: 0.04 }
        );
        return revealObserver;
    }

    function enhanceCardCollection(container, isDouban) {
        if (!container) return;
        const obs = getRevealObserver();
        const children = Array.from(container.children);
        let idx = 0;

        children.forEach((card) => {
            // Skip loading overlays and empty-state notices
            if (
                card.classList.contains('cinema-douban-loader') ||
                card.classList.contains('col-span-full') ||
                card.classList.contains('absolute')
            ) {
                return;
            }
            if (card.dataset.cinemaEnhanced === '1') return;
            card.dataset.cinemaEnhanced = '1';

            if (isDouban) {
                card.classList.add('cinema-poster-card');
            }
            card.classList.add('cinema-reveal-card');
            card.style.setProperty('--reveal-delay', Math.min(idx * 34, 420) + 'ms');
            idx++;

            bindCardSpring(card);

            if (obs) {
                obs.observe(card);
            } else {
                card.classList.add('is-visible', 'is-settled');
            }
        });

        setTimeout(updateViewportMetrics, 150);
    }

    function staggerChildren(container, selector, itemClass, delayVar, stepMs, maxMs) {
        if (!container) return;
        const items = container.querySelectorAll(selector);
        items.forEach((item, i) => {
            if (item.dataset.cinemaStaggered === '1') return;
            item.dataset.cinemaStaggered = '1';
            item.classList.add(itemClass);
            item.style.setProperty(delayVar, Math.min(i * stepMs, maxMs) + 'ms');
        });
    }

    function initDynamicObservers() {
        const doubanResults = document.getElementById('douban-results');
        if (doubanResults) {
            enhanceCardCollection(doubanResults, true);
            new MutationObserver(() => enhanceCardCollection(doubanResults, true)).observe(
                doubanResults,
                { childList: true }
            );
        }

        const searchResults = document.getElementById('results');
        if (searchResults) {
            enhanceCardCollection(searchResults, false);
            new MutationObserver(() => enhanceCardCollection(searchResults, false)).observe(
                searchResults,
                { childList: true }
            );
        }

        const historyList = document.getElementById('historyList');
        if (historyList) {
            new MutationObserver(() => {
                staggerChildren(
                    historyList,
                    '.history-item',
                    'cinema-drawer-item',
                    '--item-delay',
                    35,
                    320
                );
            }).observe(historyList, { childList: true });
        }

        const modalContent = document.getElementById('modalContent');
        if (modalContent) {
            new MutationObserver(() => {
                staggerChildren(
                    modalContent,
                    '.episode-btn',
                    'cinema-episode-stagger',
                    '--ep-delay',
                    18,
                    360
                );
            }).observe(modalContent, { childList: true, subtree: true });
        }

        const episodesList = document.getElementById('episodesList');
        if (episodesList) {
            staggerChildren(
                episodesList,
                '.episode-btn',
                'cinema-episode-stagger',
                '--ep-delay',
                16,
                340
            );
            new MutationObserver(() => {
                staggerChildren(
                    episodesList,
                    '.episode-btn',
                    'cinema-episode-stagger',
                    '--ep-delay',
                    16,
                    340
                );
            }).observe(episodesList, { childList: true });
        }

        const recentSearches = document.getElementById('recentSearches');
        if (recentSearches) {
            staggerChildren(
                recentSearches,
                '.search-tag',
                'cinema-episode-stagger',
                '--ep-delay',
                35,
                220
            );
            new MutationObserver(() => {
                staggerChildren(
                    recentSearches,
                    '.search-tag',
                    'cinema-episode-stagger',
                    '--ep-delay',
                    35,
                    220
                );
            }).observe(recentSearches, { childList: true });
        }
    }

    /* ========================================================================
       MODULE 9: Frosted Drawer Scrim, ESC Handling & Password Error Shake
       ======================================================================== */
    function initDrawersAndModals() {
        const historyPanel = document.getElementById('historyPanel');
        const settingsPanel = document.getElementById('settingsPanel');

        if (historyPanel || settingsPanel) {
            const scrim = document.createElement('div');
            scrim.id = 'cinema-drawer-scrim';
            scrim.setAttribute('aria-hidden', 'true');
            document.body.appendChild(scrim);

            function syncScrim() {
                const open =
                    (historyPanel && historyPanel.classList.contains('show')) ||
                    (settingsPanel && settingsPanel.classList.contains('show'));
                scrim.classList.toggle('is-open', Boolean(open));
            }

            scrim.addEventListener('click', function () {
                if (historyPanel) historyPanel.classList.remove('show');
                if (settingsPanel) settingsPanel.classList.remove('show');
                syncScrim();
            });

            const drawerMo = new MutationObserver(syncScrim);
            if (historyPanel) {
                drawerMo.observe(historyPanel, {
                    attributes: true,
                    attributeFilter: ['class']
                });
            }
            if (settingsPanel) {
                drawerMo.observe(settingsPanel, {
                    attributes: true,
                    attributeFilter: ['class']
                });
            }
        }

        // Escape closes drawers & details modal smoothly
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape') return;
            if (historyPanel && historyPanel.classList.contains('show')) {
                historyPanel.classList.remove('show');
            }
            if (settingsPanel && settingsPanel.classList.contains('show')) {
                settingsPanel.classList.remove('show');
            }
            const modal = document.getElementById('modal');
            if (modal && !modal.classList.contains('hidden')) {
                if (typeof window.closeModal === 'function') {
                    window.closeModal();
                } else {
                    modal.classList.add('hidden');
                }
            }
        });

        // Wrong password spring shake micro-interaction
        const pwdError = document.getElementById('passwordError');
        const pwdCard = document.querySelector('#passwordModal > div');
        if (pwdError && pwdCard) {
            new MutationObserver(() => {
                if (!pwdError.classList.contains('hidden')) {
                    pwdCard.classList.remove('cinema-shake');
                    void pwdCard.offsetWidth;
                    pwdCard.classList.add('cinema-shake');
                }
            }).observe(pwdError, { attributes: true, attributeFilter: ['class'] });
        }
    }

    /* ========================================================================
       MODULE 10: Player Performance Guard (Pause WebGL during active playback)
       ======================================================================== */
    function initPlayerPerformanceGuard() {
        if (!isPlayerPage) return;

        function bindVideo(video) {
            if (!video || video.dataset.cinemaWatched === '1') return;
            video.dataset.cinemaWatched = '1';
            video.addEventListener('playing', () => {
                state.videoPlaying = true;
            });
            video.addEventListener('pause', () => {
                state.videoPlaying = false;
            });
            video.addEventListener('ended', () => {
                state.videoPlaying = false;
            });
        }

        const playerRoot = document.getElementById('player');
        if (playerRoot) {
            const existing = playerRoot.querySelector('video');
            if (existing) bindVideo(existing);

            new MutationObserver(() => {
                const v = playerRoot.querySelector('video');
                if (v) bindVideo(v);
            }).observe(playerRoot, { childList: true, subtree: true });
        }

        document.addEventListener('fullscreenchange', () => {
            state.fullscreen = Boolean(document.fullscreenElement);
        });
    }

    /* ========================================================================
       BOOTSTRAP & UNIFIED 60 FPS TICKER
       ======================================================================== */
    function boot() {
        updateViewportMetrics();

        window.addEventListener(
            'scroll',
            function () {
                state.scrollY = window.scrollY || 0;
            },
            { passive: true }
        );
        window.addEventListener('resize', updateViewportMetrics, { passive: true });
        document.addEventListener('visibilitychange', function () {
            state.hidden = document.hidden;
        });

        initPreloader();
        const renderWebGL = initCinemaWebGL();
        const updateProgress = initScrollProgress();
        const updateCursor = initCinemaCursor();

        initMagnetics();
        initSegmentedSwitch();
        initDynamicObservers();
        initDrawersAndModals();
        initPlayerPerformanceGuard();

        let last = performance.now();
        function tick(now) {
            const dt = clamp((now - last) / 1000, 0.001, 0.05);
            last = now;

            if (!state.hidden) {
                if (renderWebGL) renderWebGL(dt);
                if (updateProgress) updateProgress(dt);
                if (updateCursor) updateCursor(dt);
                stepCardSprings(dt);
                stepMagnetics(dt);
            }

            requestAnimationFrame(tick);
        }

        requestAnimationFrame(tick);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', boot);
    } else {
        boot();
    }
})();
