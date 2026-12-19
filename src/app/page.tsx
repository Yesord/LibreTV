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
      <div className="fixed inset-0 bg-[#05070c] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3 font-mono text-xs tracking-[0.24em] text-amber-200/75">
          <span className="cinema-screen-dot" />
          <span>INITIALIZING 3D PROJECTION ROOM...</span>
        </div>
      </div>
    ),
  }
);

function mapDoubanToCases(items: DoubanItem[], prefix: string, tagLabel: string): ArchiveCaseItem[] {
  return items.slice(0, 14).map((item, idx) => ({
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
 * 全屏无边框 Three.js 3D 放映室首页：
 * - 移除传统顶部导航栏、页脚与常驻搜索框，整个视口即为 3D 放映机 + 3 层可拉出片库抽屉柜；
 * - 视角转向抽屉时，对应 3D 抽屉沿金属导轨物理拉出，悬停盒体自动上浮，点击即触发可拖拽铰链「模拟实物开盒」。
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
  const recommendSource = useAppStore((s) => s.recommendSource);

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

  // ⌘K / Ctrl+K 快捷唤醒悬浮搜索框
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

  // 抽屉 01：热门电影（或检索结果抽屉）
  const movieQuery = useQuery({
    queryKey: ['room-drawer-movies'],
    queryFn: ({ signal }) => api.douban('movie', '热门', 0, 14, signal),
    staleTime: 10 * 60_000,
    retry: false,
  });

  // 抽屉 02：热门剧集 / Bangumi 新番
  const tvQuery = useQuery({
    queryKey: ['room-drawer-tv', recommendSource],
    queryFn: async ({ signal }) => {
      if (recommendSource === 'bangumi') {
        const cal = await api.bangumiCalendar(signal);
        return { items: cal.days.flatMap((d) => d.items).slice(0, 14) };
      }
      return api.douban('tv', '热门', 0, 14, signal);
    },
    staleTime: 10 * 60_000,
    retry: false,
  });

  // 抽屉 03：高分热榜
  const hotQuery = useQuery({
    queryKey: ['room-drawer-hot'],
    queryFn: async ({ signal }) => {
      try {
        const r = await api.hotList('douban_movie_weekly', signal);
        if (r.items.length > 0) return r;
      } catch {
        // 回落豆瓣高分电影
      }
      return api.douban('movie', '豆瓣高分', 0, 14, signal);
    },
    staleTime: 10 * 60_000,
    retry: false,
  });

  // 检索查询（提交搜索后自动替换抽屉 01 并拉开抽屉展示结果）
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

  const movieCases = useMemo(
    () => mapDoubanToCases(movieQuery.data?.items ?? [], 'MOV', '热门电影'),
    [movieQuery.data]
  );
  const tvCases = useMemo(
    () =>
      mapDoubanToCases(
        tvQuery.data?.items ?? [],
        recommendSource === 'bangumi' ? 'BGM' : 'TV',
        recommendSource === 'bangumi' ? '每日新番' : '热门剧集'
      ),
    [tvQuery.data, recommendSource]
  );
  const hotCases = useMemo(
    () => mapDoubanToCases(hotQuery.data?.items ?? [], 'HOT', '高分热榜'),
    [hotQuery.data]
  );
  const searchCases = useMemo<ArchiveCaseItem[]>(
    () =>
      searchGroups.slice(0, 14).map((g, idx) => ({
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

  const drawers = useMemo<RoomDrawerData[]>(
    () => [
      urlQuery
        ? {
            id: 'search',
            code: '00',
            title: `检索：${urlQuery.slice(0, 6)}`,
            sub: searchQuery.isFetching
              ? 'SCANNING ARCHIVE...'
              : `${searchGroups.length} REELS MATCHED`,
            items: searchCases,
          }
        : {
            id: 'movies',
            code: '01',
            title: '热门电影',
            sub: '35MM FEATURE REELS',
            items: movieCases,
          },
      {
        id: 'tv',
        code: '02',
        title: recommendSource === 'bangumi' ? '每日新番' : '热门剧集',
        sub: recommendSource === 'bangumi' ? 'BANGUMI ANIME BOX' : 'SERIES ARCHIVE BOX',
        items: tvCases,
      },
      {
        id: 'hot',
        code: '03',
        title: '高分热榜',
        sub: 'WEEKLY MASTER ED.',
        items: hotCases,
      },
    ],
    [
      urlQuery,
      searchQuery.isFetching,
      searchGroups.length,
      searchCases,
      movieCases,
      tvCases,
      hotCases,
      recommendSource,
    ]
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
    <div className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#05070c]">
      {/* 全屏 Three.js 3D 放映室与可拉出抽屉柜 */}
      <ProjectorRoom3D
        station={station}
        onStationChange={setStation}
        activeDrawer={activeDrawer}
        onDrawerChange={setActiveDrawer}
        drawers={drawers}
        onSelectCase={handleSelectCase}
        isModalOpen={isModalOpen}
      />

      {/* 左上角极简空间标识（无边框导航条） */}
      <div className="fixed top-4 left-4 z-20 flex items-center gap-2 pointer-events-none">
        <button
          type="button"
          onClick={() => setStation('overview')}
          className="room-hud-pill pointer-events-auto flex items-center gap-2"
          aria-label="回到 3D 放映室全景"
        >
          <span className="cinema-screen-dot" />
          <span className="font-bold tracking-wider brand-gradient text-xs sm:text-sm">NOLENTV</span>
          <span className="hidden sm:inline font-mono text-[9px] tracking-[0.2em] text-zinc-400">
            35MM BOOTH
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

      {/* 右上角 4 枚极简悬浮图标按钮 */}
      <div className="fixed top-4 right-4 z-20 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSearchOpen((v) => !v)}
          className="room-hud-pill !px-2.5"
          title="检索胶卷 (⌘K)"
          aria-label="检索胶卷"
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
        <Link
          href="/live"
          className="room-hud-pill !px-2.5"
          title="电视直播"
          aria-label="电视直播"
        >
          <Icon name="bolt" className="w-4 h-4" />
        </Link>
        <Link
          href="/admin"
          className="room-hud-pill !px-2.5"
          title="片源管理后台"
          aria-label="片源管理后台"
        >
          <Icon name="gear" className="w-4 h-4" />
        </Link>
      </div>

      {/* 按需唤起的居中悬浮搜索条（非导航框常驻） */}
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
              placeholder="输入片名，自动拉开 3D 胶卷抽屉展示结果..."
              className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-zinc-400 focus:outline-none"
              maxLength={100}
            />
            <button type="submit" className="btn-primary btn-sm shrink-0">
              检索
            </button>
          </form>
        </div>
      )}

      {/* 底部居中悬浮镜头操控舱（极简透明玻璃药丸） */}
      <div className="fixed inset-x-0 bottom-5 z-20 flex flex-col items-center gap-2 pointer-events-none px-4">
        {station === 'drawer' && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-1.5">
            {drawers.map((d, idx) => (
              <button
                key={d.id}
                type="button"
                onClick={() => setActiveDrawer(idx)}
                className={cn(
                  'room-hud-pill text-[11px] font-mono transition-all',
                  activeDrawer === idx
                    ? '!border-amber-300/70 !text-amber-200 !bg-amber-400/15'
                    : 'text-zinc-400 hover:text-white'
                )}
              >
                {d.code} · {d.title}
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
            放映室全景
          </button>
          <button
            type="button"
            onClick={() => setStation('drawer')}
            className={cn('room-dock-btn', station === 'drawer' && 'is-active')}
          >
            拉开片库抽屉
          </button>
          <button
            type="button"
            onClick={() => setStation('projector')}
            className={cn('room-dock-btn', station === 'projector' && 'is-active')}
          >
            放映机特写
          </button>
        </div>

        <p className="text-[10px] font-mono tracking-[0.18em] text-zinc-400/80 text-center">
          {station === 'overview'
            ? '点击右侧抽屉柜或向下滚动拉开 3D 片库 · 点击左侧放映机检视细节'
            : station === 'drawer'
              ? '左右拖拽 / 滚轮 / ←→ 翻阅抽屉内胶卷盒 · 点击任意盒体开盒放映'
              : '切换至「拉开片库抽屉」挑选影片，装入 35MM 放映机即刻放映'}
        </p>
      </div>

      {/* 模拟实物开盒 3D 铰链详情弹窗 */}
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
