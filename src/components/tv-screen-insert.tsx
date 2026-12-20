'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from 'react';
import { SmartImage } from '@/components/smart-image';
import { useAppStore } from '@/lib/store';

interface TvScreenInsertProps {
  title: string;
  cover?: string;
  episodeLabel?: string;
  replayKey: string;
  onComplete: () => void;
}

const TOTAL_MS = 1550;

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t: number) => {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
};
const easeInCubic = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * c;
};
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 4);

/**
 * 播放页 /watch 全屏 120fps rAF 贴近电视入屏转场（零模糊、零 WebGL 开销）：
 * 1) 0–440ms：光碟飞入复古胡桃木电视并激亮暖琥珀显像管扫描线；
 * 2) 440–980ms：镜头平滑贴近复古电视机身并点亮影片海报与 OSD；
 * 3) 980–1550ms：镜头顺滑加速直穿入发光 CRT 屏幕，叠化交棒复古电视播放台。
 */
export function TvScreenInsert({
  title,
  cover,
  episodeLabel = '35MM',
  replayKey,
  onComplete,
}: TvScreenInsertProps) {
  const imageProxyMode = useAppStore((s) => s.imageProxyMode);
  const customImageProxy = useAppStore((s) => s.customImageProxy);
  const [imgFailed, setImgFailed] = useState(false);

  const overlayRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<HTMLDivElement>(null);
  const crtRef = useRef<HTMLDivElement>(null);
  const sparkRef = useRef<HTMLDivElement>(null);
  const discRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number | null>(null);
  const completedRef = useRef(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    setImgFailed(false);
  }, [cover, imageProxyMode, customImageProxy]);

  useEffect(() => {
    completedRef.current = false;

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    const startTime = performance.now();
    const tick = (now: number) => {
      const ms = now - startTime;

      const overlay = overlayRef.current;
      const camera = cameraRef.current;
      const crt = crtRef.current;
      const spark = sparkRef.current;
      const disc = discRef.current;

      // 镜头连续推进：1.03 → 1.16（装碟）→ 1.82（贴近机身）→ 3.85（穿入屏幕）
      if (camera) {
        let scale = 1.03;
        if (ms < 440) {
          scale = lerp(1.03, 1.16, easeOutQuart(ms / 440));
        } else if (ms < 980) {
          scale = lerp(1.16, 1.82, easeInOutCubic((ms - 440) / 540));
        } else {
          scale = lerp(1.82, 3.85, easeInCubic((ms - 980) / 570));
        }
        camera.style.transform = `scale(${scale.toFixed(4)})`;
      }

      // 透明 120mm 光碟从右下飞入复古电视
      if (disc) {
        const ud = clamp(ms / 460, 0, 1);
        const e = easeInOutCubic(ud);
        const dx = lerp(68, -42, e);
        const dy = lerp(58, -18, e);
        const rot = lerp(-24, 165, e);
        const ds = lerp(1.08, 0.24, e);
        const dop = ud < 0.72 ? 1 : clamp(1 - (ud - 0.72) / 0.28, 0, 1);
        disc.style.transform = `translate3d(${dx.toFixed(2)}%, ${dy.toFixed(2)}%, 0) rotate(${rot.toFixed(1)}deg) scale(${ds.toFixed(3)})`;
        disc.style.opacity = dop.toFixed(3);
      }

      // 显像管水平琥珀亮线点火
      if (spark) {
        if (ms >= 140 && ms <= 540) {
          const us = (ms - 140) / 400;
          const sx = us < 0.5 ? lerp(0.08, 1.02, easeOutQuart(us / 0.5)) : 1.06;
          const sy = us < 0.5 ? 1 : lerp(1, 18, easeInCubic((us - 0.5) / 0.5));
          const sop = us < 0.45 ? us / 0.45 : Math.max(0, 1 - (us - 0.45) / 0.55);
          spark.style.transform = `translateY(-50%) scaleX(${sx.toFixed(3)}) scaleY(${sy.toFixed(2)})`;
          spark.style.opacity = sop.toFixed(3);
        } else {
          spark.style.opacity = '0';
        }
      }

      // CRT 玻璃内海报点亮
      if (crt) {
        crt.style.opacity = lerp(0.12, 1, smoothstep(320, 620, ms)).toFixed(3);
      }

      // 尾部平滑穿屏叠化交棒复古电视播放器
      if (overlay) {
        overlay.style.opacity = (1 - smoothstep(1160, TOTAL_MS, ms)).toFixed(3);
      }

      if (ms < TOTAL_MS) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        rafRef.current = null;
        finish();
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      window.removeEventListener('keydown', onKey);
    };
  }, [replayKey, finish]);

  return (
    <div
      ref={overlayRef}
      className="tv-insert-overlay"
      onClick={finish}
      role="status"
      aria-label={`正在装入 ${title} 至复古电视`}
    >
      <div ref={cameraRef} className="tv-insert-camera">
        <div className="painterly-stage">
          <img
            src="/scenes/cinema-room-hero.jpg"
            alt=""
            aria-hidden="true"
            className="w-full h-full block select-none pointer-events-none"
            draggable={false}
          />

          {/* 严格像素锁定于复古 CRT 玻璃内框的画面槽 */}
          <div ref={crtRef} className="tv-insert-crt">
            {cover && !imgFailed ? (
              <SmartImage
                url={cover}
                mode={imageProxyMode}
                customProxy={customImageProxy}
                alt={title}
                loading="eager"
                className="w-full h-full object-cover"
                onExhausted={() => setImgFailed(true)}
              />
            ) : (
              <div className="painterly-crt-fallback">
                <span className="font-mono text-[10px] tracking-[0.26em] text-amber-200/75">
                  {episodeLabel}
                </span>
                <span className="text-sm font-semibold text-amber-50 mt-1 line-clamp-2 px-3">
                  {title}
                </span>
              </div>
            )}

            <div className="painterly-crt-vignette" aria-hidden="true" />
            <div className="painterly-crt-scanlines" aria-hidden="true" />
            <div className="painterly-crt-glass" aria-hidden="true" />
            <div ref={sparkRef} className="tv-insert-spark" aria-hidden="true" />

            <div className="tv-insert-readout">
              <span className="font-mono text-[9px] tracking-[0.22em] text-amber-200/90">
                ON AIR · {episodeLabel}
              </span>
              <span className="text-xs font-semibold text-amber-50 truncate max-w-[90%]">
                {title}
              </span>
            </div>
          </div>

          {/* 飞入复古电视的 120mm 透明光碟 */}
          <div ref={discRef} className="tv-insert-disc" aria-hidden="true">
            <div className="tv-insert-disc-inner">
              {cover && !imgFailed ? (
                <SmartImage
                  url={cover}
                  mode={imageProxyMode}
                  customProxy={customImageProxy}
                  alt=""
                  loading="eager"
                  className="w-full h-full object-cover"
                  onExhausted={() => setImgFailed(true)}
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-amber-900 to-stone-950" />
              )}
              <div className="jewel-disc-sheen" />
              <div className="jewel-disc-hub">
                <div className="jewel-disc-hole" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
