'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useAppStore } from '@/lib/store';
import { SmartImage } from './smart-image';
import { cn } from '@/lib/utils';

type InsertPhase = 'align' | 'insert' | 'ignite' | 'done';

/**
 * 放映机插盒装片 3D 动效层（覆盖于 /watch 放映银幕上方，不阻塞底层播放器预加载）：
 * 1. ALIGN：对应影片封面的 120mm 光碟/胶卷盒在 3D 透视前景就位；
 * 2. INSERT：平滑推入金属放映机进片槽并触发卡扣锁定（LED 切换 + 双卷盘加速）；
 * 3. IGNITE：放映机光源点亮并向银幕展开暖金/青蓝光束，无缝揭幕正片画面。
 */
export function ProjectorInsertOverlay({
  title,
  cover,
  episodeLabel,
  replayKey,
}: {
  title: string;
  cover?: string;
  episodeLabel?: string;
  replayKey: string;
}) {
  const imageProxyMode = useAppStore((s) => s.imageProxyMode);
  const customImageProxy = useAppStore((s) => s.customImageProxy);
  const [phase, setPhase] = useState<InsertPhase>('align');
  const [coverFailed, setCoverFailed] = useState(false);

  useEffect(() => {
    setCoverFailed(false);
    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setPhase('done');
      return;
    }

    setPhase('align');
    const t1 = window.setTimeout(() => setPhase('insert'), 280);
    const t2 = window.setTimeout(() => setPhase('ignite'), 920);
    const t3 = window.setTimeout(() => setPhase('done'), 1420);

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.key === 'Escape') {
        setPhase('done');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
      window.removeEventListener('keydown', onKey);
    };
  }, [replayKey]);

  if (phase === 'done') return null;

  return (
    <div
      className={cn('projector-overlay', `phase-${phase}`)}
      onClick={() => setPhase('done')}
      role="status"
      aria-label={`正在装入影片：${title}`}
    >
      {/* 放映机金属进片槽机身 */}
      <div className="projector-chassis">
        {/* 顶部双胶片卷盘 */}
        <div className="projector-reels-row" aria-hidden="true">
          <div className="projector-reel-wheel">
            <span className="projector-reel-spoke" />
            <span className="projector-reel-spoke r60" />
            <span className="projector-reel-spoke r120" />
          </div>
          <div className="projector-deck-readout">
            <span className="projector-deck-code">PROJECTOR DECK 01</span>
            <span className="projector-deck-status">
              {phase === 'align'
                ? 'ALIGNING REEL...'
                : phase === 'insert'
                  ? 'CARTRIDGE LOCKED'
                  : 'LAMP IGNITED · 24FPS'}
            </span>
          </div>
          <div className="projector-reel-wheel">
            <span className="projector-reel-spoke" />
            <span className="projector-reel-spoke r60" />
            <span className="projector-reel-spoke r120" />
          </div>
        </div>

        {/* 机械状态指示灯 */}
        <div className="projector-leds" aria-hidden="true">
          <span className={cn('projector-led', phase !== 'align' && 'is-lit')} />
          <span className={cn('projector-led amber', (phase === 'insert' || phase === 'ignite') && 'is-lit')} />
          <span className={cn('projector-led cyan', phase === 'ignite' && 'is-lit')} />
        </div>

        {/* 凹陷式放映机插片口 */}
        <div className="projector-slot-mouth">
          <div className="projector-slot-lip" />
          <div className="projector-slot-glow" />
        </div>
      </div>

      {/* 正在插入槽口的实体电影碟片/胶卷盒 */}
      <div className="projector-cartridge-stage">
        <div className="projector-cartridge">
          <div className="projector-cartridge-spine" aria-hidden="true">
            <span>35MM</span>
          </div>
          <div className="projector-cartridge-body">
            <div className="projector-cartridge-disc">
              {cover && !coverFailed ? (
                <SmartImage
                  url={cover}
                  mode={imageProxyMode}
                  customProxy={customImageProxy}
                  alt={title}
                  className="jewel-disc-art"
                  loading="eager"
                  onExhausted={() => setCoverFailed(true)}
                />
              ) : (
                <div className="jewel-disc-fallback">
                  <span>{title.slice(0, 2)}</span>
                </div>
              )}
              <div className="jewel-disc-sheen" aria-hidden="true" />
              <div className="jewel-disc-hub" aria-hidden="true">
                <div className="jewel-disc-hole" />
              </div>
            </div>
            <div className="projector-cartridge-label">
              <span className="truncate">{title}</span>
              {episodeLabel && <span className="text-amber-300/90 shrink-0">{episodeLabel}</span>}
            </div>
          </div>
        </div>
      </div>

      {/* 放映机灯泡点亮扩散光晕 */}
      <div className="projector-lamp-flare" aria-hidden="true" />

      <span className="projector-skip-hint">点击画面跳过装片</span>
    </div>
  );
}

/** 放映台硬件状态栏（常驻于 /watch 银幕正上方，展示卷盘旋转与弹片按钮） */
export function ProjectorDeckBar({
  title,
  sourceName,
  episodeLabel,
  onReplayInsert,
}: {
  title: string;
  sourceName: string;
  episodeLabel?: string;
  onReplayInsert: () => void;
}) {
  return (
    <div className="projector-deck-bar mb-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="projector-mini-reels" aria-hidden="true">
          <span className="projector-mini-reel" />
          <span className="projector-mini-reel" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.2em] text-amber-300/80">
            <span>DECK 01 · REEL LOADED</span>
            {episodeLabel && <span className="text-cyan-300/85">· {episodeLabel}</span>}
          </div>
          <p className="text-xs text-muted truncate">
            {title} <span className="text-faint">({sourceName})</span>
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onReplayInsert}
          className="px-2.5 py-1 rounded-md border border-line bg-chip/70 hover:border-accent/50 text-[11px] font-mono text-muted hover:text-content transition-colors"
        >
          重播装片
        </button>
        <Link
          href="/"
          className="px-2.5 py-1 rounded-md border border-line bg-chip/70 hover:border-amber-400/50 text-[11px] font-mono text-muted hover:text-amber-300 transition-colors"
        >
          ⏏ 弹出换片
        </Link>
      </div>
    </div>
  );
}
