'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildProjectorModel } from './build-models';
import { createDiscCaseTexture } from './textures';

/**
 * /watch 真实 Three.js 3D 放映机插盒装片动效层（约 1.55s，播放前运行）：
 * 1. APPROACH (0.00 - 0.35s)：携带对应影片真实封面的 3D 碟片盒飞至发光进片槽前对齐；
 * 2. INSERT   (0.35 - 0.95s)：沿槽口直线滑入锁定，指示灯切换、双 35mm 铝制卷盘高速旋转；
 * 3. IGNITE   (0.95 - 1.55s)：放映灯与体积丁达尔光束骤亮，镜头推向物镜后淡出并彻底释放 GPU！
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
  const [phaseLabel, setPhaseLabel] = useState('ALIGNING 35MM CARTRIDGE');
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
    renderer.toneMappingExposure = 1.25;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070c);

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(height, 1), 0.1, 25);
    camera.position.set(0.35, 1.38, 2.75);
    camera.lookAt(0.0, 0.72, 0.1);

    scene.add(new THREE.AmbientLight(0x28354d, 1.1));
    const key = new THREE.SpotLight(0xffe7c2, 34, 12, Math.PI / 3, 0.55, 1.2);
    key.position.set(1.2, 3.2, 3.0);
    scene.add(key);
    const rim = new THREE.PointLight(0x22d3ee, 10, 6);
    rim.position.set(1.4, 1.0, 0.8);
    scene.add(rim);

    const projector = buildProjectorModel();
    projector.cartridgeGroup.visible = true;
    projector.cartridgeGroup.position.set(0.05, 0.42, 1.85);
    projector.cartridgeGroup.rotation.x = 0.28;
    scene.add(projector.group);

    // 将真实影片封面渲染到即将插入的 3D 碟片盒表面
    const { texture: cartTex, cancel: cancelCartTex } = createDiscCaseTexture({
      id: replayKey,
      title,
      cover,
      code: episodeLabel,
    });
    projector.cartridgeFaceMat.map = cartTex;
    projector.cartridgeFaceMat.needsUpdate = true;

    let done = false;
    let rafId = 0;
    let fadeTriggered = false;
    let lastLabel = 'ALIGNING 35MM CARTRIDGE';
    const start = performance.now();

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

    const tick = (now: number) => {
      if (done) return;
      const t = (now - start) / 1000;
      const dt = 0.016;

      projector.beamMat.uniforms.uTime.value = t;

      let reelSpeed = 1.6;

      if (t < 0.38) {
        // APPROACH: 碟片盒平稳抬起并对齐发光槽口
        const p = t / 0.38;
        const e = 1 - Math.pow(1 - p, 3);
        projector.cartridgeGroup.position.set(0.05, 0.42 + e * 0.1, 1.85 - e * 0.8);
        projector.cartridgeGroup.rotation.x = 0.28 * (1 - e);
        projector.slotGlowMat.color.setHex(0x22d3ee);
        projector.slotGlowMat.opacity = 0.55 + e * 0.35;
        projector.beamMat.uniforms.uIntensity.value = 0.25;
        projector.ledAmberMat.color.setHex(0xfbbf24);
        projector.ledCyanMat.color.setHex(0x164e63);
        camera.position.set(0.35 - e * 0.12, 1.38 - e * 0.08, 2.75 - e * 0.22);
        camera.lookAt(0.02, 0.72, 0.15);
      } else if (t < 0.98) {
        // INSERT & LOCK: 物理推进槽口并触发卡扣震动 + 卷盘加速
        const p = (t - 0.38) / 0.6;
        const e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        projector.cartridgeGroup.position.set(0.05, 0.52, 1.05 - e * 0.94);
        projector.cartridgeGroup.rotation.x = 0;
        const clickBump = p > 0.88 ? Math.sin((p - 0.88) * 26) * 0.012 : 0;
        projector.group.position.z = -clickBump;

        reelSpeed = 1.6 + e * 7.8;
        projector.slotGlowMat.color.setHex(p > 0.75 ? 0xfbbf24 : 0x22d3ee);
        projector.slotGlowMat.opacity = 1;
        projector.beamMat.uniforms.uIntensity.value = 0.32 + e * 0.38;
        projector.ledCyanMat.color.setHex(p > 0.75 ? 0x22d3ee : 0x164e63);

        if (lastLabel !== 'CARTRIDGE LOCKED · SPINNING UP') {
          lastLabel = 'CARTRIDGE LOCKED · SPINNING UP';
          setPhaseLabel(lastLabel);
        }
        camera.position.set(0.23, 1.3, 2.53 - e * 0.25);
        camera.lookAt(0.06, 0.74, 0.05);
      } else if (t < 1.56) {
        // IGNITE: 光源爆燃、镜头推向发光物镜并淡出揭幕正片
        const p = (t - 0.98) / 0.58;
        const e = p * p;
        projector.cartridgeGroup.visible = false;
        reelSpeed = 9.4;
        projector.beamMat.uniforms.uIntensity.value = 0.7 + e * 0.95;
        projector.lensGlowMat.opacity = 1;
        camera.position.set(0.23 + e * 0.62, 1.3 - e * 0.42, 2.28 - e * 0.95);
        camera.lookAt(0.75, 0.68, 0.0);

        if (lastLabel !== 'LAMP IGNITED · 24FPS') {
          lastLabel = 'LAMP IGNITED · 24FPS';
          setPhaseLabel(lastLabel);
        }
        if (p > 0.28 && !fadeTriggered) {
          fadeTriggered = true;
          setFading(true);
        }
      } else {
        finish();
        return;
      }

      projector.leftReel.rotation.z -= reelSpeed * dt;
      projector.rightReel.rotation.z -= reelSpeed * 0.92 * dt;

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);

    const onResize = () => {
      const w = container.clientWidth || 960;
      const h = container.clientHeight || 540;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      done = true;
      cancelAnimationFrame(rafId);
      cancelCartTex();
      cartTex.dispose();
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
      className={`absolute inset-0 z-30 bg-[#05070c] cursor-pointer transition-opacity duration-500 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
      onClick={onComplete}
      role="status"
      aria-label={`正在将 ${title} 装入 3D 放映机`}
    >
      <div ref={containerRef} className="w-full h-full" />
      <div className="pointer-events-none absolute inset-x-0 bottom-4 px-5 flex items-center justify-between font-mono text-[10px] tracking-[0.22em] text-amber-200/80">
        <span className="inline-flex items-center gap-2">
          <span className="cinema-screen-dot" />
          <span>{phaseLabel}</span>
        </span>
        <span className="text-zinc-400">点击跳过</span>
      </div>
    </div>
  );
}
