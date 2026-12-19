'use client';

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import type { CameraStation, RoomDrawerData } from '@/components/three/projector-room-3d';
import type { ArchiveCaseItem } from '@/components/disc-drawer-stage';
import { DiscUnboxModal, type UnboxTarget } from '@/components/disc-unbox-modal';
import { HistoryPanel } from '@/components/history-panel';
import { aggregateResults } from '@/components/video-card';
import { Icon } from '@/components/icon';
import { useToast } from '@/components/toast';
import { api } from '@/lib/client-api';
import { isInDisabledSubscription, isSourceDisabled, resolveSource, useAppStore } from '@/lib/store';
import type { DoubanItem } from '@/lib/types';
import { cn, validateSourceUrl } from '@/lib/utils';

const ProjectorRoom3D = dynamic(
  () => import('@/components/three/projector-room-3d').then((m) => m.ProjectorRoom3D),
  {
    ssr: false,
    loading: () => (
      <div className="fixed inset-0 bg-[#0c0908] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 font-mono text-xs tracking-[0.22em] text-amber-200/80">
          <span className="cinema-screen-dot" />
          <span>正在准备复古 3D 电视与实木抽屉柜...</span>
        </div>
      </div>
    ),
  }
);

function mapDoubanToCases(items: DoubanItem[], prefix: string, tagLabel: string): ArchiveCaseItem[] {
  return items.slice(0, 12).map((item, idx) => ({
    id: `${prefix}_${item.id}_${idx}`,
    title: item.title,
    cover: item.cover,
    badge: item.rating ? `★ ${item.rating}` : tagLabel,
    subtitle: [tagLabel, item.rating ? `评分 ${item.rating}` : undefined].filter(Boolean).join(' · '),
    metaTag: item.isTv ? 'SERIES · 35MM' : 'FEATURE · 35MM',
    code: `${prefix}-${String(idx + 1).padStart(2, '0')}`,
  }));
}

export default function HomePage() {
  return (
    <Suspense>
      <ProjectionRoomPage />
    </Suspense>
  );
}

/**
 * 全屏无边框 Three.js 复古电视 + 六格实木抽屉柜首页：
 * - 上方为 CC0 Poly Haven 写实复古 CRT 电视，悬停碟片盒即可实时在弧面荧光屏预览海报；
 * - 下方为 CC0 Poly Haven 写实六格实木抽屉柜，点击或滚动拉出对应木抽屉并翻阅透明碟片盒。
 */
function ProjectionRoomPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { toast } = useToast();
  const urlQuery = searchParams.get('s') || '';

  const customAPIs = useAppStore((s) => s.customAPIs);
  const envSources = useAppStore((s) => s.envSources);
  const selectedKeys = useAppStore((s) => s.selectedKeys);
  const yellowFilter = useAppStore((s) => s.yellowFilter);
  const sourceHealth = useAppStore((s) => s.sourceHealth);
  const subscriptions = useAppStore((s) => s.subscriptions);

  const [station, setStation] = useState<CameraStation>(urlQuery ? 'drawer' : 'overview');
  const [activeDrawer, setActiveDrawer] = useState<number>(0);
  const [searchOpen, setSearchOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [input, setInput] = useState(urlQuery);
  const [unboxTarget, setUnboxTarget] = useState<UnboxTarget | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setInput(urlQuery);
    if (urlQuery) {
      setStation('drawer');
      setActiveDrawer(0);
    }
  }, [urlQuery]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      } else if (e.key === 'Escape' && searchOpen) {
        setSearchOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [searchOpen]);

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  const selectedSources = useMemo(() => {
    const seen = new Set<string>();
    return selectedKeys
      .map((key) => resolveSource({ customAPIs, envSources }, key))
      .filter((s): s is NonNullable<typeof s> => {
        if (!s || !validateSourceUrl(s.url) || seen.has(s.key)) return false;
        seen.add(s.key);
        return true;
      })
      .filter((s) => !isSourceDisabled({ sourceHealth }, s.key))
      .filter((s) => !isInDisabledSubscription({ subscriptions }, s.key));
  }, [customAPIs, envSources, selectedKeys, sourceHealth, subscriptions]);

  // 6 格实木抽屉对应 6 大真实片库（全部免登录加载）
  const movieQuery = useQuery({
    queryKey: ['drawer-01-hot-movies'],
    queryFn: ({ signal }) => api.douban('movie', '热门', 0, 12, signal),
    staleTime: 10 * 60_000,
    retry: false,
  });

  const tvQuery = useQuery({
    queryKey: ['drawer-02-hot-tv'],
    queryFn: ({ signal }) => api.douban('tv', '热门', 0, 12, signal),
    staleTime: 10 * 60_000,
    retry: false,
  });

  const hotQuery = useQuery({
    queryKey: ['drawer-03-weekly-hot'],
    queryFn: async ({ signal }) => {
      try {
        const r = await api.hotList('douban_movie_weekly', signal);
        if (r.items.length > 0) return r;
      } catch {
        // 回落豆瓣高分电影
      }
      return api.douban('movie', '豆瓣高分', 0, 12, signal);
    },
    staleTime: 10 * 60_000,
    retry: false,
  });

  const classicQuery = useQuery({
    queryKey: ['drawer-04-classic'],
    queryFn: ({ signal }) => api.douban('movie', '经典', 0, 12, signal),
    staleTime: 15 * 60_000,
    retry: false,
  });

  const sciFiQuery = useQuery({
    queryKey: ['drawer-05-scifi'],
    queryFn: ({ signal }) => api.douban('movie', '科幻', 0, 12, signal),
    staleTime: 15 * 60_000,
    retry: false,
  });

  const animeQuery = useQuery({
    queryKey: ['drawer-06-anime'],
    queryFn: async ({ signal }) => {
      try {
        const cal = await api.bangumiCalendar(signal);
        const flat = cal.days.flatMap((d) => d.items).slice(0, 12);
        if (flat.length > 0) return { items: flat };
      } catch {
        // 回落豆瓣日本动画
      }
      return api.douban('tv', '日本动画', 0, 12, signal);
    },
    staleTime: 15 * 60_000,
    retry: false,
  });

  const searchQuery = useQuery({
    queryKey: ['search', urlQuery, selectedKeys, yellowFilter],
    queryFn: ({ signal }) => api.search(urlQuery.slice(0, 100), selectedSources, yellowFilter, { signal }),
    enabled: Boolean(urlQuery),
    staleTime: 300_000,
  });

  const searchGroups = useMemo(
    () => (urlQuery ? aggregateResults(searchQuery.data?.list ?? []) : []),
    [urlQuery, searchQuery.data]
  );

  const searchCases = useMemo<ArchiveCaseItem[]>(
    () =>
      searchGroups.slice(0, 12).map((g, idx) => ({
        id: g.key,
        title: g.name,
        cover: g.pic,
        badge: g.items.length > 1 ? `${g.items.length} 线路` : g.items[0]?.sourceName,
        subtitle: [g.year, g.typeName, g.remarks].filter(Boolean).join(' · ') || 'SEARCH REEL',
        metaTag: g.items.length > 1 ? `${g.items.length} SOURCES` : g.items[0]?.sourceName,
        code: `SRC-${String(idx + 1).padStart(2, '0')}`,
      })),
    [searchGroups]
  );

  const movieCases = useMemo(
    () => mapDoubanToCases(movieQuery.data?.items ?? [], 'MOV', '热门电影'),
    [movieQuery.data]
  );
  const tvCases = useMemo(
    () => mapDoubanToCases(tvQuery.data?.items ?? [], 'TV', '热门剧集'),
    [tvQuery.data]
  );
  const hotCases = useMemo(
    () => mapDoubanToCases(hotQuery.data?.items ?? [], 'HOT', '高分热榜'),
    [hotQuery.data]
  );
  const classicCases = useMemo(
    () => mapDoubanToCases(classicQuery.data?.items ?? [], 'CLS', '经典电影'),
    [classicQuery.data]
  );
  const sciFiCases = useMemo(
    () => mapDoubanToCases(sciFiQuery.data?.items ?? [], 'SCI', '科幻电影'),
    [sciFiQuery.data]
  );
  const animeCases = useMemo(
    () => mapDoubanToCases(animeQuery.data?.items ?? [], 'ANM', '每日新番'),
    [animeQuery.data]
  );

  const drawers = useMemo<RoomDrawerData[]>(
    () => [
      urlQuery
        ? {
            id: 'search',
            code: '00',
            title: `检索 ${urlQuery.slice(0, 4)}`,
            items: searchCases,
          }
        : {
            id: 'movies',
            code: '01',
            title: '热门电影',
            items: movieCases,
          },
      { id: 'tv', code: '02', title: '热门剧集', items: tvCases },
      { id: 'hot', code: '03', title: '高分热榜', items: hotCases },
      { id: 'classic', code: '04', title: '经典电影', items: classicCases },
      { id: 'scifi', code: '05', title: '科幻动作', items: sciFiCases },
      { id: 'anime', code: '06', title: '每日新番', items: animeCases },
    ],
    [urlQuery, searchCases, movieCases, tvCases, hotCases, classicCases, sciFiCases, animeCases]
  );

  const runSearch = (raw: string) => {
    const q = raw.trim().slice(0, 100);
    if (!q) {
      toast('请输入想检索的片名', 'info');
      return;
    }
    setSearchOpen(false);
    setActiveDrawer(0);
    setStation('drawer');
    router.push(`/?s=${encodeURIComponent(q)}`, { scroll: false });
  };

  const handleSelectCase = (drawerIdx: number, item: ArchiveCaseItem) => {
    if (drawerIdx === 0 && urlQuery) {
      const group = searchGroups.find((g) => g.key === item.id);
      if (group) {
        setUnboxTarget({ kind: 'group', group, code: item.code });
        return;
      }
    }
    setUnboxTarget({
      kind: 'recommend',
      title: item.title,
      cover: item.cover,
      code: item.code,
      subtitle: item.subtitle,
    });
  };

  const isModalOpen = Boolean(unboxTarget) || historyOpen || searchOpen;

  return (
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#0c0908]">
      <ProjectorRoom3D
        station={station}
        onStationChange={setStation}
        activeDrawer={activeDrawer}
        onDrawerChange={setActiveDrawer}
        drawers={drawers}
        onSelectCase={handleSelectCase}
        isModalOpen={isModalOpen}
      />

      {/* 左上角极简标识 */}
      <div className="fixed top-4 left-4 z-20 flex items-center gap-2 pointer-events-none">
        <button
          type="button"
          onClick={() => setStation('overview')}
          className="room-hud-pill pointer-events-auto flex items-center gap-2"
          aria-label="回到 3D 电视与实木抽屉柜全景"
        >
          <span className="cinema-screen-dot" />
          <span className="font-bold tracking-wider brand-gradient text-xs sm:text-sm">NOLENTV</span>
          <span className="hidden sm:inline font-mono text-[9px] tracking-[0.2em] text-zinc-400">
            RETRO TV
          </span>
        </button>

        {urlQuery && (
          <button
            type="button"
            onClick={() => {
              setInput('');
              router.push('/', { scroll: false });
            }}
            className="room-hud-pill pointer-events-auto flex items-center gap-1.5 text-[11px] text-amber-200"
            title="清除检索，恢复热门电影抽屉"
          >
            <span className="max-w-[120px] truncate">检索: {urlQuery}</span>
            <Icon name="close" className="w-3 h-3" />
          </button>
        )}
      </div>

      {/* 右上角极简图标 */}
      <div className="fixed top-4 right-4 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSearchOpen((v) => !v)}
          className="room-hud-pill !px-2.5"
          title="检索影片 (⌘K)"
          aria-label="检索影片"
        >
          <Icon name="search" className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => setHistoryOpen(true)}
          className="room-hud-pill !px-2.5"
          title="观看历史"
          aria-label="观看历史"
        >
          <Icon name="clock" className="w-4 h-4" />
        </button>
        <Link href="/live" className="room-hud-pill !px-2.5" title="电视直播" aria-label="电视直播">
          <Icon name="bolt" className="w-4 h-4" />
        </Link>
        <Link href="/admin" className="room-hud-pill !px-2.5" title="片源管理后台" aria-label="片源管理后台">
          <Icon name="gear" className="w-4 h-4" />
        </Link>
      </div>

      {/* 按需唤起悬浮搜索条 */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-40 flex items-start justify-center pt-[16vh] bg-black/45 backdrop-blur-sm px-4 animate-fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch(input);
            }}
            className="room-spotlight-search w-full max-w-lg"
          >
            <Icon name="search" className="w-4 h-4 text-amber-300 shrink-0" />
            <input
              ref={searchInputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="输入片名，自动拉开第一个实木抽屉展示结果..."
              className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-zinc-400 focus:outline-none"
              maxLength={100}
            />
            <button type="submit" className="btn-primary btn-sm shrink-0">
              检索
            </button>
          </form>
        </div>
      )}

      {/* 底部极简镜头操控舱 */}
      <div className="fixed inset-x-0 bottom-5 z-20 flex flex-col items-center gap-2 pointer-events-none px-4">
        {station === 'drawer' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5 max-w-xl">
            {drawers.map((d, idx) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setActiveDrawer(idx)}
                className={cn(
                  'room-hud-pill text-[11px] font-mono transition-all !py-1 !px-2.5',
                  activeDrawer === idx
                    ? '!border-amber-300/70 !text-amber-200 !bg-amber-400/15'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                {d.code} {d.title}
              </button>
            ))}
          </div>
        )}

        <div className="room-dock pointer-events-auto">
          <button
            type="button"
            onClick={() => setStation('overview')}
            className={cn('room-dock-btn', station === 'overview' && 'is-active')}
          >
            全景观影台
          </button>
          <button
            type="button"
            onClick={() => setStation('drawer')}
            className={cn('room-dock-btn', station === 'drawer' && 'is-active')}
          >
            拉开木质抽屉
          </button>
          <button
            type="button"
            onClick={() => setStation('tv')}
            className={cn('room-dock-btn', station === 'tv' && 'is-active')}
          >
            复古电视特写
          </button>
        </div>

        <p className="text-[10px] font-mono tracking-[0.16em] text-zinc-400/80 text-center">
          {station === 'overview'
            ? '点击任意实木抽屉拉出选片 · 点击上方复古电视推进检视'
            : station === 'drawer'
              ? '滚轮 / 上下拖拽 / ←→ 翻阅木抽屉内碟片盒 · 悬停实时投射电视预览'
              : '切换至「拉开木质抽屉」挑选碟片盒，点击开盒即可在电视播放'}
        </p>
      </div>

      <DiscUnboxModal
        target={unboxTarget}
        onClose={() => setUnboxTarget(null)}
        onSearchAll={(title) => {
          setInput(title);
          runSearch(title);
        }}
      />

      <HistoryPanel open={historyOpen} onClose={() => setHistoryOpen(false)} />
    </div>
  );
}
