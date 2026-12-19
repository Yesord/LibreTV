'use client';

import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { Header } from '@/components/header';
import { RecommendSection } from '@/components/douban-section';
import { DiscDrawerStage, type ArchiveCaseItem } from '@/components/disc-drawer-stage';
import { DiscUnboxModal, type UnboxTarget } from '@/components/disc-unbox-modal';
import { aggregateResults } from '@/components/video-card';
import { useAppStore, resolveSource, isInDisabledSubscription, isSourceDisabled } from '@/lib/store';
import { api } from '@/lib/client-api';
import type { SourceSearchOutcome } from '@/lib/types';
import { SearchHistoryDropdown, useSearchHistory } from '@/components/search-history';
import { cn, formatDisableTtl, validateSourceUrl } from '@/lib/utils';
import { useToast } from '@/components/toast';
import { EmptyState } from '@/components/states';
import { Icon } from '@/components/icon';
import { SiteFooter } from '@/components/site-footer';

const RESULT_PAGE_SIZE = 60;

export default function HomePage() {
  return (
    <Suspense>
      <HomeContent />
    </Suspense>
  );
}

function HomeContent() {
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

  const [input, setInput] = useState(urlQuery);
  const [unboxTarget, setUnboxTarget] = useState<UnboxTarget | null>(null);
  const [streamedOutcomes, setStreamedOutcomes] = useState<SourceSearchOutcome[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (urlQuery) setInput(urlQuery);
  }, [urlQuery]);

  const sourceName = (key: string) =>
    customAPIs.find((a) => a.key === key)?.name ??
    envSources.find((a) => a.key === key)?.name ??
    key;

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

  const searchQuery = useQuery({
    queryKey: ['search', urlQuery, selectedKeys, yellowFilter],
    queryFn: ({ signal }) => {
      setStreamedOutcomes([]);
      return api.search(urlQuery.slice(0, 100), selectedSources, yellowFilter, {
        signal,
        onSource: (outcome) => {
          setStreamedOutcomes((prev) => [...prev, outcome]);
          for (const ev of useAppStore.getState().recordSourceHealth([outcome])) {
            toast(
              ev.permanent
                ? `「${sourceName(ev.key)}」多次无响应，已暂缓参与检索`
                : `「${sourceName(ev.key)}」响应超时，已暂停 ${formatDisableTtl(ev.ttlMs ?? 0)}`,
              'warning'
            );
          }
        },
      });
    },
    enabled: Boolean(urlQuery),
    staleTime: 300_000,
  });

  const searchHistory = useSearchHistory(input);

  const runSearch = (q: string) => {
    const query = q.trim().slice(0, 100);
    if (!query) {
      toast('请输入影片名称', 'info');
      inputRef.current?.focus();
      return;
    }
    router.push(`/?s=${encodeURIComponent(query)}`, { scroll: false });
    searchHistory.record(query);
  };

  const pickHistory = (text: string) => {
    setInput(text);
    searchHistory.close();
    runSearch(text);
  };

  const isSearching = Boolean(urlQuery) && searchQuery.isFetching && !searchQuery.data;
  const streamedList = useMemo(
    () => streamedOutcomes.flatMap((o) => o.list),
    [streamedOutcomes]
  );
  const list = useMemo(
    () => searchQuery.data?.list ?? (isSearching ? streamedList : []),
    [searchQuery.data, isSearching, streamedList]
  );
  const failures =
    searchQuery.data?.failures ??
    streamedOutcomes
      .filter((o) => !o.ok)
      .map((o) => ({ sourceKey: o.sourceKey, error: o.error || '请求失败', timedOut: o.timedOut }));

  const groups = useMemo(() => aggregateResults(list), [list]);
  const [visibleCount, setVisibleCount] = useState(RESULT_PAGE_SIZE);
  const visibleGroups = useMemo(() => groups.slice(0, visibleCount), [groups, visibleCount]);
  useEffect(() => setVisibleCount(RESULT_PAGE_SIZE), [groups]);

  // 将聚合搜索结果映射为 3D 透明胶卷/碟片盒档案条目
  const searchArchiveItems = useMemo<ArchiveCaseItem[]>(
    () =>
      visibleGroups.map((g, idx) => ({
        id: g.key,
        title: g.name,
        cover: g.pic,
        badge: g.items.length > 1 ? `${g.items.length} 线路拷贝` : g.items[0]?.sourceName,
        subtitle: [g.year, g.typeName, g.remarks].filter(Boolean).join(' · ') || '35MM ARCHIVE',
        metaTag: g.items.length > 1 ? `${g.items.length} SOURCES` : g.items[0]?.sourceName,
        code: `SRC-${String(idx + 1).padStart(3, '0')}`,
      })),
    [visibleGroups]
  );

  return (
    <div className="min-h-screen flex flex-col cinema-page-enter">
      <Header />

      <main className="relative flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        {/* 搜索控制台 */}
        <section className={cn('flex flex-col items-center', urlQuery ? 'mb-6' : 'mt-4 mb-7')}>
          {!urlQuery && (
            <header className="text-center mb-5 cinema-hero-stage" style={{ '--hero-delay': '40ms' } as CSSProperties}>
              <div className="cinema-marquee-3d flex flex-col items-center">
                <div className="cinema-screen-badge mb-2.5">
                  <span className="cinema-screen-dot" />
                  <span>PROJECTOR BOOTH · FILM &amp; DISC ARCHIVE</span>
                </div>
                <div className="cinema-brand-wrap inline-flex items-center justify-center gap-2.5 mb-1.5">
                  <svg className="cinema-brand-icon w-8 h-8 sm:w-9 sm:h-9" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />
                  </svg>
                  <h1 className="cinema-brand-title-3d text-3xl sm:text-5xl font-bold brand-gradient tracking-tight">
                    NolenTV
                  </h1>
                </div>
                <p className="text-xs sm:text-sm tracking-[0.24em] text-muted">
                  从抽屉抽出胶卷盒 · 拖拽开盒 · 装入放映机即刻观影
                </p>
              </div>
            </header>
          )}
          {urlQuery && <h1 className="sr-only">NolenTV 影片检索</h1>}

          <div
            ref={searchHistory.containerRef}
            className={cn(
              'relative w-full max-w-2xl cinema-search-shell cinema-hero-stage',
              searchHistory.visible && 'is-dropdown-open'
            )}
            style={{ '--hero-delay': '100ms' } as CSSProperties}
          >
            <form
              className="w-full"
              onSubmit={(e) => {
                e.preventDefault();
                runSearch(input);
              }}
            >
              <div
                className={cn(
                  'flex items-stretch min-h-12 pl-4 border',
                  'transition-[background-color,border-color,border-radius] duration-200',
                  searchHistory.visible
                    ? 'rounded-t-xl rounded-b-none border-accent border-b-line bg-surface-raised'
                    : 'rounded-xl border-line bg-chip focus-within:border-accent focus-within:ring-1 focus-within:ring-accent/40'
                )}
              >
                <input
                  ref={inputRef}
                  className="flex-1 min-w-0 pr-2 bg-transparent text-sm text-content placeholder:text-faint focus:outline-none"
                  placeholder="检索胶卷 / 碟片片名..."
                  value={input}
                  maxLength={100}
                  onChange={(e) => {
                    setInput(e.target.value);
                    searchHistory.resetActive();
                  }}
                  onFocus={searchHistory.onFocus}
                  onKeyDown={(e) => searchHistory.onKeyDown(e, pickHistory)}
                  role="combobox"
                  aria-label="搜索影片"
                  aria-expanded={searchHistory.visible}
                  aria-controls="home-search-history"
                  aria-autocomplete="list"
                  aria-activedescendant={
                    searchHistory.visible && searchHistory.activeIndex >= 0
                      ? `home-search-history-${searchHistory.activeIndex}`
                      : undefined
                  }
                />
                {input && (
                  <button
                    type="button"
                    className="shrink-0 self-center mr-1 p-1.5 rounded-full text-faint hover:text-content hover:bg-hover transition-colors"
                    onClick={() => {
                      setInput('');
                      searchHistory.resetActive();
                      if (urlQuery) router.push('/', { scroll: false });
                      inputRef.current?.focus();
                    }}
                    aria-label="清空"
                  >
                    <Icon name="close" className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="submit"
                  className={cn(
                    'btn-primary shrink-0 px-4 font-medium transition-[background-color,filter] active:brightness-90',
                    '!rounded-l-none',
                    searchHistory.visible ? '!rounded-tr-xl !rounded-br-none' : '!rounded-r-xl'
                  )}
                >
                  <Icon name="search" className="w-4 h-4" />
                  检索
                </button>
              </div>
            </form>

            {searchHistory.visible && (
              <SearchHistoryDropdown
                id="home-search-history"
                matches={searchHistory.matches}
                activeIndex={searchHistory.activeIndex}
                onPick={pickHistory}
                onRemove={searchHistory.remove}
                onClearAll={searchHistory.clearAll}
              />
            )}
          </div>
        </section>

        {/* 检索结果抽屉 */}
        {urlQuery && (
          <section aria-label="检索结果抽屉" className="mb-10">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h2 className="text-sm text-muted">
                “<span className="text-content font-medium">{urlQuery}</span>” 检索胶卷库
                {isSearching ? (
                  <span className="text-faint">
                    （已就绪 {streamedOutcomes.length}/{selectedSources.length || '…'} 个源）
                  </span>
                ) : (
                  searchQuery.data && (
                    <span className="text-faint">
                      （{groups.length} 盒胶卷 · {list.length} 条线路{failures.length > 0 && `，${failures.length} 源超时`}）
                    </span>
                  )
                )}
              </h2>
              <button
                type="button"
                onClick={() => {
                  setInput('');
                  router.push('/', { scroll: false });
                }}
                className="text-xs text-accent hover:underline"
              >
                ← 返回热门片库抽屉
              </button>
            </div>

            {list.length > 0 ? (
              <>
                <DiscDrawerStage
                  items={searchArchiveItems}
                  drawerLabel={`SEARCH DRAWER · ${groups.length} REELS FOUND`}
                  footerActionLabel="抽出开盒并选集"
                  onPullOut={(picked) => {
                    const group = visibleGroups.find((g) => g.key === picked.id);
                    if (!group) return;
                    setUnboxTarget({ kind: 'group', group, code: picked.code });
                  }}
                />
                {groups.length > visibleCount && (
                  <div className="flex justify-center mt-5">
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => setVisibleCount((v) => v + RESULT_PAGE_SIZE)}
                    >
                      加载更多胶卷盒（还有 {groups.length - visibleCount} 盒）
                    </button>
                  </div>
                )}
              </>
            ) : isSearching ? (
              <div className="disc-wave-cabinet py-14 px-6 flex flex-col items-center justify-center gap-3">
                <p className="text-xs font-mono tracking-[0.2em] text-amber-300/80 animate-pulse">
                  SCANNING ARCHIVE SOURCES...
                </p>
              </div>
            ) : selectedSources.length === 0 ? (
              <NoSourceGuide />
            ) : (
              <EmptyState
                icon="search"
                title="抽屉中未找到匹配的胶卷盒"
                description="请换一个关键词，或前往 /admin 后台管理启用更多点播源"
                className="!py-14"
              />
            )}
          </section>
        )}

        {/* 首页默认推荐 3D 片库抽屉 */}
        {!urlQuery && (
          <RecommendSection
            onPick={(disc) => {
              setUnboxTarget({
                kind: 'recommend',
                title: disc.title,
                cover: disc.cover,
                rating: disc.rating,
                code: disc.code,
                subtitle: disc.subtitle,
              });
            }}
          />
        )}
      </main>

      <SiteFooter />

      {/* 模拟实物开盒 3D 详情弹窗 */}
      <DiscUnboxModal
        target={unboxTarget}
        onClose={() => setUnboxTarget(null)}
        onSearchAll={(title) => {
          setInput(title);
          runSearch(title);
        }}
      />
    </div>
  );
}

function NoSourceGuide() {
  return (
    <div className="admin-panel-card rounded-2xl p-10 text-center max-w-lg mx-auto">
      <h3 className="text-content font-semibold mb-2">暂未启用点播片源</h3>
      <p className="text-sm text-muted leading-relaxed mb-4">
        点播源由管理员在后台统一配置。请前往片源管理后台启用或添加 Apple CMS 资源站后重试。
      </p>
      <Link href="/admin" className="btn-primary btn-sm">
        前往片源管理后台 →
      </Link>
    </div>
  );
}
