'use client';
/* eslint-disable @next/next/no-img-element */

import { memo, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import {
  OpticalDiscVisual,
  type ArchiveCaseItem,
} from '@/components/disc-drawer-stage';
import { SmartImage } from '@/components/smart-image';
import { SteelCanisterClasp } from '@/components/steel-clasp';
import { cn } from '@/lib/utils';

export interface VaultDrawerSummary {
  id: string;
  code: string;
  title: string;
  items: ArchiveCaseItem[];
}

interface ZzzFilmVaultStageProps {
  drawers: VaultDrawerSummary[];
  activeDrawerIdx: number;
  onDrawerChange: (idx: number) => void;
  items: ArchiveCaseItem[];
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
  onOpenCanister: (item: ArchiveCaseItem, startOpen?: boolean) => void;
  onBackToDrawer: () => void;
  onBackToRoom: () => void;
  imageProxyMode: 'direct' | 'proxy' | 'custom';
  customImageProxy: string;
  isActive: boolean;
}

// 绝区零式分区工业强调色（不同片库抽屉切换时背景斜条与高亮控件同步换色）
const DRAWER_ACCENTS: Array<{ main: string; glow: string; code: string }> = [
  { main: '#D9F93D', glow: 'rgba(217, 249, 61, 0.34)', code: 'VAULT-01' },
  { main: '#FACC15', glow: 'rgba(250, 204, 21, 0.34)', code: 'VAULT-02' },
  { main: '#FF6B35', glow: 'rgba(255, 107, 53, 0.36)', code: 'VAULT-03' },
  { main: '#FBBF24', glow: 'rgba(251, 191, 36, 0.34)', code: 'VAULT-04' },
  { main: '#22D3EE', glow: 'rgba(34, 211, 238, 0.32)', code: 'VAULT-05' },
  { main: '#FB7185', glow: 'rgba(251, 113, 133, 0.34)', code: 'VAULT-06' },
];

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

function extractRatingTier(badge?: string): { tier: 'S' | 'A'; score: string } {
  const m = badge?.match(/(\d+(?:\.\d+)?)/);
  if (!m) return { tier: 'S', score: badge || '35MM' };
  const val = parseFloat(m[1]);
  return { tier: val >= 7.5 ? 'S' : 'A', score: m[1] };
}

/**
 * 绝区零风格 × 写实铁皮 35mm 胶卷选片舞台：
 * - 左侧：写实锈迹铁皮胶卷盒（内置真实左铰链盒盖 + 锻铁丝搭扣），直接用鼠标向左拉开铁盒扣即可开盒观影；
 * - 右侧：满画幅斜切选片卡片网格（彻底去除卡片边缘铁皮，海报 100% 铺满）+ 荧光竖排 SELECT 轨道；
 * - 精简纯粹：无底部三段切页栏、无多余胶卷页、无“打开铁皮胶卷盒”文字按钮。
 */
export const ZzzFilmVaultStage = memo(function ZzzFilmVaultStage({
  drawers,
  activeDrawerIdx,
  onDrawerChange,
  items,
  activeIndex,
  onActiveIndexChange,
  onOpenCanister,
  onBackToDrawer,
  onBackToRoom,
  imageProxyMode,
  customImageProxy,
  isActive,
}: ZzzFilmVaultStageProps) {
  const safeIdx = items.length > 0 ? Math.min(Math.max(activeIndex, 0), items.length - 1) : 0;
  const activeItem = items[safeIdx];
  const accent = DRAWER_ACCENTS[activeDrawerIdx % DRAWER_ACCENTS.length] ?? DRAWER_ACCENTS[0];
  const activeDrawerObj = drawers[activeDrawerIdx];

  // 主铁皮盒盒盖拖拽状态（全 DOM ref 直驱 120fps，零 React 逐帧重渲染）
  const [isDraggingLid, setIsDraggingLid] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const heroLidRef = useRef<HTMLDivElement>(null);
  const heroPosterRef = useRef<HTMLDivElement>(null);
  const heroInnerReelRef = useRef<HTMLDivElement>(null);
  const heroProgressRef = useRef(0);
  const heroRafRef = useRef(0);
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    lastX: number;
    lastTime: number;
    vx: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    lastX: 0,
    lastTime: 0,
    vx: 0,
    moved: false,
  });

  const applyHeroLid = useCallback((p: number) => {
    const angle = -(p * 142);
    if (heroLidRef.current) {
      heroLidRef.current.style.transform = `translateZ(12px) rotateY(${angle.toFixed(2)}deg)`;
    }
    if (heroPosterRef.current) {
      heroPosterRef.current.style.opacity = p > 0.56 ? '0' : '1';
    }
    if (heroInnerReelRef.current) {
      const lift = Math.max(0, (p - 0.15) / 0.85);
      heroInnerReelRef.current.style.transform = `translate3d(${(lift * 12).toFixed(1)}px, 0, ${(2 + lift * 14).toFixed(1)}px) scale(${(0.96 + lift * 0.06).toFixed(3)})`;
    }
  }, []);

  const animateHeroLidTo = useCallback(
    (goal: 0 | 1, onOpened?: () => void) => {
      cancelAnimationFrame(heroRafRef.current);
      let vel = 0;
      let last = performance.now();

      const step = (now: number) => {
        const dt = clamp((now - last) / 1000, 0.001, 0.032);
        last = now;
        const force = (goal - heroProgressRef.current) * 230 - vel * 21;
        vel += force * dt;
        heroProgressRef.current = clamp(heroProgressRef.current + vel * dt, 0, 1);
        applyHeroLid(heroProgressRef.current);

        if (goal === 1 && heroProgressRef.current >= 0.78 && onOpened) {
          const cb = onOpened;
          onOpened = undefined;
          cb();
        }

        if (Math.abs(goal - heroProgressRef.current) < 0.004 && Math.abs(vel) < 0.02) {
          heroProgressRef.current = goal;
          applyHeroLid(goal);
          if (goal === 1) {
            // 弹窗打开后复位主铁盒为闭合态，方便关闭弹窗返回时再次体验拉扣
            window.setTimeout(() => {
              heroProgressRef.current = 0;
              applyHeroLid(0);
            }, 340);
          }
          return;
        }
        heroRafRef.current = requestAnimationFrame(step);
      };
      heroRafRef.current = requestAnimationFrame(step);
    },
    [applyHeroLid]
  );

  // 切换影片时复位铁盒盖
  useEffect(() => {
    cancelAnimationFrame(heroRafRef.current);
    heroProgressRef.current = 0;
    applyHeroLid(0);
    setHeroImgFailed(false);
  }, [activeItem?.id, applyHeroLid]);

  useEffect(() => () => cancelAnimationFrame(heroRafRef.current), []);

  const onHeroPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    cancelAnimationFrame(heroRafRef.current);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 忽略 */
    }
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      lastX: e.clientX,
      lastTime: performance.now(),
      vx: 0,
      moved: false,
    };
    setIsDraggingLid(true);
  };

  const onHeroPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragRef.current;
    if (!st.active) return;
    const dx = e.clientX - st.startX;
    if (Math.abs(dx) > 6) st.moved = true;
    const now = performance.now();
    const dt = Math.max(8, now - st.lastTime);
    st.vx = (e.clientX - st.lastX) / dt;
    st.lastX = e.clientX;
    st.lastTime = now;

    // 向左拉开锻铁扣（185px 对应完整开盖行程）
    const p = clamp(-dx / 185, 0, 1);
    heroProgressRef.current = p;
    applyHeroLid(p);
  };

  const triggerOpenActive = useCallback(() => {
    if (!activeItem) return;
    animateHeroLidTo(1, () => onOpenCanister(activeItem, true));
  }, [activeItem, animateHeroLidTo, onOpenCanister]);

  const onHeroPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragRef.current;
    if (!st.active) return;
    st.active = false;
    setIsDraggingLid(false);
    try {
      e.currentTarget.releasePointerCapture(st.pointerId);
    } catch {
      /* 忽略 */
    }

    if (!st.moved) {
      triggerOpenActive();
      return;
    }

    const shouldOpen = st.vx < -0.32 || heroProgressRef.current >= 0.3;
    if (shouldOpen) {
      triggerOpenActive();
    } else {
      animateHeroLidTo(0);
    }
  };

  const stepItem = (delta: number) => {
    if (items.length <= 1) return;
    onActiveIndexChange((safeIdx + delta + items.length) % items.length);
  };

  const ratingInfo = extractRatingTier(activeItem?.badge);
  const rootStyle = {
    '--zzz-accent': accent.main,
    '--zzz-accent-glow': accent.glow,
  } as CSSProperties;

  return (
    <div className="zzz-vault-root" style={rootStyle}>
      {/* 背景层：哑光碳黑点阵 + 大号斜切水印 + 绝区零倾斜工业警示条纹 */}
      <div className="zzz-vault-bg" aria-hidden="true">
        <div className="zzz-vault-watermark">
          <span>35MM FILM VAULT</span>
          <span>NOLENTV · REEL ARCHIVE</span>
        </div>
        <div className="zzz-stripe-band zzz-stripe-1">
          <span className="zzz-stripe-stencil">{accent.code}</span>
          <span className="zzz-stripe-stencil">35MM CELLULOID</span>
          <span className="zzz-stripe-stencil">ANALOG MASTER</span>
        </div>
        <div className="zzz-stripe-band zzz-stripe-2" />
        <div className="zzz-stripe-band zzz-stripe-3" />
      </div>

      {/* 顶部控制栏：左上橘红斜切返回抽屉 + 右上抽屉快切条 */}
      <header className="zzz-topbar">
        <div className="zzz-topbar-left">
          <button
            type="button"
            onClick={onBackToDrawer}
            className="zzz-back-btn"
            aria-label="返回胡桃木胶卷抽屉"
          >
            <span className="zzz-back-arrow">←</span>
            <span>返回抽屉</span>
          </button>

          <button
            type="button"
            onClick={onBackToRoom}
            className="zzz-loc-pill"
            aria-label="返回复古书房"
          >
            <span className="zzz-loc-dot" />
            <span>书房</span>
          </button>
        </div>

        <nav className="zzz-drawer-strip" aria-label="切换胶卷抽屉片库">
          {drawers.map((d, idx) => {
            const selected = idx === activeDrawerIdx;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onDrawerChange(idx)}
                className={cn('zzz-drawer-chip', selected && 'is-active')}
              >
                <span className="zzz-drawer-chip-code">{d.code}</span>
                <span className="zzz-drawer-chip-label">{d.title}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* 主体不对称双栏舞台 */}
      <div className="zzz-main-grid">
        {/* 左侧（~43%）：可鼠标直接拉扣开盖的写实 3D 锈迹铁皮胶卷盒 + 内置多孔金属胶卷盘 */}
        <section className="zzz-hero-stage" aria-label="当前选中铁皮胶卷盒">
          {activeItem ? (
            <>
              <div key={activeItem.id} className="zzz-hero-rig">
                {/* 盒后半探出的写实 35mm 多孔金属胶卷盘 */}
                <div className="zzz-hero-reel-wrap" aria-hidden="true">
                  <div className="zzz-hero-reel-orbit-ring" />
                  <OpticalDiscVisual
                    title={activeItem.title}
                    cover={activeItem.cover}
                    code={activeItem.code}
                    imageProxyMode={imageProxyMode}
                    customImageProxy={customImageProxy}
                    showPosterHub={false}
                    spinning={isActive}
                    eager
                    className="w-full h-full"
                  />
                </div>

                {/* 可直接鼠标向左拉开锻铁搭扣的 3D 铰链铁皮胶卷盒 */}
                <div className="zzz-hero-canister-3d">
                  <span className="zzz-hero-canister-tag" aria-hidden="true">
                    <span>{activeItem.code}</span>
                    <span>35MM STEEL</span>
                  </span>

                  {/* 铁盒底座 + 内嵌多孔 35mm 金属胶卷盘（向左拉扣掀开盖子时直接显露） */}
                  <div className="zzz-hero-base">
                    <div className="zzz-hero-base-spine" aria-hidden="true">
                      <img
                        src="/scenes/film-canister-spine.jpg"
                        alt=""
                        decoding="async"
                        draggable={false}
                        className="film-canister-tex"
                      />
                      <span className="film-canister-spine-ink">{activeItem.title}</span>
                    </div>
                    <div className="zzz-hero-base-cavity">
                      <div ref={heroInnerReelRef} className="zzz-hero-inner-reel">
                        <OpticalDiscVisual
                          title={activeItem.title}
                          cover={activeItem.cover}
                          code={activeItem.code}
                          imageProxyMode={imageProxyMode}
                          customImageProxy={customImageProxy}
                          showPosterHub
                          spinning={isActive}
                          eager
                          className="w-full h-full"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 左铰链锈迹铁皮盒盖 + 右侧写实锻铁丝搭扣（支持鼠标直接拖拽向左拉开！） */}
                  <div
                    ref={heroLidRef}
                    className={cn('zzz-hero-lid', isDraggingLid && 'is-dragging')}
                    style={{ transform: 'translateZ(12px) rotateY(0deg)' }}
                    onPointerDown={onHeroPointerDown}
                    onPointerMove={onHeroPointerMove}
                    onPointerUp={onHeroPointerUp}
                    onPointerCancel={onHeroPointerUp}
                  >
                    <div className="zzz-hero-lid-surface" aria-hidden="true">
                      <img
                        src="/scenes/film-canister-face.jpg"
                        alt=""
                        decoding="async"
                        draggable={false}
                        className="film-canister-tex"
                      />
                      <div ref={heroPosterRef} className="zzz-hero-lid-poster">
                        {activeItem.cover && !heroImgFailed ? (
                          <SmartImage
                            url={activeItem.cover}
                            mode={imageProxyMode}
                            customProxy={customImageProxy}
                            alt={activeItem.title}
                            loading="eager"
                            className="w-full h-full object-cover"
                            onExhausted={() => setHeroImgFailed(true)}
                          />
                        ) : (
                          <div className="film-canister-poster-fallback">
                            <span>{activeItem.title}</span>
                          </div>
                        )}
                        <span className="film-canister-tape tl" />
                        <span className="film-canister-tape br" />
                      </div>
                      <div className="film-canister-stamp">
                        <span>{activeItem.code}</span>
                        {activeItem.badge && (
                          <span className="film-canister-stamp-badge">{activeItem.badge}</span>
                        )}
                      </div>
                    </div>

                    {/* 左侧锈蚀金属铰链轴 */}
                    <span className="unbox-hinge top" aria-hidden="true" />
                    <span className="unbox-hinge bottom" aria-hidden="true" />

                    {/* 右侧写实铆钉锻铁丝盒子扣（鼠标按住向左拉开直接打开观影） */}
                    <SteelCanisterClasp
                      compact
                      isDragging={isDraggingLid}
                      ariaLabel={`向左拉开 ${activeItem.title} 铁皮盒子扣即可观看`}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          triggerOpenActive();
                        }
                      }}
                    />
                  </div>
                </div>
              </div>

              {/* 左下片名信息条（去除“打开铁皮胶卷盒”按钮，直接用铁盒扣拉开看片） */}
              <div className="zzz-hero-caption">
                <div className="zzz-hero-meta-row">
                  <span className={cn('zzz-tier-badge', ratingInfo.tier === 'S' ? 'tier-s' : 'tier-a')}>
                    {ratingInfo.tier}
                  </span>
                  <span className="zzz-meta-chip">{activeDrawerObj?.title ?? '片库'}</span>
                  <span className="zzz-meta-chip is-mono">{activeItem.code}</span>
                  {activeItem.badge && <span className="zzz-meta-score">{activeItem.badge}</span>}
                </div>

                <div className="zzz-hero-title-row">
                  <h1 className="zzz-hero-title">{activeItem.title}</h1>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => stepItem(-1)}
                      className="zzz-step-btn"
                      aria-label="上一卷胶片"
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      onClick={() => stepItem(1)}
                      className="zzz-step-btn"
                      aria-label="下一卷胶片"
                    >
                      →
                    </button>
                  </div>
                </div>

                <div className="zzz-hero-clasp-hint">
                  ← 鼠标按住右侧铁盒扣向左拉开即可观影
                </div>
              </div>
            </>
          ) : (
            <div className="text-center text-sm font-mono tracking-[0.2em] text-zinc-500">
              LOADING 35MM REELS...
            </div>
          )}
        </section>

        {/* 右侧（~57%）：满画幅斜切选片卡片网格（去除边缘铁皮条，海报完整铺满整张卡片） */}
        <section className="zzz-panel-stage" aria-label="胶卷选片列表">
          <div className="zzz-select-shell">
            <div className="zzz-slant-grid">
              {items.map((item, idx) => {
                const selected = idx === safeIdx;
                const itemTier = extractRatingTier(item.badge);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (selected) {
                        triggerOpenActive();
                      } else {
                        onActiveIndexChange(idx);
                      }
                    }}
                    className={cn('zzz-slant-card', selected && 'is-selected')}
                  >
                    <div className="zzz-slant-card-inner">
                      <div className="zzz-card-poster-wrap">
                        {item.cover ? (
                          <SmartImage
                            url={item.cover}
                            mode={imageProxyMode}
                            customProxy={customImageProxy}
                            alt={item.title}
                            loading="eager"
                            className="zzz-card-poster-img"
                          />
                        ) : (
                          <div className="zzz-card-poster-fallback">{item.title.slice(0, 2)}</div>
                        )}

                        <div className="zzz-card-top-badges">
                          <span className="zzz-card-idx">{String(idx + 1).padStart(2, '0')}</span>
                          <span
                            className={cn(
                              'zzz-card-tier',
                              itemTier.tier === 'S' ? 'tier-s' : 'tier-a'
                            )}
                          >
                            {itemTier.score}
                          </span>
                        </div>

                        <div className="zzz-card-bottom-bar">
                          <span className="zzz-card-title">{item.title}</span>
                          {selected && <span className="zzz-card-open-hint">拉扣开盒</span>}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* 绝区零标志性右侧竖排荧光 SELECT 轨道 */}
            <div className="zzz-select-rail" aria-hidden="true">
              <span className="zzz-select-rail-dot" />
              <span className="zzz-select-rail-text">SELECT</span>
              <span className="zzz-select-rail-count">
                {String(safeIdx + 1).padStart(2, '0')}/{String(items.length).padStart(2, '0')}
              </span>
            </div>
          </div>
        </section>
      </div>

      {/* 底部极简胶片齿孔计数徽章（已彻底移除 选片/胶卷/档案 三段切换条） */}
      <footer className="zzz-bottom-bar">
        <div className="zzz-filmstrip-badge">
          <span className="zzz-sprockets" aria-hidden="true" />
          <span className="zzz-filmstrip-label">影卷</span>
          <span className="zzz-filmstrip-count">
            {String(safeIdx + 1).padStart(2, '0')}/{String(items.length).padStart(2, '0')}
          </span>
        </div>
      </footer>
    </div>
  );
});
