'use client';
/* eslint-disable @next/next/no-img-element */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { JewelCaseVisual, type ArchiveCaseItem } from '@/components/disc-drawer-stage';
import { SmartImage } from '@/components/smart-image';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';

export type RoomStage = 'overview' | 'tv' | 'drawer';

export interface RoomDrawerData {
  id: string;
  code: string;
  title: string;
  items: ArchiveCaseItem[];
}

interface PainterlyCinemaRoomProps {
  station: RoomStage;
  onStationChange: (station: RoomStage) => void;
  activeDrawer: number;
  onDrawerChange: (index: number) => void;
  drawers: RoomDrawerData[];
  onSelectCase: (drawerIdx: number, item: ArchiveCaseItem) => void;
  isModalOpen?: boolean;
}

const CABINET_DRAWER_SLOTS: Array<{ top: string; height: string }> = [
  { top: '46.1%', height: '10.9%' },
  { top: '57.2%', height: '10.9%' },
  { top: '68.4%', height: '11.0%' },
];

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setReduced(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  return reduced;
}

/**
 * 2.5D 油画写实复古书房观影台：
 * - Scene A：16:9 像素锁定坐标舞台，实木桌 + 复古 CRT 电视（内嵌真实可交互影片界面）+ 两个可点击旋钮 + 三格实木抽屉柜；
 * - Scene B：拉开后的实木胡桃木抽屉特写，利用前唇遮挡图层还原透明碟片盒插在木抽屉里的纵深感，支持拖拽/滚轮/键盘与片架总览切换。
 */
export function PainterlyCinemaRoom({
  station,
  onStationChange,
  activeDrawer,
  onDrawerChange,
  drawers,
  onSelectCase,
  isModalOpen = false,
}: PainterlyCinemaRoomProps) {
  const imageProxyMode = useAppStore((s) => s.imageProxyMode);
  const customImageProxy = useAppStore((s) => s.customImageProxy);
  const reducedMotion = usePrefersReducedMotion();

  const rootRef = useRef<HTMLDivElement>(null);
  const dustCanvasRef = useRef<HTMLCanvasElement>(null);
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const pointerCurrentRef = useRef({ x: 0, y: 0 });
  const tuningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overviewWheelLockRef = useRef(0);
  const drawerWheelLockRef = useRef(0);
  const dragRef = useRef<{ active: boolean; startX: number; moved: boolean }>({
    active: false,
    startX: 0,
    moved: false,
  });

  const [isPortrait, setIsPortrait] = useState(false);
  const [hoveredDrawer, setHoveredDrawer] = useState<number | null>(null);
  const [crtIndex, setCrtIndex] = useState(0);
  const [crtImgFailed, setCrtImgFailed] = useState(false);
  const [isTuning, setIsTuning] = useState(false);
  const [upperDialAngle, setUpperDialAngle] = useState(0);
  const [lowerDialAngle, setLowerDialAngle] = useState(0);

  // Scene B 抽屉内部交互状态
  const [drawerView, setDrawerView] = useState<'wave' | 'grid'>('wave');
  const [caseIndex, setCaseIndex] = useState(0);
  const [dragDelta, setDragDelta] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [drawerSwapNonce, setDrawerSwapNonce] = useState(0);
  const prevDrawerRef = useRef(activeDrawer);

  // 安全索引
  const safeDrawerIdx = drawers.length > 0 ? clamp(activeDrawer, 0, drawers.length - 1) : 0;
  const activeDrawerObj = drawers[safeDrawerIdx] ?? { id: 'empty', code: '01', title: '片库', items: [] };
  const previewDrawerIdx =
    station === 'overview' && hoveredDrawer !== null && hoveredDrawer < drawers.length
      ? hoveredDrawer
      : safeDrawerIdx;
  const previewDrawerObj = drawers[previewDrawerIdx] ?? activeDrawerObj;
  const previewItems = previewDrawerObj.items;
  const safeCrtIdx =
    previewItems.length > 0
      ? hoveredDrawer !== null && station === 'overview'
        ? 0
        : clamp(crtIndex, 0, previewItems.length - 1)
      : 0;
  const featuredItem = previewItems[safeCrtIdx];

  const drawerItems = activeDrawerObj.items;
  const safeCaseIdx = drawerItems.length > 0 ? clamp(caseIndex, 0, drawerItems.length - 1) : 0;
  const activeCaseItem = drawerItems[safeCaseIdx];

  const triggerTuneFlash = useCallback(() => {
    setIsTuning(true);
    if (tuningTimerRef.current) clearTimeout(tuningTimerRef.current);
    tuningTimerRef.current = setTimeout(() => setIsTuning(false), 185);
  }, []);

  useEffect(() => {
    return () => {
      if (tuningTimerRef.current) clearTimeout(tuningTimerRef.current);
    };
  }, []);

  // 监测横竖屏比例，竖屏时轻微横移使电视居中
  useEffect(() => {
    const syncOrientation = () => {
      setIsPortrait(window.innerWidth < window.innerHeight);
    };
    syncOrientation();
    window.addEventListener('resize', syncOrientation);
    return () => window.removeEventListener('resize', syncOrientation);
  }, []);

  // 切换抽屉时重播物理拉抽屉过渡并重置当前焦点
  useEffect(() => {
    if (prevDrawerRef.current !== activeDrawer) {
      prevDrawerRef.current = activeDrawer;
      setCrtIndex(0);
      setCaseIndex(0);
      setDrawerSwapNonce((n) => n + 1);
      triggerTuneFlash();
    }
  }, [activeDrawer, triggerTuneFlash]);

  useEffect(() => {
    setCrtImgFailed(false);
  }, [featuredItem?.cover, imageProxyMode, customImageProxy]);

  useEffect(() => {
    if (crtIndex >= previewItems.length && previewItems.length > 0) setCrtIndex(0);
  }, [previewItems.length, crtIndex]);

  useEffect(() => {
    if (caseIndex >= drawerItems.length && drawerItems.length > 0) setCaseIndex(0);
  }, [drawerItems.length, caseIndex]);

  // 2.5D 阻尼视差（直接写 CSS 变量避免 React 高频重渲染）
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    if (reducedMotion || isModalOpen) {
      root.style.setProperty('--px', '0px');
      root.style.setProperty('--py', '0px');
      root.style.setProperty('--rx', '0deg');
      root.style.setProperty('--ry', '0deg');
      return;
    }

    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      const ny = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      pointerTargetRef.current.x = clamp(nx, -1, 1);
      pointerTargetRef.current.y = clamp(ny, -1, 1);
    };
    const onLeave = () => {
      pointerTargetRef.current.x = 0;
      pointerTargetRef.current.y = 0;
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);

    const ampPx = station === 'overview' ? 12 : station === 'tv' ? 6 : 7;
    const ampDeg = station === 'overview' ? 1.2 : station === 'tv' ? 0.55 : 0.7;

    let rafId = 0;
    const tick = () => {
      const cur = pointerCurrentRef.current;
      const tgt = pointerTargetRef.current;
      cur.x += (tgt.x - cur.x) * 0.08;
      cur.y += (tgt.y - cur.y) * 0.08;

      root.style.setProperty('--px', `${(-cur.x * ampPx).toFixed(2)}px`);
      root.style.setProperty('--py', `${(-cur.y * ampPx * 0.75).toFixed(2)}px`);
      root.style.setProperty('--rx', `${(-cur.y * ampDeg).toFixed(3)}deg`);
      root.style.setProperty('--ry', `${(cur.x * ampDeg).toFixed(3)}deg`);

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [station, isModalOpen, reducedMotion]);

  // 轻量 2D Canvas 金色浮尘微粒（页面不可见或减弱动态时自动暂停）
  useEffect(() => {
    const canvas = dustCanvasRef.current;
    if (!canvas || reducedMotion) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    type Mote = {
      x: number;
      y: number;
      r: number;
      vx: number;
      vy: number;
      alpha: number;
      phase: number;
    };

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const motes: Mote[] = Array.from({ length: 26 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.7 + Math.random() * 1.9,
      vx: 0.06 + Math.random() * 0.14,
      vy: -0.05 - Math.random() * 0.11,
      alpha: 0.18 + Math.random() * 0.36,
      phase: Math.random() * Math.PI * 2,
    }));

    let rafId = 0;
    let running = !document.hidden;

    const render = (ts: number) => {
      if (!running) return;
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < motes.length; i++) {
        const m = motes[i];
        m.x += m.vx + Math.sin(ts * 0.00045 + m.phase) * 0.06;
        m.y += m.vy;
        if (m.y < -12) {
          m.y = height + 10;
          m.x = Math.random() * width;
        }
        if (m.x > width + 12) m.x = -10;

        const twinkle = 0.65 + 0.35 * Math.sin(ts * 0.0014 + m.phase);
        const a = m.alpha * twinkle;
        const grad = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 3.2);
        grad.addColorStop(0, `rgba(255, 224, 152, ${a.toFixed(3)})`);
        grad.addColorStop(0.5, `rgba(245, 190, 102, ${(a * 0.42).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(245, 190, 102, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(m.x, m.y, m.r * 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      rafId = window.requestAnimationFrame(render);
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        window.cancelAnimationFrame(rafId);
      } else {
        running = true;
        rafId = window.requestAnimationFrame(render);
      }
    };

    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    if (running) rafId = window.requestAnimationFrame(render);

    return () => {
      running = false;
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [reducedMotion]);

  // 键盘快捷键：Escape 返回全景；drawer Wave 模式支持 ←/→
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'Escape' && station !== 'overview') {
        e.preventDefault();
        onStationChange('overview');
        return;
      }
      if (station === 'drawer' && drawerView === 'wave' && drawerItems.length > 0) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setCaseIndex((i) => Math.min(drawerItems.length - 1, i + 1));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setCaseIndex((i) => Math.max(0, i - 1));
        }
      } else if (station === 'tv' && previewItems.length > 1) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          triggerTuneFlash();
          setCrtIndex((i) => (i + 1) % previewItems.length);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          triggerTuneFlash();
          setCrtIndex((i) => (i - 1 + previewItems.length) % previewItems.length);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isModalOpen, station, onStationChange, drawerView, drawerItems.length, previewItems.length, triggerTuneFlash]);

  const stepCrt = useCallback(
    (delta: number) => {
      if (previewItems.length <= 1) return;
      triggerTuneFlash();
      setCrtIndex((i) => (i + delta + previewItems.length) % previewItems.length);
    },
    [previewItems.length, triggerTuneFlash]
  );

  const handleUpperDialClick = () => {
    setUpperDialAngle((a) => a + 30);
    stepCrt(1);
  };

  const handleLowerDialClick = () => {
    if (drawers.length === 0) return;
    setLowerDialAngle((a) => a + 45);
    triggerTuneFlash();
    onDrawerChange((safeDrawerIdx + 1) % drawers.length);
  };

  const handleSceneAWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isModalOpen) return;
    const now = performance.now();
    if (now - overviewWheelLockRef.current < 420) return;
    if (station === 'overview' && e.deltaY > 24) {
      overviewWheelLockRef.current = now;
      onStationChange('drawer');
    } else if (station === 'tv' && e.deltaY < -24) {
      overviewWheelLockRef.current = now;
      onStationChange('overview');
    }
  };

  // Scene B 抽屉内碟片盒拖拽与滚轮
  const stepCase = useCallback(
    (next: number) => {
      if (drawerItems.length === 0) return;
      setCaseIndex(clamp(next, 0, drawerItems.length - 1));
    },
    [drawerItems.length]
  );

  const handleDrawerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (drawerView !== 'wave' || e.button !== 0) return;
    dragRef.current = { active: true, startX: e.clientX, moved: false };
    setIsDragging(true);
    setDragDelta(0);
  };

  const handleDrawerPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 6) dragRef.current.moved = true;
    setDragDelta(dx);
  };

  const handleDrawerPointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    if (Math.abs(dragDelta) > 40) {
      const steps = Math.max(1, Math.round(Math.abs(dragDelta) / 115));
      stepCase(safeCaseIdx + (dragDelta < 0 ? steps : -steps));
    }
    setDragDelta(0);
  };

  const handleDrawerWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (drawerView !== 'wave' || drawerItems.length <= 1 || isModalOpen) return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 10) return;
    const now = performance.now();
    if (now - drawerWheelLockRef.current < 130) return;
    drawerWheelLockRef.current = now;
    stepCase(safeCaseIdx + (delta > 0 ? 1 : -1));
  };

  const virtualCaseIndex = safeCaseIdx - dragDelta / 150;
  const visibleCases = useMemo(() => {
    const out: { item: ArchiveCaseItem; index: number }[] = [];
    const start = Math.max(0, safeCaseIdx - 5);
    const end = Math.min(drawerItems.length - 1, safeCaseIdx + 5);
    for (let i = start; i <= end; i++) {
      out.push({ item: drawerItems[i], index: i });
    }
    return out;
  }, [drawerItems, safeCaseIdx]);

  // 分页圆点最多显示 8 个，以当前选中为中心滑动窗口
  const paginationDots = useMemo(() => {
    const total = previewItems.length;
    if (total <= 1) return [];
    const maxDots = 8;
    if (total <= maxDots) return Array.from({ length: total }, (_, i) => i);
    const half = Math.floor(maxDots / 2);
    let start = Math.max(0, safeCrtIdx - half);
    const end = Math.min(total, start + maxDots);
    start = Math.max(0, end - maxDots);
    return Array.from({ length: end - start }, (_, i) => start + i);
  }, [previewItems.length, safeCrtIdx]);

  // 相机变换
  const overviewShiftX = isPortrait ? 3.8 : 0;
  const sceneACameraStyle: CSSProperties =
    station === 'tv'
      ? {
          transformOrigin: '46.15% 50.35%',
          transform:
            'perspective(1400px) translate3d(var(--px, 0px), var(--py, 0px), 0) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)) scale(1.62)',
          opacity: 1,
        }
      : station === 'drawer'
        ? {
            transformOrigin: '84.8% 62%',
            transform: 'perspective(1400px) translate3d(0, 0, 0) scale(2.1)',
            opacity: 0,
            pointerEvents: 'none',
          }
        : {
            transformOrigin: '50% 50%',
            transform: `perspective(1400px) translate3d(calc(var(--px, 0px) + ${overviewShiftX}%), var(--py, 0px), 0) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)) scale(1.035)`,
            opacity: 1,
          };

  return (
    <div
      ref={rootRef}
      className={cn('painterly-room-root', `is-station-${station}`)}
      data-station={station}
    >
      {/* Scene A：油画写实复古书房 + CRT 电视 + 三格实木抽屉柜 */}
      <div
        className={cn('painterly-scene-layer', station === 'drawer' && 'is-hidden')}
        onWheel={handleSceneAWheel}
      >
        <div className="painterly-camera" style={sceneACameraStyle}>
          <div className="painterly-stage">
            <img
              src="/scenes/cinema-room-hero.jpg"
              alt="油画风格复古书房、实木桌上的 CRT 电视与三层胡桃木抽屉柜"
              className="w-full h-full block select-none pointer-events-none"
              draggable={false}
            />

            {/* 左侧复古黄铜台灯呼吸暖光 */}
            <div className="painterly-lamp-glow" aria-hidden="true" />

            {/* 实时嵌入 CRT 电视弧面玻璃内的交互影片屏 */}
            <div
              className={cn('painterly-crt-screen', isTuning && 'is-tuning')}
              onClick={() => {
                if (featuredItem) {
                  onSelectCase(previewDrawerIdx, featuredItem);
                }
              }}
              role="button"
              tabIndex={station === 'drawer' ? -1 : 0}
              aria-label={featuredItem ? `在电视播放 ${featuredItem.title}` : '复古电视屏幕'}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && featuredItem) {
                  e.preventDefault();
                  onSelectCase(previewDrawerIdx, featuredItem);
                }
              }}
            >
              {/* 背景海报图 + 胶片暖调 */}
              {featuredItem?.cover && !crtImgFailed ? (
                <SmartImage
                  key={featuredItem.id}
                  url={featuredItem.cover}
                  mode={imageProxyMode}
                  customProxy={customImageProxy}
                  alt={featuredItem.title}
                  loading="eager"
                  className="painterly-crt-poster painterly-crt-kenburns"
                  onExhausted={() => setCrtImgFailed(true)}
                />
              ) : (
                <div className="painterly-crt-fallback">
                  <span className="font-mono text-[10px] tracking-[0.26em] text-amber-200/70">
                    NOLENTV · CRT
                  </span>
                  <span className="text-lg font-semibold text-amber-50/90 mt-1">
                    {featuredItem?.title ?? '正在调频片库...'}
                  </span>
                </div>
              )}

              {/* 暗角压边、扫线、玻璃反光与换台雪花 */}
              <div className="painterly-crt-vignette" aria-hidden="true" />
              <div className="painterly-crt-scanlines" aria-hidden="true" />
              <div className="painterly-crt-glass" aria-hidden="true" />
              <div className="painterly-crt-static" aria-hidden="true" />

              {/* 屏幕内顶部频道眉标 + 放大/全景切换 */}
              <div className="painterly-crt-top">
                <span className="painterly-crt-eyebrow">
                  CH {previewDrawerObj.code} · {previewDrawerObj.title}
                </span>
                <button
                  type="button"
                  className="painterly-crt-zoom-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStationChange(station === 'tv' ? 'overview' : 'tv');
                  }}
                >
                  {station === 'tv' ? '返回全景' : '放大电视'}
                </button>
              </div>

              {/* 居中悬停开盒提示 */}
              {featuredItem && (
                <div className="painterly-crt-hover-hint" aria-hidden="true">
                  <span>点击开盒放映</span>
                </div>
              )}

              {/* 屏幕内底部切台箭头 + 影片标题 + 分页圆点（呼应参考图构图） */}
              <div className="painterly-crt-bottom">
                <div className="painterly-crt-controls-row">
                  <button
                    type="button"
                    className="painterly-crt-arrow"
                    aria-label="上一部影片"
                    disabled={previewItems.length <= 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      stepCrt(-1);
                    }}
                  >
                    ←
                  </button>

                  <div className="min-w-0 flex-1 text-center px-1">
                    <div className="painterly-crt-title">
                      {featuredItem?.title ?? '等待信号接入'}
                    </div>
                    <div className="painterly-crt-sub">
                      {featuredItem
                        ? [featuredItem.badge, featuredItem.code].filter(Boolean).join(' · ')
                        : 'CH STANDBY'}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="painterly-crt-arrow"
                    aria-label="下一部影片"
                    disabled={previewItems.length <= 1}
                    onClick={(e) => {
                      e.stopPropagation();
                      stepCrt(1);
                    }}
                  >
                    →
                  </button>
                </div>

                {paginationDots.length > 0 && (
                  <div className="painterly-crt-dots" role="tablist" aria-label="电视当前片单">
                    {paginationDots.map((idx) => (
                      <button
                        key={idx}
                        type="button"
                        role="tab"
                        aria-selected={idx === safeCrtIdx}
                        aria-label={`切换到第 ${idx + 1} 部影片`}
                        className={cn('painterly-crt-dot', idx === safeCrtIdx && 'is-active')}
                        onClick={(e) => {
                          e.stopPropagation();
                          triggerTuneFlash();
                          setCrtIndex(idx);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* 复古电视右侧上旋钮：换台（下一部影片） */}
            <button
              type="button"
              className="painterly-dial-btn"
              style={{ left: '64.1%', top: '29.3%', width: '5.2%', height: '9.2%' }}
              aria-label="旋钮换台：下一部影片"
              onClick={handleUpperDialClick}
            >
              <span
                className="painterly-dial-ring"
                style={{ transform: `rotate(${upperDialAngle}deg)` }}
                aria-hidden="true"
              />
              <span className="painterly-dial-tooltip">旋钮换台 · 下一部影片</span>
            </button>

            {/* 复古电视右侧下旋钮：切换片单频道 */}
            <button
              type="button"
              className="painterly-dial-btn"
              style={{ left: '64.1%', top: '40.2%', width: '5.2%', height: '9.2%' }}
              aria-label="旋钮切换片单频道"
              onClick={handleLowerDialClick}
            >
              <span
                className="painterly-dial-ring"
                style={{ transform: `rotate(${lowerDialAngle}deg)` }}
                aria-hidden="true"
              />
              <span className="painterly-dial-tooltip">旋钮切换片单频道</span>
            </button>

            {/* 实木三层抽屉柜顶部提示标签 */}
            {station === 'overview' && (
              <div
                className={cn(
                  'painterly-cabinet-beacon',
                  hoveredDrawer !== null && 'is-hovered'
                )}
                aria-hidden="true"
              >
                <span className="painterly-beacon-dot" />
                <span>
                  {hoveredDrawer !== null && drawers[hoveredDrawer]
                    ? `拉开 ${drawers[hoveredDrawer].code} ${drawers[hoveredDrawer].title} 抽屉 →`
                    : '实木片库抽屉 · 点击拉开'}
                </span>
              </div>
            )}

            {/* 右侧三格古董胡桃木抽屉热区 */}
            {CABINET_DRAWER_SLOTS.map((slot, idx) => {
              const drawer = drawers[idx];
              if (!drawer) return null;
              const isHovered = hoveredDrawer === idx;
              return (
                <button
                  key={drawer.id}
                  type="button"
                  className={cn('painterly-cabinet-drawer', isHovered && 'is-hovered')}
                  style={{
                    left: '76.5%',
                    top: slot.top,
                    width: '17.3%',
                    height: slot.height,
                  }}
                  aria-label={`拉开 ${drawer.code} ${drawer.title} 抽屉`}
                  onMouseEnter={() => setHoveredDrawer(idx)}
                  onMouseLeave={() => setHoveredDrawer((cur) => (cur === idx ? null : cur))}
                  onFocus={() => setHoveredDrawer(idx)}
                  onBlur={() => setHoveredDrawer((cur) => (cur === idx ? null : cur))}
                  onClick={() => {
                    onDrawerChange(idx);
                    onStationChange('drawer');
                  }}
                >
                  <span className="painterly-cabinet-drawer-plate">
                    {drawer.code} · {drawer.title}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scene B：拉开后的古董胡桃木实木抽屉特写 */}
      <div
        className={cn('painterly-drawer-scene', station === 'drawer' && 'is-open')}
        aria-hidden={station !== 'drawer'}
      >
        <div
          key={drawerSwapNonce}
          className={cn('painterly-camera', station === 'drawer' && 'painterly-drawer-swap')}
          style={{
            transform:
              'perspective(1400px) translate3d(calc(var(--px, 0px) * 0.6), calc(var(--py, 0px) * 0.6), 0) rotateX(calc(var(--rx, 0deg) * 0.5)) rotateY(calc(var(--ry, 0deg) * 0.5)) scale(1.02)',
          }}
        >
          <div className="painterly-stage">
            {/* Layer 1：拉开的实木抽屉底图 */}
            <img
              src="/scenes/wooden-drawer-open.jpg"
              alt="拉开的古董胡桃木片库抽屉"
              className="w-full h-full block select-none pointer-events-none"
              style={{ zIndex: 1, position: 'absolute', inset: 0 }}
              draggable={false}
            />

            {/* Layer 2：抽屉内腔透明亚克力 3D 碟片盒列队（Wave 模式） */}
            {drawerView === 'wave' && (
              <div
                className={cn('painterly-drawer-cavity', isDragging && 'is-dragging')}
                onPointerDown={handleDrawerPointerDown}
                onPointerMove={handleDrawerPointerMove}
                onPointerUp={handleDrawerPointerUp}
                onPointerCancel={handleDrawerPointerUp}
                onPointerLeave={handleDrawerPointerUp}
                onWheel={handleDrawerWheel}
              >
                {drawerItems.length === 0 ? (
                  <div className="flex h-full items-center justify-center text-sm text-amber-100/75 font-mono tracking-widest">
                    当前木抽屉暂无影片
                  </div>
                ) : (
                  <div className="disc-wave-track">
                    {visibleCases.map(({ item, index }) => {
                      const offset = index - virtualCaseIndex;
                      const abs = Math.abs(offset);
                      const isFocused = index === safeCaseIdx && !isDragging;

                      const tx = offset * 124 + (offset > 0 ? 18 : offset < 0 ? -18 : 0);
                      const ty = isFocused ? -48 : Math.min(54, 18 + abs * 12 + Math.abs(offset) * 2);
                      const tz = isFocused ? 110 : -abs * 48;
                      const ry = isFocused ? -12 : clamp(-34 - offset * 3.5, -52, -16);
                      const rx = isFocused ? 2 : 7;
                      const scale = isFocused ? 1.09 : clamp(0.96 - abs * 0.055, 0.72, 0.96);
                      const opacity = clamp(1 - abs * 0.14, 0.35, 1);
                      const zIndex = isFocused ? 60 : 40 - Math.round(abs * 5);

                      return (
                        <div
                          key={item.id}
                          className={cn('disc-jewel-slot', isFocused && 'is-pulled-out')}
                          style={{
                            transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(1)}deg) rotateX(${rx}deg) scale(${scale.toFixed(3)})`,
                            opacity: Number(opacity.toFixed(2)),
                            zIndex,
                          }}
                          role="button"
                          tabIndex={station === 'drawer' && isFocused ? 0 : -1}
                          aria-label={`${item.title}${isFocused ? '，点击打开胶卷盒' : '，点击移至中央'}`}
                          onClick={() => {
                            if (dragRef.current.moved) return;
                            if (index === safeCaseIdx) {
                              onSelectCase(safeDrawerIdx, item);
                            } else {
                              stepCase(index);
                            }
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectCase(safeDrawerIdx, item);
                            }
                          }}
                        >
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
                )}
              </div>
            )}

            {/* Layer 3：抽屉木质前唇与铜拉手遮挡层，让碟片盒真正“坐”在抽屉内腔里 */}
            {drawerView === 'wave' && (
              <img
                src="/scenes/wooden-drawer-open.jpg"
                alt=""
                aria-hidden="true"
                className="painterly-drawer-front-lip"
                draggable={false}
              />
            )}
          </div>
        </div>

        {/* 抽屉模式顶部视图切换胶囊（位于顶部 HUD 下方） */}
        <div className="painterly-drawer-topbar">
          <div className="painterly-drawer-view-switch" role="tablist" aria-label="抽屉浏览模式">
            <button
              type="button"
              role="tab"
              aria-selected={drawerView === 'wave'}
              onClick={() => setDrawerView('wave')}
              className={cn('painterly-drawer-tab', drawerView === 'wave' && 'is-active')}
            >
              3D 实木抽屉
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={drawerView === 'grid'}
              onClick={() => setDrawerView('grid')}
              className={cn('painterly-drawer-tab', drawerView === 'grid' && 'is-active')}
            >
              片架网格总览
            </button>
          </div>
        </div>

        {/* 片架网格总览叠加层 */}
        {drawerView === 'grid' && (
          <div className="painterly-drawer-grid-overlay">
            <div className="painterly-drawer-grid-inner scrollbar-thin">
              {drawerItems.length === 0 ? (
                <p className="text-center text-sm text-amber-100/75 py-16">当前木抽屉暂无影片</p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                  {drawerItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onSelectCase(safeDrawerIdx, item)}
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
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-amber-200/60">
                          <span>{item.code}</span>
                          {item.badge && <span className="text-amber-300">{item.badge}</span>}
                        </div>
                        <p className="text-xs sm:text-sm font-medium text-amber-50 truncate mt-0.5 group-hover:text-amber-300 transition-colors">
                          {item.title}
                        </p>
                        {item.subtitle && (
                          <p className="text-[11px] text-amber-100/50 truncate mt-0.5">{item.subtitle}</p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* 抽屉前景底部胡桃木档案信息条（Wave 模式显示） */}
        {drawerView === 'wave' && activeCaseItem && (
          <div className="painterly-drawer-info-bar">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] sm:text-[11px] tracking-[0.14em] text-amber-200/75">
                <span className="text-amber-100 font-semibold">
                  {String(safeCaseIdx + 1).padStart(2, '0')} / {String(drawerItems.length).padStart(2, '0')}
                </span>
                <span>{activeCaseItem.code}</span>
                {activeCaseItem.subtitle && (
                  <span className="text-amber-100/55 truncate max-w-[200px] sm:max-w-xs">
                    {activeCaseItem.subtitle}
                  </span>
                )}
              </div>
              <h2 className="text-lg sm:text-2xl font-bold tracking-tight text-amber-50 truncate mt-0.5">
                {activeCaseItem.title}
              </h2>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => stepCase(safeCaseIdx - 1)}
                disabled={safeCaseIdx <= 0}
                className="painterly-drawer-nav-btn"
                aria-label="上一盒"
              >
                ←
              </button>
              <button
                type="button"
                onClick={() => stepCase(safeCaseIdx + 1)}
                disabled={safeCaseIdx >= drawerItems.length - 1}
                className="painterly-drawer-nav-btn"
                aria-label="下一盒"
              >
                →
              </button>
              <button
                type="button"
                onClick={() => onSelectCase(safeDrawerIdx, activeCaseItem)}
                className="painterly-open-cta"
              >
                <span>打开胶卷盒</span>
                <span aria-hidden="true">→</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 极轻量金色夕阳浮尘氛围层 */}
      {!reducedMotion && (
        <canvas ref={dustCanvasRef} className="painterly-dust-canvas" aria-hidden="true" />
      )}
    </div>
  );
}
