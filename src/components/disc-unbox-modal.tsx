'use client';
/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { api } from '@/lib/client-api';
import { addSearchHistory } from '@/lib/db';
import { copyToClipboard } from '@/lib/clipboard';
import { formatRemarks } from '@/lib/remarks';
import { resolveSource, useAppStore } from '@/lib/store';
import type { SearchResultItem, SourceConfig, VideoDetail } from '@/lib/types';
import { buildWatchUrl, cn, validateSourceUrl } from '@/lib/utils';
import type { AggregatedGroup } from './video-card';
import { OpticalDiscVisual } from './disc-drawer-stage';
import { SmartImage } from './smart-image';
import { SteelCanisterClasp } from './steel-clasp';
import { EmptyState, ErrorState, LoadingState } from './states';
import { useFocusTrap } from './use-focus-trap';
import { useToast } from './toast';
import { Icon } from './icon';

export type UnboxTarget =
  | {
      kind: 'recommend';
      title: string;
      cover?: string;
      rating?: string;
      code?: string;
      subtitle?: string;
      startOpen?: boolean;
    }
  | {
      kind: 'group';
      group: AggregatedGroup;
      initialItem?: SearchResultItem;
      code?: string;
      startOpen?: boolean;
    };

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);

function stripHtmlTags(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .trim();
}

// 装饰性声波/胶片光学轨道高度（确定性分布，零随机数保证 SSR/Hydration 稳定）
const WAVEFORM_BARS = Array.from({ length: 68 }, (_, i) => {
  const wave = Math.abs(Math.sin(i * 0.42) * 0.55 + Math.cos(i * 0.87) * 0.3 + Math.sin(i * 0.13) * 0.15);
  return Math.round(14 + wave * 82);
});

/**
 * 「模拟实物开盒」3D 胶卷/碟片盒详情弹窗（参考 DISC™ 开盒展示与物理规范）：
 * - 按实物封装结构分为：盒体托盘、内部旋转 120mm 电影碟片、绕左侧真实铰链
 *   (`transform-origin: left center`) 旋转的透明亚克力盒盖、右侧拉片与动态接触阴影；
 * - Pointer Events 拖拽拉片实时映射开合角度（0° → -156°），带机械阻尼；
 *   拖过阈值（36%）或快速左划松手后经弹簧物理自动完全打开，未过阈值则平滑合回；
 * - 触屏、鼠标拖拽、点击按钮、键盘 Space/Enter 共享同一开合状态；
 * - 开盒后完整露出片名、瑞士风档案参数表、旋转实体光碟、多源切换与「装入放映机播放」入口。
 */
export function DiscUnboxModal({
  target,
  onClose,
  onSearchAll,
}: {
  target: UnboxTarget | null;
  onClose: () => void;
  onSearchAll?: (title: string) => void;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const customAPIs = useAppStore((s) => s.customAPIs);
  const envSources = useAppStore((s) => s.envSources);
  const selectedKeys = useAppStore((s) => s.selectedKeys);
  const yellowFilter = useAppStore((s) => s.yellowFilter);
  const imageProxyMode = useAppStore((s) => s.imageProxyMode);
  const customImageProxy = useAppStore((s) => s.customImageProxy);

  const panelRef = useRef<HTMLDivElement>(null);
  useFocusTrap(Boolean(target), panelRef);

  // 开合状态（0 = 闭合，1 = 完全打开）——低频布尔状态仅跨越阈值时触发 React 更新，
  // 拖拽/弹簧每一帧全部直写 DOM refs，彻底消除 768 行弹窗的全量 React 重渲染
  const [isOpen, setIsOpen] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const [isDraggingLid, setIsDraggingLid] = useState(false);

  const lidRef = useRef<HTMLDivElement>(null);
  const lidSheenRef = useRef<HTMLDivElement>(null);
  const lidPosterRef = useRef<HTMLDivElement>(null);
  const discWrapRef = useRef<HTMLDivElement>(null);
  const shadowRef = useRef<HTMLDivElement>(null);
  const progressTextRef = useRef<HTMLSpanElement>(null);
  const waveformRef = useRef<HTMLDivElement>(null);
  const revealedRef = useRef(false);

  const progressRef = useRef(0);
  const velocityRef = useRef(0);
  const targetProgressRef = useRef(0);
  const springRafRef = useRef(0);
  const dragStateRef = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startProgress: number;
    lastX: number;
    lastTime: number;
    vx: number;
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startProgress: 0,
    lastX: 0,
    lastTime: 0,
    vx: 0,
    moved: false,
  });

  // 匹配到的点播源候选列表与当前选中条目
  const [matchedItems, setMatchedItems] = useState<SearchResultItem[]>([]);
  const [searchingSources, setSearchingSources] = useState(false);
  const [selectedItem, setSelectedItem] = useState<SearchResultItem | null>(null);
  const [detail, setDetail] = useState<VideoDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState('');
  const [reversed, setReversed] = useState(false);

  const activeSources = useMemo(() => {
    const seen = new Set<string>();
    return selectedKeys
      .map((key) => resolveSource({ customAPIs, envSources }, key))
      .filter((s): s is SourceConfig => {
        if (!s || !validateSourceUrl(s.url) || seen.has(s.key)) return false;
        seen.add(s.key);
        return true;
      });
  }, [customAPIs, envSources, selectedKeys]);

  // 将开合进度直接写入 GPU transform / opacity，零 React 重渲染
  const applyProgressToDom = useCallback((p: number) => {
    const lidAngle = -(p * 156);
    const discLift = Math.max(0, (p - 0.35) / 0.65);
    const shadowOpacity = clamp(0.62 - p * 0.42, 0.14, 0.62);

    if (lidRef.current) {
      lidRef.current.style.transform = `translateZ(14px) rotateY(${lidAngle.toFixed(2)}deg)`;
    }
    if (lidSheenRef.current) {
      lidSheenRef.current.style.opacity = (0.35 + Math.sin(p * Math.PI) * 0.45).toFixed(3);
      lidSheenRef.current.style.transform = `translate3d(${((p - 0.5) * 32).toFixed(1)}%, 0, 0)`;
    }
    // 铁皮盒盖翻开超过 90° 后隐藏外表面海报贴纸，避免盒盖内侧出现镜像倒字
    if (lidPosterRef.current) {
      lidPosterRef.current.style.opacity = p > 0.56 ? '0' : '1';
    }
    if (discWrapRef.current) {
      discWrapRef.current.style.transform = `translate3d(${(discLift * 8).toFixed(1)}px, ${(-discLift * 6).toFixed(1)}px, ${(2 + discLift * 18).toFixed(1)}px) scale(${(1 + discLift * 0.04).toFixed(3)})`;
    }
    if (shadowRef.current) {
      shadowRef.current.style.opacity = shadowOpacity.toFixed(3);
      shadowRef.current.style.transform = `translate3d(${(-p * 24).toFixed(1)}px, 14px, -24px) scaleX(${(1 + p * 0.25).toFixed(3)})`;
    }
    if (progressTextRef.current) {
      progressTextRef.current.textContent = `${Math.round(p * 100)}%`;
    }
    if (waveformRef.current) {
      waveformRef.current.style.transform = `scaleY(${(0.35 + p * 0.65).toFixed(3)})`;
    }

    const nextRevealed = p > 0.52 || (targetProgressRef.current === 1 && p > 0.48);
    if (nextRevealed !== revealedRef.current) {
      revealedRef.current = nextRevealed;
      setRevealed(nextRevealed);
    }
  }, []);

  // 弹簧驱动平滑过渡到目标开合角（松手自动补完或平滑合回）
  const animateTo = useCallback(
    (goal: 0 | 1) => {
      cancelAnimationFrame(springRafRef.current);
      targetProgressRef.current = goal;
      setIsOpen(goal === 1);

      let last = performance.now();
      const step = (now: number) => {
        const dt = clamp((now - last) / 1000, 0.001, 0.032);
        last = now;
        const k = 210;
        const d = 22;
        const force = (targetProgressRef.current - progressRef.current) * k - velocityRef.current * d;
        velocityRef.current += force * dt;
        progressRef.current = clamp(progressRef.current + velocityRef.current * dt, 0, 1);
        applyProgressToDom(progressRef.current);

        if (
          Math.abs(targetProgressRef.current - progressRef.current) < 0.002 &&
          Math.abs(velocityRef.current) < 0.01
        ) {
          progressRef.current = targetProgressRef.current;
          velocityRef.current = 0;
          applyProgressToDom(targetProgressRef.current);
          const finalRev = targetProgressRef.current === 1;
          if (revealedRef.current !== finalRev) {
            revealedRef.current = finalRev;
            setRevealed(finalRev);
          }
          return;
        }
        springRafRef.current = requestAnimationFrame(step);
      };
      springRafRef.current = requestAnimationFrame(step);
    },
    [applyProgressToDom]
  );

  const toggleLid = useCallback(() => {
    animateTo(progressRef.current >= 0.5 ? 0 : 1);
  }, [animateTo]);

  useEffect(() => () => cancelAnimationFrame(springRafRef.current), []);

  // 每次打开新碟片盒时：如果已从主舞台拉扣打开则直接呈现开盖态，否则闭合等待拖拽铁扣
  useEffect(() => {
    cancelAnimationFrame(springRafRef.current);
    const initialOpen = Boolean(target?.startOpen);
    progressRef.current = initialOpen ? 1 : 0;
    velocityRef.current = 0;
    targetProgressRef.current = initialOpen ? 1 : 0;
    revealedRef.current = initialOpen;
    setRevealed(initialOpen);
    setIsOpen(initialOpen);
    // 下一微任务写入 DOM ref，确保挂载节点已完成初始化
    const rafInit = requestAnimationFrame(() => {
      applyProgressToDom(initialOpen ? 1 : 0);
    });
    setDetail(null);
    setError('');
    setReversed(false);

    if (!target) {
      cancelAnimationFrame(rafInit);
      setMatchedItems([]);
      setSelectedItem(null);
      return;
    }

    if (target.kind === 'group') {
      const items = target.group.items;
      setMatchedItems(items);
      setSelectedItem(target.initialItem ?? items[0] ?? null);
      setSearchingSources(false);
      return () => cancelAnimationFrame(rafInit);
    }

    // 推荐片库打开：后台自动用服务端启用的片源检索匹配片源
    let cancelled = false;
    const controller = new AbortController();
    setMatchedItems([]);
    setSelectedItem(null);
    setSearchingSources(true);

    api
      .search(target.title, activeSources, yellowFilter, { signal: controller.signal })
      .then((res) => {
        if (cancelled) return;
        const list = res.list ?? [];
        setMatchedItems(list);
        setSelectedItem(list[0] ?? null);
        if (list.length === 0) {
          setError('当前后台启用的点播源暂未收录该片，可前往 /admin 启用更多片源');
        }
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError(err instanceof Error ? err.message : '检索片源失败');
      })
      .finally(() => {
        if (!cancelled) setSearchingSources(false);
      });

    return () => {
      cancelAnimationFrame(rafInit);
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target]);

  // 选中具体片源条目后自动拉取剧集与完整演职员元数据
  useEffect(() => {
    if (!selectedItem) {
      setDetail(null);
      return;
    }
    const source = resolveSource({ customAPIs, envSources }, selectedItem.sourceKey, {
      url: selectedItem.sourceUrl,
      name: selectedItem.sourceName,
    });
    if (!source) {
      setError('点播源配置不存在，请在后台管理中检查片源配置');
      return;
    }

    let cancelled = false;
    const controller = new AbortController();
    setLoadingDetail(true);
    setError('');
    api
      .detail(selectedItem.vodId, source, controller.signal)
      .then((d) => {
        if (!cancelled) setDetail(d);
      })
      .catch((err) => {
        if (cancelled || (err instanceof DOMException && err.name === 'AbortError')) return;
        setError(err instanceof Error ? err.message : '获取影片详情失败');
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedItem]);

  // 锁定背景滚动 + 键盘快捷键（Esc 关闭 / Space 或 Enter 开合盒盖）
  useEffect(() => {
    if (!target) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        toggleLid();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [target, onClose, toggleLid]);

  // Pointer Events 拖拽拉片 / 盒盖
  const onLidPointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.stopPropagation();
    cancelAnimationFrame(springRafRef.current);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* 忽略不支持捕获的环境 */
    }
    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startProgress: progressRef.current,
      lastX: e.clientX,
      lastTime: performance.now(),
      vx: 0,
      moved: false,
    };
    setIsDraggingLid(true);
  };

  const onLidPointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    const dx = e.clientX - st.startX;
    if (Math.abs(dx) > 6) st.moved = true;

    const now = performance.now();
    const dt = Math.max(8, now - st.lastTime);
    st.vx = (e.clientX - st.lastX) / dt; // px / ms（向左为负）
    st.lastX = e.clientX;
    st.lastTime = now;

    // 向左拖拽拉片打开盒盖（220px 对应完整开合行程），加入轻微实物阻尼曲线
    const raw = clamp(st.startProgress + -dx / 220, 0, 1);
    const damped = raw < 0.12 ? raw * 0.85 : raw > 0.9 ? 0.9 + (raw - 0.9) * 0.75 : raw;
    progressRef.current = clamp(damped, 0, 1);
    applyProgressToDom(progressRef.current);
  };

  const onLidPointerUp = (e: React.PointerEvent<HTMLElement>) => {
    const st = dragStateRef.current;
    if (!st.active) return;
    st.active = false;
    setIsDraggingLid(false);
    try {
      e.currentTarget.releasePointerCapture(st.pointerId);
    } catch {
      /* 忽略 */
    }

    if (!st.moved) {
      toggleLid();
      return;
    }

    // 超过 36% 阈值或快速向左甩动则自动完全打开，否则平滑合回
    const shouldOpen = st.vx < -0.35 || (st.vx <= 0.35 && progressRef.current >= 0.36);
    velocityRef.current = clamp(-st.vx * 2.2, -5, 5);
    animateTo(shouldOpen ? 1 : 0);
  };

  if (!target) return null;

  const title = target.kind === 'recommend' ? target.title : target.group.name;
  const cover =
    detail?.videoInfo?.cover ||
    selectedItem?.pic ||
    (target.kind === 'recommend' ? target.cover : target.group.pic);
  const code = target.code || 'NTV-01';
  const info = detail?.videoInfo;
  const episodes = detail ? (reversed ? [...detail.episodes].reverse() : detail.episodes) : [];

  const playEpisode = (index: number) => {
    if (!selectedItem || !detail || !detail.episodes[index]) return;
    addSearchHistory(title).catch(() => {});
    router.push(
      buildWatchUrl({
        sourceKey: selectedItem.sourceKey,
        vodId: selectedItem.vodId,
        index,
        title,
        sourceUrl: selectedItem.sourceUrl,
        pic: cover,
      })
    );
  };

  const copyLinks = async () => {
    if (!detail) return;
    const ok = await copyToClipboard(detail.episodes.join('\n'));
    if (ok) toast('播放链接已复制', 'success');
    else toast('复制失败，请检查浏览器权限', 'error');
  };

  const remarks = formatRemarks(info?.remarks || selectedItem?.remarks);
  const metaRows = [
    (info?.typeName || selectedItem?.typeName) && ['类型', info?.typeName || selectedItem?.typeName],
    (info?.year || selectedItem?.year) && ['年份', info?.year || selectedItem?.year],
    (info?.area || selectedItem?.area) && ['地区', info?.area || selectedItem?.area],
    info?.director && ['导演', info.director],
    info?.actor && ['主演', info.actor],
    selectedItem?.sourceName && ['当前片源', selectedItem.sourceName],
    remarks && ['状态', remarks],
  ].filter(Boolean) as [string, string][];

  const isCaseRevealed = revealed || isOpen;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/92 p-0 sm:p-4 overflow-y-auto animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={`${title} 模拟实物开盒详情`}
        className="unbox-modal-shell w-full max-w-4xl max-h-[96dvh] overflow-y-auto scrollbar-thin rounded-none sm:rounded-2xl outline-none"
      >
        {/* 顶栏状态条 */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10">
          <div className="flex items-center gap-2.5 font-mono text-[11px] tracking-[0.2em] text-zinc-400">
            <span className="cinema-screen-dot" />
            <span>{code}</span>
            <span className="hidden sm:inline text-zinc-600">·</span>
            <span className="hidden sm:inline">
              {isCaseRevealed ? 'CANISTER OPEN · 35MM REEL READY' : 'PULL CLASP TO UNBOX 35MM'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleLid}
              className="px-3 py-1 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 text-xs text-zinc-200 transition-colors"
            >
              {isOpen ? '合上盒盖' : '一键开盒'}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="关闭开盒界面"
            >
              <Icon name="close" className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-5 sm:px-8 py-6 sm:py-8">
          {/* 上半区：居中 3D 实物透明碟片盒（带真实左铰链盒盖 + 拖拽拉片 + 接触阴影） */}
          <div className="flex flex-col items-center">
            <div className="unbox-stage">
              {/* 盒体底盘 + 内部旋转碟片 */}
              <div className="unbox-case-assembly">
                {/* 动态接触阴影（随盒盖开合角度衰减移动，ref 直驱零重渲染） */}
                <div
                  ref={shadowRef}
                  className="unbox-contact-shadow"
                  style={{
                    opacity: 0.62,
                    transform: 'translate3d(0px, 14px, -24px) scaleX(1)',
                  }}
                  aria-hidden="true"
                />

                {/* 铁皮胶卷盒底托（Box Base：老式锈迹铁皮盒脊 + 暗金属圆槽） */}
                <div className="unbox-base is-steel-canister">
                  <div className="unbox-base-spine is-steel" aria-hidden="true">
                    <img
                      src="/scenes/film-canister-spine.jpg"
                      alt=""
                      decoding="async"
                      draggable={false}
                      className="absolute inset-0 w-full h-full object-cover opacity-85 pointer-events-none"
                    />
                    <span className="relative z-10">{title.slice(0, 6)}</span>
                  </div>
                  <div className="unbox-base-tray">
                    <div className="jewel-tray-well" aria-hidden="true" />

                    {/* 内部产品：写实 35mm 多孔锈迹金属电影胶卷盘（盒盖闭时位于盒盖后方 Z=2px，开盖后前浮旋转） */}
                    <div
                      ref={discWrapRef}
                      className="unbox-disc"
                      style={{
                        transform: 'translate3d(0px, 0px, 2px) scale(1)',
                      }}
                    >
                      <OpticalDiscVisual
                        title={title}
                        cover={cover}
                        code={code}
                        imageProxyMode={imageProxyMode}
                        customImageProxy={customImageProxy}
                        seated={!isCaseRevealed}
                        spinning={isCaseRevealed}
                        showPosterHub
                        eager
                        className="w-full h-full"
                      />
                    </div>
                  </div>
                </div>

                {/* 绕左侧真实铰链开启的写实锈迹铁皮盒盖（Z=14px 严格遮挡闭合态胶卷盘） */}
                <div
                  ref={lidRef}
                  className={cn('unbox-lid is-steel-lid', isDraggingLid && 'is-dragging')}
                  style={{
                    transform: 'translateZ(14px) rotateY(0deg)',
                  }}
                  onPointerDown={onLidPointerDown}
                  onPointerMove={onLidPointerMove}
                  onPointerUp={onLidPointerUp}
                  onPointerCancel={onLidPointerUp}
                >
                  {/* 铁皮盒盖锈迹质感贴图 + 贴覆的胶片档案海报 + 金属光泽裁切层 */}
                  <div className="unbox-lid-glass-clip" aria-hidden="true">
                    <img
                      src="/scenes/film-canister-face.jpg"
                      alt=""
                      decoding="async"
                      draggable={false}
                      className="unbox-lid-steel-tex"
                    />
                    {cover && (
                      <div ref={lidPosterRef} className="unbox-lid-poster-decal">
                        <SmartImage
                          url={cover}
                          mode={imageProxyMode}
                          customProxy={customImageProxy}
                          alt={title}
                          loading="eager"
                          className="w-full h-full object-cover"
                        />
                        <span className="film-canister-tape tl" />
                        <span className="film-canister-tape br" />
                      </div>
                    )}
                    <div
                      ref={lidSheenRef}
                      className="unbox-lid-sheen"
                      style={{
                        opacity: 0.35,
                        transform: 'translate3d(-16%, 0, 0)',
                      }}
                    />
                  </div>
                  {/* 左侧金属铰链轴扣 */}
                  <span className="unbox-hinge top" aria-hidden="true" />
                  <span className="unbox-hinge bottom" aria-hidden="true" />

                  {/* 铁皮盒盖表面工业印字 */}
                  <div className="unbox-lid-stamp" aria-hidden="true">
                    <span>35MM STEEL VAULT</span>
                    <span>{code}</span>
                  </div>

                  {/* 右侧写实锻铁铆钉搭扣（完全去塑料感，鼠标向左拖拽开盖） */}
                  <SteelCanisterClasp
                    isOpen={isCaseRevealed}
                    isDragging={isDraggingLid}
                    ariaLabel={isOpen ? '合上铁皮胶卷盒盖' : '向左拖拽铁盒扣或点击打开铁皮胶卷盒'}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        toggleLid();
                      }
                    }}
                  />
                </div>
              </div>
            </div>

            {/* 拖拽/开合进度提示条 */}
            <div className="mt-4 flex items-center gap-3 text-[11px] font-mono text-zinc-400">
              <span>{isCaseRevealed ? '铁盒已开 · 35MM 胶卷就绪' : '按住右侧铁盒扣向左拉开，或点击盒盖 / 按空格键开盒'}</span>
              <span ref={progressTextRef} className="text-[#D9F93D] tabular-nums">0%</span>
            </div>

            {/* 居中片名 + 副标 + 光学声波装饰（致敬参考图 1） */}
            <h2 className="mt-4 text-2xl sm:text-4xl font-bold text-white tracking-tight text-center">
              {title}
            </h2>
            <p className="mt-1 text-xs text-zinc-400 font-mono tracking-wider text-center">
              {[
                info?.year || selectedItem?.year,
                info?.typeName || selectedItem?.typeName || (target.kind === 'recommend' ? target.subtitle : undefined),
                selectedItem?.sourceName || (searchingSources ? '正在匹配后台片源...' : undefined),
              ]
                .filter(Boolean)
                .join(' · ') || '35MM PRIVATE SCREENING'}
            </p>

            {/* 装饰性声轨波形条（整组 scaleY GPU 缩放，零 68 节点逐帧 height 重排） */}
            <div
              ref={waveformRef}
              className="unbox-waveform mt-4"
              style={{ transform: 'scaleY(0.35)' }}
              aria-hidden="true"
            >
              {WAVEFORM_BARS.map((h, i) => (
                <span
                  key={i}
                  className="unbox-waveform-bar"
                  style={{
                    height: `${h}%`,
                    opacity: isCaseRevealed ? 0.55 : 0.22,
                  }}
                />
              ))}
            </div>
          </div>

          {/* 下半区：开盒后平滑展露的档案信息、旋转实体碟、片源切换与装片放映按钮 */}
          <div className={cn('unbox-reveal-body mt-7', isCaseRevealed && 'is-revealed')}>
            {/* 左文右表 + 旋转完整光碟（精准致敬参考图 1 排版） */}
            <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)_auto] gap-6 items-center pb-6 border-b border-white/10 min-w-0">
              <div className="space-y-4 min-w-0">
                <p className="text-sm text-zinc-300 leading-relaxed line-clamp-5 break-words">
                  {stripHtmlTags(info?.desc) ||
                    (searchingSources
                      ? '正在从放映室后台已启用的点播源中为您匹配最佳清晰度片源...'
                      : '将此碟片/胶卷盒装入放映机，即可在无广告私人影厅中即刻放映。')}
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 px-3.5 py-1.5 text-xs text-zinc-200 transition-colors"
                  >
                    ← 返回片库抽屉
                  </button>
                  {target.kind === 'recommend' && onSearchAll && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSearchAll(title);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3.5 py-1.5 text-xs text-zinc-400 hover:text-white hover:border-white/25 transition-colors"
                    >
                      查看全库匹配结果 →
                    </button>
                  )}
                </div>
              </div>

              {/* 瑞士风细线参数表 */}
              <div className="divide-y divide-white/10 text-xs min-w-0 overflow-hidden">
                {metaRows.length > 0 ? (
                  metaRows.slice(0, 6).map(([k, v]) => (
                    <div key={k} className="py-1.5 flex items-baseline justify-between gap-4 min-w-0">
                      <span className="text-zinc-500 shrink-0">{k}</span>
                      <span className="text-zinc-200 text-right truncate min-w-0" title={v}>
                        {v}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="py-2 text-zinc-500">
                    {searchingSources || loadingDetail ? '正在读取胶卷档案信息...' : '暂无额外档案参数'}
                  </div>
                )}
              </div>

              {/* 右侧独立实体旋转碟片展示 */}
              <div className="hidden md:flex items-center justify-center">
                <div className="unbox-showcase-disc">
                  <OpticalDiscVisual
                    title={title}
                    cover={cover}
                    code={code}
                    imageProxyMode={imageProxyMode}
                    customImageProxy={customImageProxy}
                    showPosterHub={false}
                    spinning={isCaseRevealed}
                    className="w-full h-full"
                  />
                </div>
              </div>
            </div>

            {/* 匹配的多个后台片源快速切换（仅选片，不暴露源管理配置） */}
            {matchedItems.length > 1 && (
              <div className="mt-5">
                <p className="text-[11px] font-mono uppercase tracking-[0.18em] text-zinc-500 mb-2">
                  可用放映拷贝 · {matchedItems.length} 个线路
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {matchedItems.slice(0, 12).map((cand) => {
                    const active =
                      selectedItem?.sourceKey === cand.sourceKey && selectedItem?.vodId === cand.vodId;
                    return (
                      <button
                        key={`${cand.sourceKey}_${cand.vodId}`}
                        type="button"
                        onClick={() => setSelectedItem(cand)}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs border transition-all',
                          active
                            ? 'bg-amber-400/20 border-amber-300/65 text-amber-100 font-medium'
                            : 'bg-white/5 border-white/10 text-zinc-400 hover:text-amber-50 hover:border-amber-200/30'
                        )}
                      >
                        {cand.sourceName}
                        {cand.remarks ? ` · ${formatRemarks(cand.remarks)}` : ''}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 剧集卷轴与「装入放映机播放」主入口 */}
            <div className="mt-6">
              {searchingSources || loadingDetail ? (
                <LoadingState label={searchingSources ? '正在从后台片源库检索拷贝...' : '正在读取剧集与播放轨道...'} />
              ) : error ? (
                <div className="space-y-3">
                  <ErrorState message={error} />
                  <div className="text-center">
                    <Link href="/admin" className="text-xs text-accent hover:underline">
                      前往 /admin 管理后台检查或启用更多片源 →
                    </Link>
                  </div>
                </div>
              ) : detail && episodes.length > 0 ? (
                <div className="space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => playEpisode(0)}
                        className="disc-project-btn"
                      >
                        <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24" aria-hidden>
                          <path d="M8 5v14l11-7z" />
                        </svg>
                        <span>装入电视放映</span>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => setReversed((v) => !v)}
                      >
                        <Icon
                          name="arrowDown"
                          className={cn('w-3.5 h-3.5 transition-transform', reversed && 'rotate-180')}
                        />
                        {reversed ? '正序' : '倒序'}
                      </button>
                      <span className="text-xs text-zinc-500 font-mono">共 {episodes.length} 卷/集</span>
                    </div>

                    <button type="button" className="btn-ghost btn-sm" onClick={copyLinks}>
                      复制直链
                    </button>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2 max-h-48 overflow-y-auto scrollbar-thin pr-1">
                    {episodes.map((_, i) => {
                      const realIndex = reversed ? detail.episodes.length - 1 - i : i;
                      return (
                        <button
                          key={realIndex}
                          type="button"
                          onClick={() => playEpisode(realIndex)}
                          className="unbox-ep-btn"
                        >
                          {String(realIndex + 1).padStart(2, '0')}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon="alert"
                  title="暂未找到可放映轨道"
                  description="该影片在当前启用的点播源中暂无可播放线路，可切换上方线路或到后台启用更多片源。"
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
