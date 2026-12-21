'use client';
/* eslint-disable @next/next/no-img-element */

import { memo, useMemo, useState, type CSSProperties } from 'react';
import {
  JewelCaseVisual,
  OpticalDiscVisual,
  type ArchiveCaseItem,
} from '@/components/disc-drawer-stage';
import { SmartImage } from '@/components/smart-image';
import { cn } from '@/lib/utils';

export interface VaultDrawerSummary {
  id: string;
  code: string;
  title: string;
  items: ArchiveCaseItem[];
}

export type VaultTab = 'select' | 'reel' | 'dossier';

interface ZzzFilmVaultStageProps {
  drawers: VaultDrawerSummary[];
  activeDrawerIdx: number;
  onDrawerChange: (idx: number) => void;
  items: ArchiveCaseItem[];
  activeIndex: number;
  onActiveIndexChange: (idx: number) => void;
  onOpenCanister: (item: ArchiveCaseItem) => void;
  onBackToDrawer: () => void;
  onBackToRoom: () => void;
  imageProxyMode: 'direct' | 'proxy' | 'custom';
  customImageProxy: string;
  isActive: boolean;
}

// 绝区零式分区工业强调色（不同片库抽屉切换时背景斜条与高亮控件同步换色）
const DRAWER_ACCENTS: Array<{ main: string; glow: string; tag: string; code: string }> = [
  { main: '#D9F93D', glow: 'rgba(217, 249, 61, 0.34)', tag: 'FEATURE · 35MM', code: 'VAULT-01' },
  { main: '#FACC15', glow: 'rgba(250, 204, 21, 0.34)', tag: 'SERIES · REEL', code: 'VAULT-02' },
  { main: '#FF6B35', glow: 'rgba(255, 107, 53, 0.36)', tag: 'HOT · MASTER', code: 'VAULT-03' },
  { main: '#FBBF24', glow: 'rgba(251, 191, 36, 0.34)', tag: 'CLASSIC · ARCHIVE', code: 'VAULT-04' },
  { main: '#22D3EE', glow: 'rgba(34, 211, 238, 0.32)', tag: 'SCI-FI · LAB', code: 'VAULT-05' },
  { main: '#FB7185', glow: 'rgba(251, 113, 133, 0.34)', tag: 'ANIME · FRAME', code: 'VAULT-06' },
];

// 绝区零「装备」页标志性六角环绕坐标（百分比定位，围绕中央放映机镜头核心）
const HEX_ORBIT_SLOTS: Array<{ left: string; top: string; num: string }> = [
  { left: '24%', top: '16%', num: '01' },
  { left: '76%', top: '16%', num: '02' },
  { left: '10%', top: '50%', num: '03' },
  { left: '90%', top: '50%', num: '04' },
  { left: '24%', top: '84%', num: '05' },
  { left: '76%', top: '84%', num: '06' },
];

function extractRatingTier(badge?: string): { tier: 'S' | 'A'; score: string } {
  const m = badge?.match(/(\d+(?:\.\d+)?)/);
  if (!m) return { tier: 'S', score: badge || '35MM' };
  const val = parseFloat(m[1]);
  return { tier: val >= 7.5 ? 'S' : 'A', score: m[1] };
}

/**
 * 绝区零风格 × 写实/厚涂 35mm 铁皮胶卷选片舞台（零 mix-blend-mode、零 backdrop-filter、纯 GPU 切镜）：
 * - 哑光碳黑工业底 + 大号斜切工业警告条纹与水印；
 * - 左侧：写实锈迹铁皮胶卷盒（竖排手写黑字盒脊 + 海报压纹铁盒面）+ 盒后半探出的旋转多孔金属 35mm 胶片卷盘；
 * - 右侧：支持三态切换——「选片」平行四边形胶卷卡片网格 + 竖排荧光黄 SELECT 轨道 /
 *         「胶卷」绝区零六盘环绕胶卷转盘 + 中央镜头核心 / 「档案」工业参数面板；
 * - 左上角绝区零标志性橘红斜切返回键 + 底部三段胶囊切换条 + 胶片齿孔「影卷」徽章。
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
  const [tab, setTab] = useState<VaultTab>('select');
  const [reelPage, setReelPage] = useState<0 | 1>(0);
  const [centerImgFailed, setCenterImgFailed] = useState(false);

  const safeIdx = items.length > 0 ? Math.min(Math.max(activeIndex, 0), items.length - 1) : 0;
  const activeItem = items[safeIdx];
  const accent = DRAWER_ACCENTS[activeDrawerIdx % DRAWER_ACCENTS.length] ?? DRAWER_ACCENTS[0];
  const activeDrawerObj = drawers[activeDrawerIdx];

  // 六角转盘分组（每页 6 卷，支持 01–06 / 07–12 瞬切）
  const hasSecondPage = items.length > 6;
  const effectivePage: 0 | 1 = hasSecondPage ? reelPage : 0;
  const orbitItems = useMemo(() => {
    const start = effectivePage * 6;
    return items.slice(start, start + 6).map((item, offset) => ({
      item,
      realIndex: start + offset,
      slot: HEX_ORBIT_SLOTS[offset],
    }));
  }, [items, effectivePage]);

  const stepItem = (delta: number) => {
    if (items.length <= 1) return;
    const next = (safeIdx + delta + items.length) % items.length;
    onActiveIndexChange(next);
    if (next >= 6 && hasSecondPage) setReelPage(1);
    else if (next < 6) setReelPage(0);
  };

  const ratingInfo = extractRatingTier(activeItem?.badge);
  const rootStyle = {
    '--zzz-accent': accent.main,
    '--zzz-accent-glow': accent.glow,
  } as CSSProperties;

  return (
    <div className="zzz-vault-root" style={rootStyle}>
      {/* 背景层：哑光碳黑点阵 + 大号斜切水印 + 绝区零标志性倾斜工业警示条纹 */}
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

      {/* 顶部控制栏：左上角橘红斜切返回键 + 右上方抽屉快切条（预留右上角全局图标空间） */}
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
                onClick={() => {
                  onDrawerChange(idx);
                  setReelPage(0);
                }}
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
        {/* 左侧（~45%）：写实锈迹铁皮胶卷盒 + 半探出旋转 35mm 多孔金属胶片卷盘 */}
        <section className="zzz-hero-stage" aria-label="当前选中胶卷展示">
          {activeItem ? (
            <>
              <div
                key={`${activeItem.id}-${tab}`}
                className={cn('zzz-hero-rig', tab === 'reel' && 'is-reel-focus')}
              >
                {/* 盒后半探出的写实 35mm 多孔金属胶卷盘（持续慢转，完整露出 6+6 金属圆孔与黑胶卷） */}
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

                {/* 前景写实锈迹铁皮电影胶卷盒（可点击直接开盒） */}
                <button
                  type="button"
                  onClick={() => onOpenCanister(activeItem)}
                  className="zzz-hero-canister-btn"
                  aria-label={`打开 ${activeItem.title} 铁皮胶卷盒`}
                >
                  <JewelCaseVisual
                    item={activeItem}
                    imageProxyMode={imageProxyMode}
                    customImageProxy={customImageProxy}
                    active
                    eager
                  />
                  <span className="zzz-hero-canister-tag">
                    <span>{activeItem.code}</span>
                    <span>35MM STEEL</span>
                  </span>
                </button>
              </div>

              {/* 左下片名 + ZZZ S/A 评级徽章 + 一键开盒放映主按钮 */}
              <div className="zzz-hero-caption">
                <div className="zzz-hero-meta-row">
                  <span className={cn('zzz-tier-badge', ratingInfo.tier === 'S' ? 'tier-s' : 'tier-a')}>
                    {ratingInfo.tier}
                  </span>
                  <span className="zzz-meta-chip">{activeDrawerObj?.title ?? '片库'}</span>
                  <span className="zzz-meta-chip is-mono">{activeItem.code}</span>
                  {activeItem.badge && <span className="zzz-meta-score">{activeItem.badge}</span>}
                </div>

                <h1 className="zzz-hero-title">{activeItem.title}</h1>

                <div className="zzz-hero-actions">
                  <button
                    type="button"
                    onClick={() => onOpenCanister(activeItem)}
                    className="zzz-primary-cta"
                  >
                    <span className="zzz-primary-cta-inner">
                      <span>打开铁皮胶卷盒</span>
                      <span className="zzz-primary-cta-arrow">▶</span>
                    </span>
                  </button>

                  <div className="flex items-center gap-1.5">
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
              </div>
            </>
          ) : (
            <div className="text-center text-sm font-mono tracking-[0.2em] text-zinc-500">
              LOADING 35MM REELS...
            </div>
          )}
        </section>

        {/* 右侧（~55%）：绝区零三态交互面板（选片斜切网格 / 六角环绕胶卷转盘 / 胶片档案） */}
        <section className="zzz-panel-stage" aria-label="胶卷选片控制区">
          {tab === 'select' && (
            <div className="zzz-select-shell">
              <div className="zzz-slant-grid scrollbar-thin">
                {items.map((item, idx) => {
                  const selected = idx === safeIdx;
                  const itemTier = extractRatingTier(item.badge);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (selected) {
                          onOpenCanister(item);
                        } else {
                          onActiveIndexChange(idx);
                          setCenterImgFailed(false);
                        }
                      }}
                      className={cn('zzz-slant-card', selected && 'is-selected')}
                    >
                      <div className="zzz-slant-card-inner">
                        {/* 左侧微型锈迹铁皮盒脊边条 */}
                        <div className="zzz-card-mini-spine" aria-hidden="true">
                          <img
                            src="/scenes/film-canister-spine.jpg"
                            alt=""
                            loading="lazy"
                            decoding="async"
                            draggable={false}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        {/* 海报厚涂感暗角图 */}
                        <div className="zzz-card-poster-wrap">
                          {item.cover ? (
                            <SmartImage
                              url={item.cover}
                              mode={imageProxyMode}
                              customProxy={customImageProxy}
                              alt={item.title}
                              loading={idx < 8 ? 'eager' : 'lazy'}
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
                            {selected && <span className="zzz-card-open-hint">再点开盒 ▶</span>}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* 绝区零标志性右侧竖排高饱和荧光 SELECT 轨道 */}
              <div className="zzz-select-rail" aria-hidden="true">
                <span className="zzz-select-rail-dot" />
                <span className="zzz-select-rail-text">SELECT</span>
                <span className="zzz-select-rail-count">
                  {String(safeIdx + 1).padStart(2, '0')}/{String(items.length).padStart(2, '0')}
                </span>
              </div>
            </div>
          )}

          {tab === 'reel' && (
            <div className="zzz-turntable-shell">
              <div className="zzz-turntable-header">
                <span className="zzz-turntable-label">
                  35MM DRIVE REEL BAY · {effectivePage === 0 ? 'SIDE A (01–06)' : 'SIDE B (07–12)'}
                </span>
                {hasSecondPage && (
                  <div className="zzz-page-pills">
                    <button
                      type="button"
                      onClick={() => setReelPage(0)}
                      className={cn('zzz-page-pill', effectivePage === 0 && 'is-active')}
                    >
                      A 盘 01-06
                    </button>
                    <button
                      type="button"
                      onClick={() => setReelPage(1)}
                      className={cn('zzz-page-pill', effectivePage === 1 && 'is-active')}
                    >
                      B 盘 07-12
                    </button>
                  </div>
                )}
              </div>

              {/* 绝区零六角环绕转盘：6 枚多孔金属胶卷盘环绕中央放映机镜头核心 */}
              <div className="zzz-hex-turntable">
                <div className="zzz-hex-ring-bg" aria-hidden="true" />
                <div className="zzz-hex-spokes" aria-hidden="true" />

                {/* 中央大尺寸放映机镜头核心（点击直接开盒放映） */}
                {activeItem && (
                  <button
                    type="button"
                    onClick={() => onOpenCanister(activeItem)}
                    className="zzz-hex-core"
                    aria-label={`打开 ${activeItem.title} 铁皮胶卷盒`}
                  >
                    <div className="zzz-hex-core-lens">
                      {activeItem.cover && !centerImgFailed ? (
                        <SmartImage
                          key={activeItem.id}
                          url={activeItem.cover}
                          mode={imageProxyMode}
                          customProxy={customImageProxy}
                          alt={activeItem.title}
                          loading="eager"
                          className="w-full h-full object-cover"
                          onExhausted={() => setCenterImgFailed(true)}
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-zinc-900 text-zinc-200 font-bold text-sm px-2 text-center">
                          {activeItem.title}
                        </div>
                      )}
                      <div className="zzz-hex-core-vignette" aria-hidden="true" />
                    </div>
                    <span className="zzz-hex-core-pill">
                      <span className="zzz-hex-core-dot" />
                      {activeItem.code} · 点击开盒
                    </span>
                  </button>
                )}

                {/* 6 枚环绕写实多孔金属 35mm 胶卷盘 */}
                {orbitItems.map(({ item, realIndex, slot }) => {
                  const selected = realIndex === safeIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      style={{ left: slot.left, top: slot.top }}
                      onClick={() => {
                        if (selected) {
                          onOpenCanister(item);
                        } else {
                          onActiveIndexChange(realIndex);
                          setCenterImgFailed(false);
                        }
                      }}
                      className={cn('zzz-orbit-slot', selected && 'is-selected')}
                      aria-label={`${item.title}${selected ? '，点击开盒' : '，切换至此卷胶片'}`}
                    >
                      <div className="zzz-orbit-reel-frame">
                        <OpticalDiscVisual
                          title={item.title}
                          cover={item.cover}
                          code={item.code}
                          imageProxyMode={imageProxyMode}
                          customImageProxy={customImageProxy}
                          showPosterHub
                          spinning={selected && isActive}
                          eager
                          className="w-full h-full"
                        />
                      </div>
                      <span className="zzz-orbit-pill">
                        <span className="zzz-orbit-num">{String(realIndex + 1).padStart(2, '0')}</span>
                        <span className="zzz-orbit-name">{item.title}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'dossier' && activeItem && (
            <div className="zzz-dossier-card">
              <div className="zzz-dossier-head">
                <div>
                  <div className="zzz-dossier-kicker">{accent.tag} · ARCHIVE DOSSIER</div>
                  <h2 className="zzz-dossier-title">{activeItem.title}</h2>
                </div>
                <div className="zzz-dossier-emblem" aria-hidden="true">
                  <span>35</span>
                  <small>MM</small>
                </div>
              </div>

              <div className="zzz-dossier-table">
                <div className="zzz-dossier-row">
                  <span>所属抽屉</span>
                  <strong>
                    {activeDrawerObj?.code} · {activeDrawerObj?.title}
                  </strong>
                </div>
                <div className="zzz-dossier-row">
                  <span>胶卷编号</span>
                  <strong className="font-mono">{activeItem.code}</strong>
                </div>
                <div className="zzz-dossier-row">
                  <span>档案评分</span>
                  <strong className="text-[var(--zzz-accent)]">{activeItem.badge || '精选拷贝'}</strong>
                </div>
                <div className="zzz-dossier-row">
                  <span>物理介质</span>
                  <strong>35MM 铁皮锈迹胶卷盒 + 多孔金属卷盘</strong>
                </div>
                <div className="zzz-dossier-row">
                  <span>片单备注</span>
                  <strong>{activeItem.subtitle || 'PRIVATE SCREENING PRINT'}</strong>
                </div>
                <div className="zzz-dossier-row">
                  <span>放映权限</span>
                  <strong>免登录直放 · 后台片源自动匹配</strong>
                </div>
              </div>

              <div className="zzz-dossier-footer">
                <button
                  type="button"
                  onClick={() => onOpenCanister(activeItem)}
                  className="zzz-primary-cta w-full justify-center"
                >
                  <span className="zzz-primary-cta-inner">
                    <span>打开铁皮胶卷盒 · 挑选线路装入电视</span>
                    <span className="zzz-primary-cta-arrow">▶</span>
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* 底部标志性绝区零控制栏：左下「影卷」电影胶片齿孔徽章 + 右下三段倾斜胶囊切换条 */}
      <footer className="zzz-bottom-bar">
        <div className="zzz-filmstrip-badge">
          <span className="zzz-sprockets" aria-hidden="true" />
          <span className="zzz-filmstrip-label">影卷</span>
          <span className="zzz-filmstrip-count">
            {String(safeIdx + 1).padStart(2, '0')}/{String(items.length).padStart(2, '0')}
          </span>
        </div>

        <div className="zzz-tab-dock" role="tablist" aria-label="选片视图切换">
          {(
            [
              { id: 'select', label: '选片' },
              { id: 'reel', label: '胶卷' },
              { id: 'dossier', label: '档案' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn('zzz-tab-btn', tab === t.id && 'is-active')}
            >
              <span>{t.label}</span>
            </button>
          ))}
        </div>
      </footer>
    </div>
  );
});
