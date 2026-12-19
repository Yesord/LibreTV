'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from 'react';
import { SmartImage } from '@/components/smart-image';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';

interface TvScreenInsertProps {
  title: string;
  cover?: string;
  episodeLabel?: string;
  replayKey: string;
  onComplete: () => void;
}

type InsertPhase = 'glide' | 'tune' | 'zoom';

/**
 * 播放页 /watch 油画书房装片入屏转场（零 WebGL 开销）：
 * 1) glide (0–460ms)：透明 120mm 光碟从右下飞向复古 CRT 电视并激亮荧光显像管；
 * 2) tune (460–960ms)：电视玻璃屏点亮影片海报与扫线状态栏；
 * 3) zoom (960–1480ms)：镜头顺滑直冲入 CRT 屏幕中心并淡出交棒 ArtPlayer。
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
  const [phase, setPhase] = useState<InsertPhase>('glide');
  const [imgFailed, setImgFailed] = useState(false);
  const completedRef = useRef(false);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    onComplete();
  }, [onComplete]);

  useEffect(() => {
    setImgFailed(false);
  }, [cover, imageProxyMode, customImageProxy]);

  useEffect(() => {
    completedRef.current = false;
    setPhase('glide');

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }

    const t1 = window.setTimeout(() => setPhase('tune'), 460);
    const t2 = window.setTimeout(() => setPhase('zoom'), 960);
    const t3 = window.setTimeout(() => finish(), 1480);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        finish();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.removeEventListener('keydown', onKey);
    };
  }, [replayKey, finish]);

  return (
    <div
      className={cn('tv-insert-overlay', `phase-${phase}`)}
      onClick={finish}
      role="status"
      aria-label={`正在装入 ${title} 至复古电视`}
    >
      <div className="tv-insert-scene">
        <img
          src="/scenes/cinema-room-hero.jpg"
          alt=""
          aria-hidden="true"
          className="w-full h-full object-cover block select-none pointer-events-none"
          draggable={false}
        />

        {/* 与首页像素严格对齐的 CRT 屏幕窗口 */}
        <div className="tv-insert-crt">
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
          <div className="tv-insert-spark" aria-hidden="true" />

          <div className="tv-insert-readout">
            <span className="font-mono text-[9px] tracking-[0.22em] text-amber-200/90">
              TUNING · {episodeLabel}
            </span>
            <span className="text-xs font-semibold text-amber-50 truncate max-w-[90%]">
              {title}
            </span>
          </div>
        </div>

        {/* 飞入电视的 120mm 透明光碟 */}
        <div className="tv-insert-disc" aria-hidden="true">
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

      <span className="projector-skip-hint">点击 / 空格跳过装片</span>
    </div>
  );
}
