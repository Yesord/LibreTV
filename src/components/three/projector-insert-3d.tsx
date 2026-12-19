'use client';

import * as THREE from 'three';
import { useEffect, useRef, useState } from 'react';
import { applyStudioEnvironment, loadRetroTvModel } from './build-models';
import { createDiscCaseTexture } from './textures';

/**
 * /watch 真实 CC0 Poly Haven 复古 3D CRT 电视装片与入画动效（约 1.65s）：
 * 1. APPROACH (0.00 - 0.45s)：携带对应影片真实封面的 3D 透明碟片盒滑至电视机前；
 * 2. LOAD & TUNE (0.45 - 1.00s)：碟片平稳推入机底，弧面 CRT 玻璃荧光屏点亮并加载对应海报扫描线画面；
 * 3. ZOOM INTO CRT (1.00 - 1.65s)：镜头直接推进 glowing CRT 屏幕中心并平滑淡出揭幕 ArtPlayer 正片，随即彻底释放 GPU！
 */
export function ProjectorInsert3D({
  title,
  cover,
  episodeLabel = '35MM',
  replayKey,
  onComplete,
}: {
  title: string;
  cover?: string;
  episodeLabel?: string;
  replayKey: string;
  onComplete: () => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [phaseLabel, setPhaseLabel] = useState('LOADING FILM CARTRIDGE');
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      onComplete();
      return;
    }

    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      onComplete();
      return;
    }

    const width = container.clientWidth || 960;
    const height = container.clientHeight || 540;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0908);

    const camera = new THREE.PerspectiveCamera(38, width / Math.max(height, 1), 0.05, 20);
    camera.position.set(0.18, 0.34, 1.42);
    camera.lookAt(-0.04, 0.24, 0.0);

    const { envRT, pmrem } = applyStudioEnvironment(renderer, scene);

    const key = new THREE.SpotLight(0xffe7c4, 14, 10, Math.PI / 3, 0.6, 1.2);
    key.position.set(0.9, 1.8, 1.8);
    scene.add(key);
    const rim = new THREE.PointLight(0xfbbf24, 4, 5);
    rim.position.set(-1.1, 0.9, -0.8);
    scene.add(rim);

    // 电视底部的温润胡桃木桌面
    const topDesk = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 0.08, 1.6),
      new THREE.MeshStandardMaterial({ color: 0x3a2518, roughness: 0.62, metalness: 0.08 })
    );
    topDesk.position.set(0, -0.04, 0.15);
    scene.add(topDesk);

    const { texture: cartTex, cancel: cancelCartTex } = createDiscCaseTexture({
      id: replayKey,
      title,
      cover,
      code: episodeLabel,
    });

    let done = false;
    let rafId = 0;
    let disposed = false;
    let crtDispose: (() => void) | null = null;

    const finish = () => {
      if (done) return;
      done = true;
      cancelAnimationFrame(rafId);
      onComplete();
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Escape') finish();
    };
    window.addEventListener('keydown', onKey);

    loadRetroTvModel()
      .then((tv) => {
        if (disposed || done) {
          tv.crt.dispose();
          return;
        }
        crtDispose = tv.crt.dispose;
        tv.cartridgeGroup.visible = true;
        tv.cartridgeGroup.position.set(-0.04, 0.04, 0.72);
        tv.cartridgeGroup.rotation.x = 0.25;
        tv.cartridgeFaceMat.map = cartTex;
        tv.cartridgeFaceMat.needsUpdate = true;
        scene.add(tv.group);

        let tuned = false;
        let fadeStarted = false;
        let lastLabel = 'LOADING FILM CARTRIDGE';
        const start = performance.now();

        const tick = (now: number) => {
          if (done || disposed) return;
          const t = (now - start) / 1000;

          if (t < 0.45) {
            const p = t / 0.45;
            const e = 1 - Math.pow(1 - p, 3);
            tv.cartridgeGroup.position.set(-0.04, 0.02 + e * 0.015, 0.72 - e * 0.28);
            tv.cartridgeGroup.rotation.x = 0.25 * (1 - e);
            tv.crt.renderIdle(t);
            camera.position.set(0.18 - e * 0.06, 0.34 - e * 0.04, 1.42 - e * 0.14);
            camera.lookAt(-0.05, 0.23, 0.04);
          } else if (t < 1.0) {
            const p = (t - 0.45) / 0.55;
            const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
            tv.cartridgeGroup.position.set(-0.04, 0.02, 0.44 - e * 0.42);
            tv.cartridgeGroup.rotation.x = 0;

            if (!tuned && p > 0.25) {
              tuned = true;
              tv.crt.renderPreview(title, episodeLabel, cover);
            }
            tv.screenLight.intensity = 1.4 + e * 2.2;
            if (lastLabel !== 'TUNING CRT CHANNEL') {
              lastLabel = 'TUNING CRT CHANNEL';
              setPhaseLabel(lastLabel);
            }
            camera.position.set(0.12 - e * 0.12, 0.3 - e * 0.05, 1.28 - e * 0.3);
            camera.lookAt(-0.07, 0.24, 0.12);
          } else if (t < 1.65) {
            const p = (t - 1.0) / 0.65;
            const e = p * p;
            tv.cartridgeGroup.visible = false;
            tv.screenLight.intensity = 3.6 + e * 2.4;
            if (lastLabel !== 'SIGNAL LOCKED · ENTERING') {
              lastLabel = 'SIGNAL LOCKED · ENTERING';
              setPhaseLabel(lastLabel);
            }
            camera.position.set(-0.072 * e, 0.25 - e * 0.01, 0.98 - e * 0.58);
            camera.lookAt(-0.072, 0.242, 0.16);
            if (p > 0.28 && !fadeStarted) {
              fadeStarted = true;
              setFading(true);
            }
          } else {
            finish();
            return;
          }

          renderer.render(scene, camera);
          rafId = requestAnimationFrame(tick);
        };

        rafId = requestAnimationFrame(tick);
      })
      .catch(() => {
        finish();
      });

    const onResize = () => {
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 540;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      disposed = true;
      done = true;
      cancelAnimationFrame(rafId);
      cancelCartTex();
      cartTex.dispose();
      crtDispose?.();
      envRT.dispose();
      pmrem.dispose();
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onResize);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey]);

  return (
    <div
      className={`absolute inset-0 z-30 bg-[#0c0908] cursor-pointer transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      onClick={onComplete}
      role="status"
      aria-label={`正在将 ${title} 装入复古 3D 电视`}
    >
      <div ref={containerRef} className="w-full h-full" />
      <div className="pointer-events-none absolute inset-x-0 bottom-4 px-5 flex items-center justify-between font-mono text-[10px] tracking-[0.22em] text-amber-200/85">
        <span className="inline-flex items-center gap-2">
          <span className="cinema-screen-dot" />
          <span>{phaseLabel}</span>
        </span>
        <span className="text-zinc-400">点击跳过</span>
      </div>
    </div>
  );
}
