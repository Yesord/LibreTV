'use client';

import { memo, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
/* eslint-disable @next/next/no-img-element */
import { useAppStore } from '@/lib/store';
import { SmartImage } from './smart-image';
import { cn } from '@/lib/utils';

export interface ArchiveCaseItem {
  id: string;
  title: string;
  cover?: string;
  badge?: string;
  subtitle?: string;
  metaTag?: string;
  description?: string;
  code: string;
}

interface DiscDrawerStageProps {
  items: ArchiveCaseItem[];
  onPullOut: (item: ArchiveCaseItem) => void;
  drawerLabel?: string;
  emptyText?: string;
  defaultView?: 'wave' | 'shelf';
  headerSlot?: React.ReactNode;
  footerActionLabel?: string;
}

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

/**
 * 3D 透明胶卷/碟片盒抽屉片库（参考 DISC™ FWA 作品）：
 * - Wave 抽屉视图：倾斜排列的透明亚克力碟片盒，左右滑动/滚轮/方向键流畅巡航，
 *   选中盒向上抽出并亮起建筑标注线与底部精密刻度标尺；
 * - Shelf 片架视图：整齐透明碟片盒陈列架，便于快速总览。
 */
export function DiscDrawerStage({
  items,
  onPullOut,
  drawerLabel = 'DRAWER 01 · 35MM / 120MM ARCHIVE',
  emptyText = '当前抽屉暂无影片',
  defaultView = 'wave',
  headerSlot,
  footerActionLabel = '抽出并开盒',
}: DiscDrawerStageProps) {
  const imageProxyMode = useAppStore((s) => s.imageProxyMode);
  const customImageProxy = useAppStore((s) => s.customImageProxy);
  const [view, setView] = useState<'wave' | 'shelf'>(defaultView);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragDelta, setDragDelta] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ active: boolean; startX: number; moved: boolean }>({
    active: false,
    startX: 0,
    moved: false,
  });
  const wheelLockRef = useRef(0);

  // 列表变更时钳制焦点下标
  useEffect(() => {
    if (items.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= items.length) {
      setActiveIndex(0);
    }
  }, [items.length, activeIndex]);

  const stepTo = useCallback(
    (next: number) => {
      if (items.length === 0) return;
      setActiveIndex(clamp(next, 0, items.length - 1));
    },
    [items.length]
  );

  // 键盘左右方向键在抽屉中顺滑切换碟片盒
  useEffect(() => {
    if (view !== 'wave' || items.length === 0) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        setActiveIndex((i) => Math.min(items.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setActiveIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view, items.length]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (view !== 'wave' || e.button !== 0) return;
    dragRef.current = { active: true, startX: e.clientX, moved: false };
    setIsDragging(true);
    setDragDelta(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 6) dragRef.current.moved = true;
    setDragDelta(dx);
  };

  const handlePointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    if (Math.abs(dragDelta) > 42) {
      const steps = Math.max(1, Math.round(Math.abs(dragDelta) / 115));
      stepTo(activeIndex + (dragDelta < 0 ? steps : -steps));
    }
    setDragDelta(0);
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (view !== 'wave' || items.length <= 1) return;
    // 仅横向滚轮或 Shift+滚轮触发抽屉巡航，避免拦截正常的页面上下滚动
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0;
    if (Math.abs(delta) < 8) return;
    e.preventDefault();
    const now = performance.now();
    if (now - wheelLockRef.current < 130) return;
    wheelLockRef.current = now;
    stepTo(activeIndex + (delta > 0 ? 1 : -1));
  };

  const activeItem = items[activeIndex];
  const virtualIndex = activeIndex - dragDelta / 150;

  // 只渲染焦点前后 6 个碟片盒以锁定 60 FPS 渲染性能
  const visibleSlice = useMemo(() => {
    const out: { item: ArchiveCaseItem; index: number }[] = [];
    const start = Math.max(0, activeIndex - 6);
    const end = Math.min(items.length - 1, activeIndex + 6);
    for (let i = start; i <= end; i++) {
      out.push({ item: items[i], index: i });
    }
    return out;
  }, [items, activeIndex]);

  // 底部刻度标尺采样（最多显示 24 个精密刻度点）
  const rulerTicks = useMemo(() => {
    const total = items.length;
    if (total === 0) return [];
    const count = Math.min(total, 24);
    return Array.from({ length: count }, (_, i) => {
      const idx = count === 1 ? 0 : Math.round((i * (total - 1)) / (count - 1));
      return { tickIdx: i, itemIdx: idx, label: String(idx + 1).padStart(2, '0') };
    });
  }, [items.length]);

  if (items.length === 0) {
    return <p className="text-center text-sm text-faint py-12">{emptyText}</p>;
  }

  return (
    <div className="disc-drawer-root">
      {/* 顶部控制条：抽屉标识 + 外部分类栏 + Wave / Shelf 视图切换 */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface-raised/70 px-2.5 py-1 font-mono text-[10px] uppercase tracking-[0.2em] text-muted">
            <span className="cinema-screen-dot" />
            {drawerLabel}
          </span>
          {headerSlot}
        </div>

        <div
          className="inline-flex items-center rounded-lg border border-line bg-surface-raised/80 p-0.5 shrink-0"
          role="tablist"
          aria-label="片库视图切换"
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === 'wave'}
            onClick={() => setView('wave')}
            className={cn(
              'px-3 py-1 rounded-md text-xs font-medium transition-all',
              view === 'wave'
                ? 'bg-accent text-on-accent shadow-sm'
                : 'text-muted hover:text-content'
            )}
          >
            3D 抽屉
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'shelf'}
            onClick={() => setView('shelf')}
            className={cn(
              'px-3 py-1 rounded-md text-xs font-medium transition-all',
              view === 'shelf'
                ? 'bg-accent text-on-accent shadow-sm'
                : 'text-muted hover:text-content'
            )}
          >
            片架总览
          </button>
        </div>
      </div>

      {view === 'wave' ? (
        /* 3D 抽屉波浪式碟片盒展台 */
        <div className="disc-wave-cabinet">
          <div
            ref={stageRef}
            className={cn('disc-wave-stage', isDragging && 'is-dragging')}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={handlePointerUp}
            onWheel={handleWheel}
          >
            {/* 抽屉内腔金属导轨线 */}
            <div className="disc-drawer-rail" aria-hidden="true" />

            <div className="disc-wave-track">
              {visibleSlice.map(({ item, index }) => {
                const offset = index - virtualIndex;
                const abs = Math.abs(offset);
                const isFocused = index === activeIndex && !isDragging;

                // 还原 DISC™ 倾斜透明盒列队 + 选中盒抽出上浮效果
                const tx = offset * 126 + (offset > 0 ? 18 : offset < 0 ? -18 : 0);
                const ty = isFocused ? -34 : Math.min(48, abs * 13 + offset * 4);
                const tz = isFocused ? 115 : -abs * 56;
                const ry = isFocused ? -14 : clamp(-38 - offset * 3.5, -56, -20);
                const rx = isFocused ? 2 : 5;
                const scale = isFocused ? 1.07 : clamp(1 - abs * 0.055, 0.72, 1);
                const opacity = clamp(1 - abs * 0.16, 0.25, 1);
                const zIndex = 40 - Math.round(abs * 5);

                const caseStyle: CSSProperties = {
                  transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(1)}deg) rotateX(${rx}deg) scale(${scale.toFixed(3)})`,
                  opacity: Number(opacity.toFixed(2)),
                  zIndex,
                };

                return (
                  <div
                    key={item.id}
                    className={cn('disc-jewel-slot', isFocused && 'is-pulled-out')}
                    style={caseStyle}
                    role="button"
                    tabIndex={isFocused ? 0 : -1}
                    aria-label={`${item.title}${isFocused ? '，点击打开胶卷盒' : '，点击抽出此片'}`}
                    onClick={() => {
                      if (dragRef.current.moved) return;
                      if (index === activeIndex) {
                        onPullOut(item);
                      } else {
                        stepTo(index);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onPullOut(item);
                      }
                    }}
                  >
                    {/* 建筑标注引线（仅当前抽出的焦点碟片盒亮起，致敬参考图 2） */}
                    {isFocused && (
                      <div className="disc-callout" aria-hidden="true">
                        <span className="disc-callout-dot" />
                        <span className="disc-callout-line" />
                        <div className="disc-callout-box">
                          <div className="disc-callout-primary">
                            {item.badge || item.metaTag || '35MM MASTER REEL'}
                          </div>
                          <div className="disc-callout-secondary">
                            {item.code} · 120MM OPTICAL DISC
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 透明亚克力 3D 碟片/胶卷盒本体 */}
                    <JewelCaseVisual
                      item={item}
                      imageProxyMode={imageProxyMode}
                      customImageProxy={customImageProxy}
                      active={isFocused}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          {/* 精密机械刻度标尺轨道 */}
          <div className="disc-ruler-wrap" aria-label="抽屉位置刻度">
            <div className="disc-ruler-line" />
            <div className="disc-ruler-ticks">
              {rulerTicks.map((t) => {
                const isNear =
                  Math.abs(t.itemIdx - activeIndex) ===
                  Math.min(...rulerTicks.map((x) => Math.abs(x.itemIdx - activeIndex)));
                return (
                  <button
                    key={t.tickIdx}
                    type="button"
                    onClick={() => stepTo(t.itemIdx)}
                    className={cn('disc-ruler-tick', isNear && 'is-active')}
                    aria-label={`跳至第 ${t.itemIdx + 1} 盒`}
                  >
                    <span className="disc-ruler-label">{t.label}</span>
                    <span className="disc-ruler-mark" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* 底部瑞士风档案信息与操作栏 */}
          {activeItem && (
            <div className="disc-wave-footer">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-muted mb-1">
                  <span className="text-content font-semibold">
                    {String(activeIndex + 1).padStart(2, '0')} / {String(items.length).padStart(2, '0')}
                  </span>
                  <span className="text-faint">{activeItem.code}</span>
                  {activeItem.subtitle && <span className="text-faint truncate">{activeItem.subtitle}</span>}
                </div>
                <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-content truncate">
                  {activeItem.title}
                </h2>
              </div>

              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onPullOut(activeItem)}
                  className="disc-open-cta"
                >
                  <span>{footerActionLabel}</span>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                  </svg>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => stepTo(activeIndex - 1)}
                    disabled={activeIndex <= 0}
                    className="disc-nav-btn"
                    aria-label="上一盒"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onClick={() => stepTo(activeIndex + 1)}
                    disabled={activeIndex >= items.length - 1}
                    className="disc-nav-btn"
                    aria-label="下一盒"
                  >
                    →
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        /* 片架网格视图：所有透明碟片盒陈列展示 */
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onPullOut(item)}
              className="disc-shelf-card group text-left"
            >
              <div className="disc-shelf-case-wrap">
                <JewelCaseVisual
                  item={item}
                  imageProxyMode={imageProxyMode}
                  customImageProxy={customImageProxy}
                  compact
                />
              </div>
              <div className="mt-2.5 px-0.5">
                <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-faint">
                  <span>{item.code}</span>
                  {item.badge && <span className="text-amber-400">{item.badge}</span>}
                </div>
                <p className="text-xs sm:text-sm font-medium text-content truncate mt-0.5 group-hover:text-accent transition-colors">
                  {item.title}
                </p>
                {item.subtitle && (
                  <p className="text-[11px] text-faint truncate mt-0.5">{item.subtitle}</p>
                )}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export interface OpticalDiscVisualProps {
  title: string;
  cover?: string;
  code?: string;
  imageProxyMode: 'direct' | 'proxy' | 'custom';
  customImageProxy: string;
  /** 是否嵌在铁皮胶卷盒托盘内（控制金属边缘阴影与中心轴孔样式） */
  seated?: boolean;
  /** 是否缓慢旋转 */
  spinning?: boolean;
  eager?: boolean;
  /** 是否在卷盘中心贴覆圆形复古海报标签（默认 true，适合选片与转盘；false 显示纯金属方孔卷盘） */
  showPosterHub?: boolean;
  className?: string;
}

/**
 * 写实老式 35mm 多孔铁皮电影胶卷盘（零 mix-blend-mode、零 mask-image、零动态 SVG）：
 * - 基于实拍级定制金属锈迹多孔卷盘贴图（6 大孔 + 6 小孔 + 6 内轴孔 + 中心方轴孔 + 紧绕黑亮 35mm 电影胶卷）；
 * - 圆形纯 GPU 纹理裁切（border-radius: 50%），60–120fps 顺滑旋转；
 * - 可选中心圆形复古胶片贴标展示影片海报，既一眼辨片又不遮挡周围真实多孔金属与黑胶卷。
 */
export const OpticalDiscVisual = memo(function OpticalDiscVisual({
  title,
  cover,
  code,
  imageProxyMode,
  customImageProxy,
  seated = false,
  spinning = false,
  eager = false,
  showPosterHub = true,
  className,
}: OpticalDiscVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [cover, imageProxyMode, customImageProxy]);

  return (
    <div
      className={cn(
        'optical-disc',
        'film-reel-disc',
        seated && 'is-seated',
        spinning && 'is-spinning',
        className
      )}
    >
      {/* 可旋转层：写实锈迹多孔金属 35mm 胶卷盘 + 可选中心复古海报贴标 */}
      <div className="optical-disc-spin">
        <img
          src="/scenes/film-reel-metal.jpg"
          alt=""
          aria-hidden="true"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          className="film-reel-flange-img"
        />

        {/* 可选中心小圆标：保留外圈全部 12 孔与黑色胶卷，只在内圈呈现海报辨识度 */}
        {showPosterHub && (
          <div className="film-reel-poster-hub">
            {cover && !imgFailed ? (
              <SmartImage
                url={cover}
                mode={imageProxyMode}
                customProxy={customImageProxy}
                alt={title}
                loading={eager ? 'eager' : 'lazy'}
                className="film-reel-poster-img"
                onExhausted={() => setImgFailed(true)}
              />
            ) : (
              <div className="film-reel-poster-fallback">
                <span>{title.slice(0, 2)}</span>
                {code && <small>{code}</small>}
              </div>
            )}
            {/* 中心复古放映机方孔轴套 */}
            <div className="film-reel-spindle-square" aria-hidden="true" />
          </div>
        )}
      </div>

      {/* 固定光源方向微弱金属光泽与倒角边（纯 alpha 合成） */}
      <div className="film-reel-sheen" aria-hidden="true" />
      <div className="optical-disc-rim" aria-hidden="true" />
    </div>
  );
});

/**
 * 写实铁皮锈迹 35mm 电影胶卷盒单元（扁平单层 GPU 缓存架构）：
 * - 左侧竖排铁皮盒脊（带金属铁丝搭扣锁 + 竖排手写粗黑墨字片名，精准还原老式电影铁盒）；
 * - 右侧压纹铁皮盒面贴覆胶片档案海报 + 复古封箱胶条 + 工业编号印章；
 * - 可选从盒侧半探出的旋转多孔金属 35mm 胶卷盘。
 */
export const JewelCaseVisual = memo(function JewelCaseVisual({
  item,
  imageProxyMode,
  customImageProxy,
  active = false,
  compact = false,
  eager = false,
}: {
  item: Pick<ArchiveCaseItem, 'title' | 'cover' | 'code' | 'badge'>;
  imageProxyMode: 'direct' | 'proxy' | 'custom';
  customImageProxy: string;
  active?: boolean;
  compact?: boolean;
  eager?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [item.cover, imageProxyMode, customImageProxy]);

  return (
    <div className={cn('jewel-case', 'film-canister-box', active && 'is-active', compact && 'is-compact')}>
      {/* 左侧真实锈迹铁皮盒脊（带搭扣 + 竖排黑字） */}
      <div className="film-canister-spine" aria-hidden="true">
        <img
          src="/scenes/film-canister-spine.jpg"
          alt=""
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          className="film-canister-tex"
        />
        <span className="film-canister-spine-ink">{item.title}</span>
      </div>

      {/* 右侧压纹铁皮盒面 + 档案海报贴纸 */}
      <div className="film-canister-face">
        <img
          src="/scenes/film-canister-face.jpg"
          alt=""
          aria-hidden="true"
          loading={eager ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          className="film-canister-tex"
        />

        <div className="film-canister-poster-frame">
          {item.cover && !imgFailed ? (
            <SmartImage
              url={item.cover}
              mode={imageProxyMode}
              customProxy={customImageProxy}
              alt={item.title}
              loading={eager ? 'eager' : 'lazy'}
              className="film-canister-poster-img"
              onExhausted={() => setImgFailed(true)}
            />
          ) : (
            <div className="film-canister-poster-fallback">
              <span>{item.title}</span>
            </div>
          )}
          <span className="film-canister-tape tl" aria-hidden="true" />
          <span className="film-canister-tape br" aria-hidden="true" />
        </div>

        <div className="film-canister-stamp" aria-hidden="true">
          <span>{item.code}</span>
          {item.badge && <span className="film-canister-stamp-badge">{item.badge}</span>}
        </div>
      </div>

      {!compact && <div className="film-canister-rim" aria-hidden="true" />}
    </div>
  );
});
