'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client-api';
// 播放器（artplayer + hls.js）按需加载：拆出独立 chunk，不占首屏 First Load JS
const PlayerShell = dynamic(() => import('@/components/player-shell').then((m) => m.PlayerShell), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center">
      <Spinner size="lg" />
    </div>
  ),
});
import { EmptyState, LoadingState, Spinner } from '@/components/states';
import { SwitchSourceModal } from '@/components/switch-source';
import { SkipMarkPanel } from '@/components/skip-mark-panel';
import { TvScreenInsert } from '@/components/tv-screen-insert';
import {
  endingTailSeconds,
  skipMarkKey,
  validateSegment,
  withEndingTail,
  type SkipSegment,
} from '@/lib/skip-marks';
import type { PlayerSkipApi } from '@/components/player-shell';
import { useToast } from '@/components/toast';
import { enqueueDownload } from '@/components/download-manager';
import { Icon } from '@/components/icon';
import { resolveSource, useAppStore } from '@/lib/store';
import { qualityKey } from '@/lib/quality';
import {
  clearProgress,
  progressKeyOf,
  saveProgress,
  updateHistoryProgress,
  upsertHistory,
  db,
} from '@/lib/db';
import { cn, formatTime } from '@/lib/utils';

/**
 * 播放页（唯一入口，替代旧版 watch.html → player.html 跳转链）。
 * 状态全部由 URL 驱动：/watch?source=xx&id=..&index=..&title=..
 * 集数列表由服务端详情接口获取；进度与历史走 IndexedDB。
 */
export default function WatchPage() {
  return (
    <Suspense>
      <WatchContent />
    </Suspense>
  );
}

function WatchContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const store = useAppStore();
  const { toast } = useToast();

  const sourceKey = searchParams.get('source') || '';
  const vodId = searchParams.get('id') || '';
  const directUrl = searchParams.get('url') || '';
  const titleParam = searchParams.get('title') || '';
  const picParam = searchParams.get('pic') || '';
  const indexParam = parseInt(searchParams.get('index') || '0', 10) || 0;

  const [reversed, setReversed] = useState(false);
  const [switchOpen, setSwitchOpen] = useState(false);
  const [skipPanelOpen, setSkipPanelOpen] = useState(false);
  const [insertReplayNonce, setInsertReplayNonce] = useState(0);
  const [showInsert, setShowInsert] = useState(true);
  // 播放器对外暴露的精确时间读取接口（「记录当前」用），随播放器卸载置空
  const playerApiRef = useRef<PlayerSkipApi | null>(null);
  // 播放框：小屏「跳过标记」抽屉要按它的底边算剩余高度，避免压住画面
  const playerFrameRef = useRef<HTMLDivElement | null>(null);
  const [sheetMaxHeight, setSheetMaxHeight] = useState<number | undefined>(undefined);

  useEffect(() => {
    if (!skipPanelOpen) return;
    const measure = () => {
      // 桌面端抽屉贴右侧、整屏高，不受播放器位置影响
      if (window.matchMedia('(min-width: 1024px)').matches) {
        setSheetMaxHeight(undefined);
        return;
      }
      const box = playerFrameRef.current?.getBoundingClientRect();
      if (!box) {
        setSheetMaxHeight(undefined);
        return;
      }
      const viewport = window.visualViewport?.height ?? window.innerHeight;
      const room = viewport - box.bottom - 12;
      // 不超过视口 60%；矮窗下最多压到 160px，再小就没法用了
      setSheetMaxHeight(Math.round(Math.max(160, Math.min(viewport * 0.6, room))));
    };
    measure();
    // 只在打开与尺寸变化时测：跟着滚动实时改高度会让抽屉边滚边长，很晃
    window.addEventListener('resize', measure);
    window.visualViewport?.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      window.visualViewport?.removeEventListener('resize', measure);
    };
  }, [skipPanelOpen]);

  const source = resolveSource(store, sourceKey, {
    url: searchParams.get('sourceUrl') || undefined,
    detail: searchParams.get('detail') || undefined,
  });

  // 详情查询：无 id（纯直连链接分享）时跳过（播放端免授权）
  const detailQuery = useQuery({
    queryKey: ['detail', sourceKey, vodId, source?.url],
    queryFn: ({ signal }) => api.detail(vodId, source!, signal),
    enabled: Boolean(source && vodId),
    staleTime: 5 * 60_000,
  });

  const episodes = useMemo(() => detailQuery.data?.episodes ?? [], [detailQuery.data]);
  const videoTitle = titleParam || detailQuery.data?.videoInfo?.title || '未知视频';
  const coverUrl = picParam || detailQuery.data?.videoInfo?.cover || undefined;

  // 当前播放地址：优先取剧集列表中的当前集，其次直连 URL 参数
  const currentUrl = useMemo(() => {
    if (episodes.length > 0) {
      const idx = Math.min(Math.max(indexParam, 0), episodes.length - 1);
      return episodes[idx] || directUrl;
    }
    return directUrl;
  }, [episodes, indexParam, directUrl]);

  const currentIndex = useMemo(() => {
    if (episodes.length > 0) return Math.min(Math.max(indexParam, 0), episodes.length - 1);
    return indexParam;
  }, [episodes, indexParam]);

  // 跳过片段按剧名记忆：换集不变，换源到同名资源也能命中。
  // 标题缺失（直连链接）时退回 source:vodId，至少保证本源本片可用。
  const skipMarkFallback = `${sourceKey}:${vodId || currentUrl}`;
  const markKey = useMemo(
    () => skipMarkKey(videoTitle, skipMarkFallback),
    [videoTitle, skipMarkFallback]
  );
  const skipMark = store.skipMarks[markKey];
  const markedCount = skipMark?.segments.length ?? 0;

  // 中段两步态的起点：页面层持有，面板按钮与 Shift+S/E 共用同一份状态
  const [pendingStart, setPendingStart] = useState<number | null>(null);
  // 换集清空中段两步态：起点属于上一集，不能和新集的位置拼成区间
  useEffect(() => setPendingStart(null), [sourceKey, vodId, currentIndex]);

  const goEpisode = useCallback(
    (index: number) => {
      const sp = new URLSearchParams(searchParams.toString());
      sp.set('index', String(index));
      sp.set('url', episodes[index] || directUrl);
      sp.delete('position');
      router.replace(`/watch?${sp.toString()}`, { scroll: false });
    },
    [router, searchParams, episodes, directUrl]
  );

  // 进度恢复优先级：URL position 参数 > IndexedDB 记录
  const getRestorePosition = useCallback(async () => {
    const urlPos = parseInt(searchParams.get('position') || '0', 10) || 0;
    if (urlPos > 0) return urlPos;
    if (!vodId) return 0;
    const entry = await db.progress.get(progressKeyOf(sourceKey, vodId, currentIndex));
    return entry?.position ?? 0;
  }, [searchParams, sourceKey, vodId, currentIndex]);

  // 写入观看历史（进入页面即记录，进度后续增量更新）
  useEffect(() => {
    if (!sourceKey || !currentUrl) return;
    const timer = setTimeout(() => {
      upsertHistory({
        sourceKey,
        sourceUrl: source?.url,
        vodId: vodId || currentUrl,
        title: videoTitle,
        pic: detailQuery.data?.videoInfo?.cover,
        episodeIndex: currentIndex,
        totalEpisodes: episodes.length,
        playbackPosition: 0,
        duration: 0,
        timestamp: Date.now(),
      }).catch(() => {});
    }, 2000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceKey, vodId, currentIndex, videoTitle, currentUrl]);

  // 播放中与暂停时的进度落盘逻辑一致，共用同一回调
  const handleProgress = useCallback(
    (position: number, duration: number) => {
      if (vodId) {
        saveProgress(sourceKey, vodId, currentIndex, position, duration).catch(() => {});
        updateHistoryProgress(sourceKey, vodId || currentUrl, position, duration).catch(() => {});
      }
    },
    [sourceKey, vodId, currentIndex, currentUrl]
  );

  // 自动连播的 800ms 延迟切集要在卸载时取消，避免离开页面后跳转
  const autoNextTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (autoNextTimer.current) clearTimeout(autoNextTimer.current);
  }, []);

  const handleEnded = useCallback(() => {
    if (vodId) clearProgress(sourceKey, vodId, currentIndex).catch(() => {});
    if (store.autoplayNext && currentIndex < episodes.length - 1) {
      autoNextTimer.current = setTimeout(() => goEpisode(currentIndex + 1), 800);
    }
  }, [store.autoplayNext, currentIndex, episodes.length, goEpisode, sourceKey, vodId]);

  // 快捷键（Shift+I/O/S/E）记录片段：校验后写入
  const handleRecordSegment = useCallback(
    (raw: SkipSegment) => {
      const duration = playerApiRef.current?.getDuration() ?? 0;
      const existing = useAppStore.getState().skipMarks[markKey]?.segments ?? [];
      // 与面板同一套规则：片尾写入前先换算成「距结尾多长」，跨集才能各自倒算起点
      const segment = withEndingTail(raw, duration);
      const error = validateSegment(segment, duration, existing);
      if (error) {
        toast(error, 'error');
        return;
      }
      useAppStore.getState().setSkipMark(markKey, [...existing, segment]);
      const label =
        segment.type === 'opening' ? '片头结束' : segment.type === 'ending' ? '片尾开始' : '中段片段';
      const tail = endingTailSeconds(segment);
      // 中段命中时的表现取决于全局「自动跳过片段」，记完就说清楚，避免"标了却没反应"
      const hint =
        segment.type === 'middle'
          ? useAppStore.getState().autoSkipSegments
            ? '，命中时将自动跳过'
            : '，命中时显示跳过按钮'
          : segment.type === 'ending' && tail !== null
            ? `，最后 ${formatTime(tail)} 会被跳过（各集按本集时长倒算起点）`
            : '';
      toast(`已记录${label}${hint}`, 'success');
    },
    [markKey, toast]
  );

  // Alt+←/→ 集数切换快捷键
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (!e.altKey) return;
      if (e.key === 'ArrowLeft' && currentIndex > 0) {
        e.preventDefault();
        goEpisode(currentIndex - 1);
      } else if (e.key === 'ArrowRight' && currentIndex < episodes.length - 1) {
        e.preventDefault();
        goEpisode(currentIndex + 1);
      }
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [currentIndex, episodes.length, goEpisode]);

  useEffect(() => {
    setShowInsert(true);
  }, [sourceKey, vodId, directUrl, insertReplayNonce]);

  const orderedEpisodes = reversed ? [...episodes].map((_, i) => episodes.length - 1 - i) : episodes.map((_, i) => i);

  if (!source) {
    return (
      <div className="retro-watch-page min-h-screen flex items-center justify-center px-4">
        <div className="retro-watch-backdrop" aria-hidden="true" />
        <div className="retro-watch-grain" aria-hidden="true" />
        <div className="relative z-10 text-center max-w-md retro-tuner-deck p-6">
          <span className="retro-tuner-rivet tl" aria-hidden="true" />
          <span className="retro-tuner-rivet tr" aria-hidden="true" />
          <span className="retro-tuner-rivet bl" aria-hidden="true" />
          <span className="retro-tuner-rivet br" aria-hidden="true" />
          <h1 className="text-amber-50 font-semibold mb-2">点播源未启用或已失效</h1>
          <p className="text-sm text-amber-100/65 mb-5">
            该影片来自点播源「{sourceKey}」，请前往后台管理启用对应片源或返回片库重新抽片。
          </p>
          <div className="flex items-center justify-center gap-2">
            <Link href="/" className="retro-btn is-primary">返回观影台</Link>
            <Link href="/admin" className="retro-btn">片源管理后台</Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="retro-watch-page min-h-screen flex flex-col">
      {/* 全屏贴近复古电视机并穿入屏幕的 120fps rAF 过场 */}
      {showInsert && (
        <TvScreenInsert
          title={videoTitle}
          cover={coverUrl}
          episodeLabel={episodes.length > 0 ? `CH ${String(currentIndex + 1).padStart(2, '0')}` : '35MM'}
          replayKey={`${sourceKey}:${vodId || directUrl}:${insertReplayNonce}`}
          onComplete={() => setShowInsert(false)}
        />
      )}

      {/* 贴近复古书房电视区域的暖调暗景背景与微颗粒 */}
      <div className="retro-watch-backdrop" aria-hidden="true" />
      <div className="retro-watch-grain" aria-hidden="true" />

      {/* 极简复古胡桃木/黄铜顶部操控条 */}
      <header className="relative z-10 max-w-7xl w-full mx-auto px-4 pt-4 pb-2 flex flex-wrap items-center gap-2">
        <Link href="/" className="retro-btn flex items-center gap-1.5">
          <span>← 返回</span>
        </Link>
        <div className="min-w-0 flex items-center gap-2 px-2">
          <span className="retro-pilot-lamp shrink-0" aria-hidden="true" />
          <h1 className="text-sm sm:text-[15px] font-semibold text-amber-50 truncate max-w-[220px] sm:max-w-md tracking-wide">
            {videoTitle}
          </h1>
          <span className="hidden sm:inline font-mono text-[10px] tracking-[0.18em] text-amber-200/70 shrink-0 uppercase">
            {source.name}
            {episodes.length > 0 && ` · REEL ${String(currentIndex + 1).padStart(2, '0')}/${String(episodes.length).padStart(2, '0')}`}
          </span>
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-1.5 shrink-0">
          <button
            type="button"
            className="retro-btn"
            onClick={() => {
              setInsertReplayNonce((n) => n + 1);
              setShowInsert(true);
            }}
          >
            重播入屏
          </button>
          <button
            type="button"
            className="retro-btn"
            onClick={() => setSwitchOpen(true)}
          >
            切换线路
          </button>
          <button
            type="button"
            className="retro-btn"
            onClick={() => {
              if (!currentUrl) return;
              enqueueDownload({
                url: currentUrl,
                title: `${videoTitle}${episodes.length > 1 ? ` 第${currentIndex + 1}集` : ''}`,
                format: 'MP4',
              });
            }}
          >
            下载本集
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 max-w-7xl w-full mx-auto px-4 pb-8 pt-2">
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_286px] gap-5 items-start">
          {/* 1970s 油润胡桃木复古 CRT 电视机框（无 transform，确保 ArtPlayer 全屏正常） */}
          <div className="min-w-0">
            <div className="retro-tv-cabinet">
              <div className="retro-tv-bezel">
                <div ref={playerFrameRef} className="relative aspect-video bg-[#080605] rounded-[12px] overflow-hidden">
                  {currentUrl ? (
                    <PlayerShell
                      url={currentUrl}
                      title={videoTitle}
                      adFilter={store.adFilter}
                      autoplayNext={store.autoplayNext}
                      skipMark={skipMark}
                      autoSkipSegments={store.autoSkipSegments}
                      volumeBoost={store.volumeBoost}
                      miniProgressBar={store.miniProgressBar}
                      pendingStart={pendingStart}
                      onPendingStart={setPendingStart}
                      onPlayerApi={(api) => { playerApiRef.current = api; }}
                      onRecordSegment={handleRecordSegment}
                      episodeKey={`${sourceKey}:${vodId}:${currentIndex}`}
                      nextUrl={currentIndex + 1 < episodes.length ? episodes[currentIndex + 1] : undefined}
                      nextEpisodeKey={currentIndex + 1 < episodes.length ? `${sourceKey}:${vodId}:${currentIndex + 1}` : undefined}
                      getRestorePosition={getRestorePosition}
                      onTimeUpdate={handleProgress}
                      onPause={handleProgress}
                      onEnded={handleEnded}
                      hasPrevEpisode={currentIndex > 0}
                      hasNextEpisode={episodes.length > 0 && currentIndex < episodes.length - 1}
                      onPrevEpisode={() => goEpisode(currentIndex - 1)}
                      onNextEpisode={() => goEpisode(currentIndex + 1)}
                      onQuality={(height) => {
                        if (!sourceKey || !vodId) return;
                        useAppStore.getState().setQuality({
                          [qualityKey(sourceKey, vodId)]: { height, from: 'play', timestamp: Date.now() },
                        });
                      }}
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-[#0c0907]">
                      {detailQuery.isLoading ? (
                        <Spinner size="lg" />
                      ) : (
                        <p className="text-amber-100/60 text-sm font-mono tracking-wider">
                          {detailQuery.isError ? '信号中断，请切换线路' : '暂无可用信号'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 电视下沿木质/黄铜实体操控面板 */}
              <div className="retro-tv-chin">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.2em] text-amber-200/85 shrink-0">
                    <span className="retro-pilot-lamp" aria-hidden="true" />
                    ON AIR
                  </span>
                  <span className="retro-brass-plate hidden sm:inline-flex">
                    NOLENTV · MARK IV
                  </span>
                  <span className="retro-speaker-grille hidden md:block" aria-hidden="true" />
                </div>

                <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    className="retro-btn"
                    disabled={currentIndex <= 0}
                    onClick={() => goEpisode(currentIndex - 1)}
                  >
                    上一集
                  </button>
                  <button
                    type="button"
                    className="retro-btn"
                    disabled={episodes.length === 0 || currentIndex >= episodes.length - 1}
                    onClick={() => goEpisode(currentIndex + 1)}
                  >
                    下一集
                  </button>
                  <button
                    type="button"
                    className={cn('retro-btn', skipPanelOpen && 'is-primary')}
                    aria-expanded={skipPanelOpen}
                    aria-haspopup="dialog"
                    onClick={() => setSkipPanelOpen((v) => !v)}
                    title={
                      markedCount > 0
                        ? `本剧已标记 ${markedCount} 段${skipMark?.enabled === false ? '（本剧跳过已关闭）' : ''}`
                        : '标记片头 / 中段 / 片尾，供本剧各集自动跳过'
                    }
                  >
                    跳过标记{markedCount > 0 ? ` (${markedCount})` : ''}
                    {markedCount > 0 && skipMark?.enabled !== false && (
                      <span className="ml-1.5 inline-block size-1.5 rounded-full bg-amber-300 shadow-[0_0_6px_rgba(251,191,36,0.9)]" aria-hidden />
                    )}
                  </button>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={store.autoplayNext}
                    onClick={() => store.updateSettings({ autoplayNext: !store.autoplayNext })}
                    className={cn('retro-led-toggle', store.autoplayNext && 'is-on')}
                  >
                    <span className="retro-led-dot" aria-hidden="true" />
                    <span>自动连播</span>
                  </button>
                </div>
              </div>
            </div>

            <SkipMarkPanel
              open={skipPanelOpen}
              onClose={() => setSkipPanelOpen(false)}
              markKey={markKey}
              pendingStart={pendingStart}
              onPendingStart={setPendingStart}
              mobileMaxHeight={sheetMaxHeight}
              getPlayerClock={() => {
                const api = playerApiRef.current;
                if (!api) return null;
                return {
                  currentTime: api.getCurrentTime(),
                  duration: api.getDuration(),
                  seek: (s) => api.seek(s),
                  pause: () => api.pause(),
                  isPaused: () => api.isPaused(),
                };
              }}
            />
          </div>

          {/* 右侧 1970s Hi-Fi 频道调谐器 / 机械按键选集面板 */}
          <aside className="retro-tuner-deck p-4 h-fit">
            <span className="retro-tuner-rivet tl" aria-hidden="true" />
            <span className="retro-tuner-rivet tr" aria-hidden="true" />
            <span className="retro-tuner-rivet bl" aria-hidden="true" />
            <span className="retro-tuner-rivet br" aria-hidden="true" />

            <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-amber-200/15">
              <div className="min-w-0">
                <div className="font-mono text-[9.5px] tracking-[0.22em] text-amber-300/75 uppercase">
                  CH TUNER{episodes.length > 0 && ` · ${String(episodes.length).padStart(2, '0')}`}
                </div>
                <h2 className="text-sm font-semibold text-amber-50 mt-0.5">剧集调谐</h2>
              </div>
              {episodes.length > 1 && (
                <button
                  type="button"
                  className="retro-btn !py-1 !px-2.5 !text-[11px] shrink-0"
                  onClick={() => setReversed((v) => !v)}
                  aria-label={reversed ? '切换为正序排列' : '切换为倒序排列'}
                >
                  <Icon
                    name="arrowDown"
                    className={cn('w-3 h-3 transition-transform', reversed && 'rotate-180')}
                  />
                  {reversed ? '正序' : '倒序'}
                </button>
              )}
            </div>

            {episodes.length === 0 ? (
              detailQuery.isLoading ? (
                <LoadingState />
              ) : (
                <EmptyState variant="plain" title={detailQuery.isError ? '获取剧集失败' : '暂无剧集信息'} />
              )
            ) : (
              <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-4 gap-2 max-h-[62vh] overflow-y-auto scrollbar-thin pr-1">
                {orderedEpisodes.map((realIndex) => (
                  <EpisodeButton
                    key={realIndex}
                    index={realIndex}
                    active={realIndex === currentIndex}
                    onClick={() => goEpisode(realIndex)}
                  />
                ))}
              </div>
            )}

            <p className="hidden md:block font-mono text-[9.5px] tracking-[0.06em] text-amber-100/40 mt-4 pt-3 border-t border-amber-200/10 leading-relaxed">
              SPACE 播停 · ←/→ ±5s · ↑/↓ 音量 · F 全屏 · ALT+←/→ 切集
            </p>
          </aside>
        </div>
      </main>

      {switchOpen && (
        <SwitchSourceModal
          currentTitle={videoTitle}
          currentSourceKey={sourceKey}
          currentVodId={vodId}
          currentIndex={currentIndex}
          onClose={() => setSwitchOpen(false)}
        />
      )}
    </div>
  );
}

/** 复古胶木机械按键选集按钮（当前集呈暖琥珀辉光管背光） */
function EpisodeButton({ index, active, onClick }: { index: number; active: boolean; onClick: () => void }) {
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  return (
    <button
      ref={ref}
      type="button"
      className={cn('retro-ch-key', active && 'is-active')}
      onClick={onClick}
    >
      {String(index + 1).padStart(2, '0')}
    </button>
  );
}
