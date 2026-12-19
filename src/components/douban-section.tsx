'use client';

import { useEffect, useMemo, useState } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client-api';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { DoubanItem } from '@/lib/types';
import {
  MOVIE_TAGS,
  TV_TAGS,
  normalizeDoubanCategories,
  type DoubanCategory,
} from '@/lib/douban-categories';
import { mergeRecommendationPages, nextRecommendationOffset, RECOMMEND_PAGE_SIZE } from '@/lib/recommendation-pages';
import { DiscDrawerStage, type ArchiveCaseItem } from './disc-drawer-stage';

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

export interface PickedArchiveDisc {
  title: string;
  cover?: string;
  rating?: string;
  code: string;
  subtitle?: string;
}

/** 首页推荐区：将豆瓣热门 / Bangumi 新番 / 影视热榜直接呈现在 3D 透明胶卷/碟片抽屉中 */
export function RecommendSection({ onPick }: { onPick: (disc: PickedArchiveDisc) => void }) {
  const doubanEnabled = useAppStore((s) => s.doubanEnabled);
  const recommendSource = useAppStore((s) => s.recommendSource);

  if (!doubanEnabled) return null;
  if (recommendSource === 'bangumi') return <BangumiView onPick={onPick} />;
  if (recommendSource === 'hot-list') return <HotListView onPick={onPick} />;
  return <DoubanView onPick={onPick} />;
}

function toArchiveItems(items: DoubanItem[], prefix: string, subtitleLabel: string): ArchiveCaseItem[] {
  return items.map((item, idx) => ({
    id: `${prefix}_${item.id}_${idx}`,
    title: item.title,
    cover: item.cover,
    badge: item.rating ? `★ ${item.rating}` : subtitleLabel,
    subtitle: [subtitleLabel, item.rating ? `评分 ${item.rating}` : undefined].filter(Boolean).join(' · '),
    metaTag: item.isTv ? 'SERIES · 35MM' : 'FEATURE · 35MM',
    code: `${prefix}-${String(idx + 1).padStart(3, '0')}`,
  }));
}

function DoubanView({ onPick }: { onPick: (disc: PickedArchiveDisc) => void }) {
  const rawCategories = useAppStore((s) => s.doubanCategories);
  const categories = useMemo(() => normalizeDoubanCategories(rawCategories), [rawCategories]);
  const custom = categories.length > 0;
  const first = categories[0];
  const [activeId, setActiveId] = useState<string | null>(first?.id ?? null);
  const [type, setType] = useState<'movie' | 'tv'>(first?.type ?? 'movie');
  const [tag, setTag] = useState(first?.tag ?? '热门');

  useEffect(() => {
    if (!custom) {
      if (activeId !== null) setActiveId(null);
      return;
    }
    if (!categories.some((c) => c.id === activeId)) {
      const next = categories[0];
      setActiveId(next.id);
      setType(next.type);
      setTag(next.tag);
    }
  }, [custom, categories, activeId]);

  const query = useInfiniteQuery({
    queryKey: ['douban-scroll', type, tag, RECOMMEND_PAGE_SIZE],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api.douban(type, tag, pageParam, RECOMMEND_PAGE_SIZE, signal),
    getNextPageParam: (last, pages, offset) => nextRecommendationOffset(last, pages, offset),
    retry: false,
  });

  const tags = type === 'movie' ? MOVIE_TAGS : TV_TAGS;
  const items = useMemo(() => mergeRecommendationPages(query.data?.pages ?? []), [query.data]);
  const archiveItems = useMemo(
    () => toArchiveItems(items, type === 'movie' ? 'MOV' : 'SER', `${type === 'movie' ? '电影' : '剧集'} · ${tag}`),
    [items, type, tag]
  );

  const switchType = (t: 'movie' | 'tv') => {
    if (t === type) return;
    setType(t);
    setTag('热门');
  };

  const selectCategory = (c: DoubanCategory) => {
    if (c.id === activeId) return;
    setActiveId(c.id);
    setType(c.type);
    setTag(c.tag);
  };

  return (
    <section aria-label="影视片库抽屉">
      <div className="flex flex-wrap items-center gap-2 mb-3">
        {!custom && (
          <div className="flex bg-chip rounded-lg p-0.5 border border-line">
            <TypeButton active={type === 'movie'} onClick={() => switchType('movie')}>
              电影胶卷
            </TypeButton>
            <TypeButton active={type === 'tv'} onClick={() => switchType('tv')}>
              剧集典藏
            </TypeButton>
          </div>
        )}

        <div className="flex flex-wrap gap-1.5">
          {custom
            ? categories.map((c) => (
                <ChipButton key={c.id} active={c.id === activeId} onClick={() => selectCategory(c)}>
                  {c.name}
                </ChipButton>
              ))
            : tags.map((t) => (
                <ChipButton key={t} active={t === tag} onClick={() => setTag(t)}>
                  {t}
                </ChipButton>
              ))}
        </div>
      </div>

      {query.isError && items.length === 0 ? (
        <div className="text-center text-sm text-faint py-12">
          <p>片库抽屉加载失败</p>
          <button className="btn-ghost btn-sm mt-2" onClick={() => void query.refetch()}>
            重试
          </button>
        </div>
      ) : query.isLoading ? (
        <DrawerSkeleton />
      ) : (
        <>
          <DiscDrawerStage
            items={archiveItems}
            drawerLabel={`DRAWER 01 · ${type === 'movie' ? 'CINEMA REELS' : 'SERIES BOXES'} · ${tag}`}
            footerActionLabel="抽出开盒"
            onPullOut={(picked) => {
              const original = items.find((x, i) => `${type === 'movie' ? 'MOV' : 'SER'}_${x.id}_${i}` === picked.id);
              onPick({
                title: picked.title,
                cover: original?.cover ?? picked.cover,
                rating: original?.rating,
                code: picked.code,
                subtitle: picked.subtitle,
              });
            }}
          />

          {items.length > 0 && query.hasNextPage && (
            <div className="text-center mt-5">
              <button
                type="button"
                className="btn-ghost btn-sm"
                disabled={query.isFetchingNextPage}
                onClick={() => void query.fetchNextPage({ cancelRefetch: false })}
              >
                {query.isFetchingNextPage ? '正在拉出更多胶卷盒...' : `加载更多片库胶卷（当前 ${items.length} 盒）`}
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function BangumiView({ onPick }: { onPick: (disc: PickedArchiveDisc) => void }) {
  const [weekday, setWeekday] = useState<number | 'all'>('all');

  const query = useQuery({
    queryKey: ['bangumi-calendar'],
    queryFn: ({ signal }) => api.bangumiCalendar(signal),
  });

  const items = useMemo(() => {
    if (!query.data) return [];
    return weekday === 'all'
      ? query.data.days.flatMap((d) => d.items)
      : (query.data.days.find((d) => d.weekday === weekday)?.items ?? []);
  }, [query.data, weekday]);

  const archiveItems = useMemo(
    () => toArchiveItems(items, 'BGM', weekday === 'all' ? '每日新番' : WEEKDAYS[weekday - 1]),
    [items, weekday]
  );

  return (
    <section aria-label="新番放送抽屉">
      <div className="flex flex-wrap gap-1.5 mb-4">
        <ChipButton active={weekday === 'all'} onClick={() => setWeekday('all')}>
          全部
        </ChipButton>
        {WEEKDAYS.map((name, i) => (
          <ChipButton key={name} active={weekday === i + 1} onClick={() => setWeekday(i + 1)}>
            {name}
          </ChipButton>
        ))}
      </div>

      {query.isError ? (
        <p className="text-center text-sm text-faint py-12">新番片库加载失败，请稍后重试</p>
      ) : query.isLoading ? (
        <DrawerSkeleton />
      ) : (
        <DiscDrawerStage
          items={archiveItems}
          drawerLabel="DRAWER 02 · BANGUMI ANIME REELS"
          footerActionLabel="抽出开盒"
          onPullOut={(picked) =>
            onPick({
              title: picked.title,
              cover: picked.cover,
              code: picked.code,
              subtitle: picked.subtitle,
            })
          }
        />
      )}
    </section>
  );
}

const HOT_LISTS = [
  { id: 'douban_movie_weekly', label: '电影周榜' },
  { id: 'douban_tv_chinese', label: '国产剧周榜' },
  { id: 'douban_tv_global', label: '海外剧周榜' },
  { id: 'douban_show_chinese', label: '国内综艺' },
  { id: 'douban_show_global', label: '海外综艺' },
  { id: 'baidu_teleplay', label: '百度热播剧' },
];

function HotListView({ onPick }: { onPick: (disc: PickedArchiveDisc) => void }) {
  const [listId, setListId] = useState(HOT_LISTS[0].id);

  const query = useQuery({
    queryKey: ['hot-list', listId],
    queryFn: ({ signal }) => api.hotList(listId, signal),
  });

  const items = useMemo(() => query.data?.items ?? [], [query.data]);
  const activeLabel = HOT_LISTS.find((l) => l.id === listId)?.label ?? '热榜';
  const archiveItems = useMemo(() => toArchiveItems(items, 'HOT', activeLabel), [items, activeLabel]);

  return (
    <section aria-label="影视热榜抽屉">
      <div className="flex flex-wrap gap-1.5 mb-4">
        {HOT_LISTS.map((l) => (
          <ChipButton key={l.id} active={listId === l.id} onClick={() => setListId(l.id)}>
            {l.label}
          </ChipButton>
        ))}
      </div>

      {query.isError ? (
        <p className="text-center text-sm text-faint py-12">热榜片库加载失败，请稍后重试</p>
      ) : query.isLoading ? (
        <DrawerSkeleton />
      ) : (
        <DiscDrawerStage
          items={archiveItems}
          drawerLabel={`DRAWER 03 · ${activeLabel}`}
          footerActionLabel="抽出开盒"
          onPullOut={(picked) =>
            onPick({
              title: picked.title,
              cover: picked.cover,
              code: picked.code,
              subtitle: picked.subtitle,
            })
          }
        />
      )}
    </section>
  );
}

function TypeButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        'px-3 py-1 rounded-md text-xs transition-colors',
        active ? 'bg-accent text-on-accent font-medium' : 'text-muted hover:text-content'
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function ChipButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={cn(
        'px-2.5 py-1 rounded-full text-xs transition-colors border',
        active
          ? 'bg-accent text-on-accent border-accent font-medium'
          : 'bg-chip/80 text-muted border-line/60 hover:text-content hover:bg-hover'
      )}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function DrawerSkeleton() {
  return (
    <div className="disc-wave-cabinet py-14 px-6 flex flex-col items-center justify-center gap-4">
      <div className="flex items-center justify-center gap-5 overflow-hidden">
        {Array.from({ length: 5 }).map((_, i) => (
          <div
            key={i}
            className="w-36 h-36 sm:w-44 sm:h-44 rounded-xl bg-white/5 border border-white/10 animate-pulse"
            style={{ transform: 'perspective(900px) rotateY(-28deg)' }}
          />
        ))}
      </div>
      <p className="text-xs font-mono tracking-[0.2em] text-faint">LOADING ARCHIVE DRAWER...</p>
    </div>
  );
}
