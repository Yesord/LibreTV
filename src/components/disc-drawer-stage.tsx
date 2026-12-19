'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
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

/** 透明亚克力 3D 碟片盒视觉单元（含书脊、四角卡扣、内部 120mm 电影光碟与中心轴孔） */
export function JewelCaseVisual({
  item,
  imageProxyMode,
  customImageProxy,
  active = false,
  compact = false,
}: {
  item: Pick<ArchiveCaseItem, 'title' | 'cover' | 'code' | 'badge'>;
  imageProxyMode: 'direct' | 'proxy' | 'custom';
  customImageProxy: string;
  active?: boolean;
  compact?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  useEffect(() => setImgFailed(false), [item.cover, imageProxyMode, customImageProxy]);

  return (
    <div className={cn('jewel-case', active && 'is-active', compact && 'is-compact')}>
      {/* 左侧透明压纹盒脊（Spine） */}
      <div className="jewel-spine" aria-hidden="true">
        <span className="jewel-spine-code">{item.code}</span>
        <span className="jewel-spine-title">{item.title}</span>
      </div>

      {/* 内部托盘 + 120mm 电影碟片 */}
      <div className="jewel-tray">
        {/* 四角透明塑料卡扣 */}
        <span className="jewel-clip tl" aria-hidden="true" />
        <span className="jewel-clip tr" aria-hidden="true" />
        <span className="jewel-clip bl" aria-hidden="true" />
        <span className="jewel-clip br" aria-hidden="true" />

        {/* 旋转光碟/胶片盘本体 */}
        <div className="jewel-disc">
          {item.cover && !imgFailed ? (
            <SmartImage
              url={item.cover}
              mode={imageProxyMode}
              customProxy={customImageProxy}
              alt={item.title}
              className="jewel-disc-art"
              onExhausted={() => setImgFailed(true)}
            />
          ) : (
            <div className="jewel-disc-fallback">
              <span>{item.title.slice(0, 2)}</span>
            </div>
          )}
          {/* 光碟彩虹衍射与微沟槽光泽 */}
          <div className="jewel-disc-sheen" aria-hidden="true" />
          {/* 中心精密金属转轴孔 */}
          <div className="jewel-disc-hub" aria-hidden="true">
            <div className="jewel-disc-hole" />
          </div>
        </div>
      </div>

      {/* 前置透明亚克力外盖反光层 */}
      <div className="jewel-glass-glare" aria-hidden="true" />
    </div>
  );
}
