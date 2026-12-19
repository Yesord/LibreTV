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

export type RoomStage = 'room' | 'disc';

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

type SequencePhase = 'idle' | 'pull' | 'focus' | 'explode' | 'disc';

const CABINET_DRAWER_SLOTS: Array<{
  top: string;
  height: string;
  clipPath: string;
  origin: string;
  centerY: string;
}> = [
  {
    top: '46.40%',
    height: '9.80%',
    clipPath: 'inset(46.40% 6.60% 43.80% 77.05%)',
    origin: '85.22% 51.30%',
    centerY: '51.30%',
  },
  {
    top: '57.82%',
    height: '9.75%',
    clipPath: 'inset(57.82% 6.60% 32.43% 77.05%)',
    origin: '85.22% 62.70%',
    centerY: '62.70%',
  },
  {
    top: '69.20%',
    height: '9.75%',
    clipPath: 'inset(69.20% 6.60% 21.05% 77.05%)',
    origin: '85.22% 74.08%',
    centerY: '74.08%',
  },
];

// 28 条确定性放射光学碎片（避免随机数导致 hydration 不一致）
const EXPLOSION_SHARDS = Array.from({ length: 28 }, (_, i) => {
  const angle = i * (360 / 28) + ((i % 3) - 1) * 3.8;
  const len = 46 + ((i * 29) % 74);
  const thickness = i % 4 === 0 ? 3 : i % 2 === 0 ? 2 : 1.5;
  const tone =
    i % 3 === 0
      ? 'rgba(253, 230, 138, 0.96)'
      : i % 3 === 1
        ? 'rgba(255, 255, 255, 0.95)'
        : 'rgba(103, 232, 249, 0.9)';
  const delay = (i % 5) * 14;
  return { id: i, angle, len, thickness, tone, delay };
});

// 焦点特写阶段抽屉内紧压排列的 7 张碟片剪影
const FOCUS_PACK_OFFSETS = [-3, -2, -1, 0, 1, 2, 3];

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

/** 确定性 3D 爆炸散射向量：让所有透明碟片盒从中心向四周炸开，再磁吸落位 Wave 列队 */
function getScatterVector(offset: number, seed: number) {
  const goldenAngle = 2.399963229728653;
  const a = (offset + 0.5) * goldenAngle + seed * 0.42;
  const dist = 290 + (Math.abs(offset) % 4) * 120 + (seed % 3) * 38;
  const sx = Math.cos(a) * dist * 1.38;
  const sy = Math.sin(a) * dist * 0.88;
  const sz = 220 + ((Math.abs(offset) * 90 + seed * 40) % 280);
  const rx = ((offset * 37 + seed * 19) % 56) - 28;
  const ry = ((offset * 53 - seed * 23) % 72) - 36;
  const rz = ((offset * 29 + seed * 13) % 64) - 32;
  return { sx, sy, sz, rx, ry, rz };
}

/**
 * 油画写实复古书房 + 4 拍连续过场（拉抽屉 → 推进抽屉 → 光学爆炸 → 纯黑 DISC™ 碟片舞台）：
 * - Scene A (`room`)：极简无冗余文字的油画书房、CRT 电视内嵌真实交互 UI 与可点击旋钮、三格物理可拉出实木抽屉；
 * - Pull / Focus / Explode：实木抽屉物理滑出 → 急速冲入木抽屉内腔 → 光环与 28 道光束爆发，木抽屉炸裂消散；
 * - Scene B (`disc`)：纯黑 `#000` 空间内所有 3D 透明碟片盒磁吸归位为倾斜 Wave 列队，附带建筑标注线、机械刻度标尺与 Wave/Shelf 切换。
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
  const seqTimersRef = useRef<Array<ReturnType<typeof setTimeout>>>([]);
  const microBurstTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomWheelLockRef = useRef(0);
  const discWheelLockRef = useRef(0);
  const dragRef = useRef<{ active: boolean; startX: number; moved: boolean }>({
    active: false,
    startX: 0,
    moved: false,
  });

  const [seqPhase, setSeqPhase] = useState<SequencePhase>(station === 'disc' ? 'disc' : 'idle');
  const seqPhaseRef = useRef<SequencePhase>(seqPhase);
  seqPhaseRef.current = seqPhase;
  const prevStationRef = useRef<RoomStage>(station);
  const [pullingDrawerIdx, setPullingDrawerIdx] = useState<number | null>(null);
  const [microBurst, setMicroBurst] = useState(false);

  const [isPortrait, setIsPortrait] = useState(false);
  const [hoveredDrawer, setHoveredDrawer] = useState<number | null>(null);
  const [crtIndex, setCrtIndex] = useState(0);
  const [crtImgFailed, setCrtImgFailed] = useState(false);
  const [isTuning, setIsTuning] = useState(false);
  const [upperDialAngle, setUpperDialAngle] = useState(0);
  const [lowerDialAngle, setLowerDialAngle] = useState(0);

  // Scene B（纯黑 DISC™ 舞台）状态
  const [discView, setDiscView] = useState<'wave' | 'shelf'>('wave');
  const [caseIndex, setCaseIndex] = useState(0);
  const [dragDelta, setDragDelta] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const prevDrawerRef = useRef(activeDrawer);

  const clearSequenceTimers = useCallback(() => {
    seqTimersRef.current.forEach((id) => clearTimeout(id));
    seqTimersRef.current = [];
  }, []);

  const triggerTuneFlash = useCallback(() => {
    setIsTuning(true);
    if (tuningTimerRef.current) clearTimeout(tuningTimerRef.current);
    tuningTimerRef.current = setTimeout(() => setIsTuning(false), 185);
  }, []);

  // 清理全部定时器
  useEffect(() => {
    return () => {
      clearSequenceTimers();
      if (tuningTimerRef.current) clearTimeout(tuningTimerRef.current);
      if (microBurstTimerRef.current) clearTimeout(microBurstTimerRef.current);
    };
  }, [clearSequenceTimers]);

  // 响应外部 station 真正变化（避免点击抽屉刚设 seqPhase='pull' 时被 station='room' 误重置回 'idle'）
  useEffect(() => {
    if (prevStationRef.current === station) return;
    prevStationRef.current = station;

    if (station === 'room') {
      clearSequenceTimers();
      setSeqPhase('idle');
      setPullingDrawerIdx(null);
      setHoveredDrawer(null);
      setMicroBurst(false);
    } else if (station === 'disc' && seqPhaseRef.current === 'idle') {
      setSeqPhase('disc');
      setMicroBurst(true);
      if (microBurstTimerRef.current) clearTimeout(microBurstTimerRef.current);
      microBurstTimerRef.current = setTimeout(() => setMicroBurst(false), 240);
    }
  }, [station, clearSequenceTimers]);

  // 安全索引
  const safeDrawerIdx = drawers.length > 0 ? clamp(activeDrawer, 0, drawers.length - 1) : 0;
  const activeDrawerObj = drawers[safeDrawerIdx] ?? { id: 'empty', code: '01', title: '片库', items: [] };
  const previewDrawerIdx =
    station === 'room' && hoveredDrawer !== null && hoveredDrawer < drawers.length
      ? hoveredDrawer
      : safeDrawerIdx;
  const previewDrawerObj = drawers[previewDrawerIdx] ?? activeDrawerObj;
  const previewItems = previewDrawerObj.items;
  const safeCrtIdx =
    previewItems.length > 0
      ? hoveredDrawer !== null && station === 'room'
        ? 0
        : clamp(crtIndex, 0, previewItems.length - 1)
      : 0;
  const featuredItem = previewItems[safeCrtIdx];

  const drawerItems = activeDrawerObj.items;
  const safeCaseIdx = drawerItems.length > 0 ? clamp(caseIndex, 0, drawerItems.length - 1) : 0;
  const activeCaseItem = drawerItems[safeCaseIdx];

  // 启动 4 拍连续过场：拉抽屉 (0–360ms) → 实木抽屉滑出并冲入内腔 (360–1120ms) → 光学爆炸 (1120–1440ms) → 纯黑 DISC™ (1440ms+)
  const launchDrawerSequence = useCallback(
    (drawerIdx: number) => {
      if (seqPhaseRef.current !== 'idle' || drawers.length === 0) return;
      const targetIdx = clamp(drawerIdx, 0, drawers.length - 1);
      onDrawerChange(targetIdx);
      setCaseIndex(0);
      setHoveredDrawer(null);

      if (reducedMotion) {
        setPullingDrawerIdx(null);
        setSeqPhase('disc');
        onStationChange('disc');
        return;
      }

      clearSequenceTimers();
      setPullingDrawerIdx(clamp(targetIdx, 0, 2));
      setSeqPhase('pull');

      const tFocus = setTimeout(() => {
        setSeqPhase('focus');
      }, 360);

      const tExplode = setTimeout(() => {
        setSeqPhase('explode');
      }, 1120);

      const tDisc = setTimeout(() => {
        setSeqPhase('disc');
        onStationChange('disc');
      }, 1440);

      seqTimersRef.current = [tFocus, tExplode, tDisc];
    },
    [drawers.length, onDrawerChange, reducedMotion, clearSequenceTimers, onStationChange]
  );

  // 切换抽屉分类时，若已在纯黑 DISC™ 舞台则触发轻快 220ms 爆散归位
  useEffect(() => {
    if (prevDrawerRef.current !== activeDrawer) {
      prevDrawerRef.current = activeDrawer;
      setCrtIndex(0);
      setCaseIndex(0);
      triggerTuneFlash();

      if (seqPhaseRef.current === 'disc' && !reducedMotion) {
        setMicroBurst(true);
        if (microBurstTimerRef.current) clearTimeout(microBurstTimerRef.current);
        microBurstTimerRef.current = setTimeout(() => setMicroBurst(false), 220);
      }
    }
  }, [activeDrawer, reducedMotion, triggerTuneFlash]);

  useEffect(() => {
    const syncOrientation = () => {
      setIsPortrait(window.innerWidth < window.innerHeight);
    };
    syncOrientation();
    window.addEventListener('resize', syncOrientation);
    return () => window.removeEventListener('resize', syncOrientation);
  }, []);

  useEffect(() => {
    setCrtImgFailed(false);
  }, [featuredItem?.cover, imageProxyMode, customImageProxy]);

  useEffect(() => {
    if (crtIndex >= previewItems.length && previewItems.length > 0) setCrtIndex(0);
  }, [previewItems.length, crtIndex]);

  useEffect(() => {
    if (caseIndex >= drawerItems.length && drawerItems.length > 0) setCaseIndex(0);
  }, [drawerItems.length, caseIndex]);

  // 2.5D 阻尼视差（仅在书房静置态启用，直接写 CSS 变量保证 60 FPS）
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    if (reducedMotion || isModalOpen || seqPhase !== 'idle') {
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

    let rafId = 0;
    const tick = () => {
      const cur = pointerCurrentRef.current;
      const tgt = pointerTargetRef.current;
      cur.x += (tgt.x - cur.x) * 0.08;
      cur.y += (tgt.y - cur.y) * 0.08;

      root.style.setProperty('--px', `${(-cur.x * 11).toFixed(2)}px`);
      root.style.setProperty('--py', `${(-cur.y * 8.5).toFixed(2)}px`);
      root.style.setProperty('--rx', `${(-cur.y * 1.15).toFixed(3)}deg`);
      root.style.setProperty('--ry', `${(cur.x * 1.15).toFixed(3)}deg`);

      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [seqPhase, isModalOpen, reducedMotion]);

  // 轻量金色浮尘（仅书房阶段可见）
  useEffect(() => {
    const canvas = dustCanvasRef.current;
    if (!canvas || reducedMotion || seqPhase === 'disc') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    type Mote = { x: number; y: number; r: number; vx: number; vy: number; alpha: number; phase: number };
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

    const motes: Mote[] = Array.from({ length: 24 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: 0.7 + Math.random() * 1.8,
      vx: 0.06 + Math.random() * 0.14,
      vy: -0.05 - Math.random() * 0.11,
      alpha: 0.18 + Math.random() * 0.34,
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
        grad.addColorStop(0.5, `rgba(245, 190, 102, ${(a * 0.4).toFixed(3)})`);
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
  }, [reducedMotion, seqPhase]);

  // 键盘导航：Escape 从 disc 返回 room；Wave 模式 ←/→ 巡航
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'Escape' && station === 'disc') {
        e.preventDefault();
        onStationChange('room');
        return;
      }
      if (seqPhase === 'disc' && discView === 'wave' && drawerItems.length > 0) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setCaseIndex((i) => Math.min(drawerItems.length - 1, i + 1));
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setCaseIndex((i) => Math.max(0, i - 1));
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isModalOpen, station, onStationChange, seqPhase, discView, drawerItems.length]);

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

  const handleRoomWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isModalOpen || seqPhase !== 'idle') return;
    const now = performance.now();
    if (now - roomWheelLockRef.current < 480) return;
    if (e.deltaY > 28) {
      roomWheelLockRef.current = now;
      launchDrawerSequence(clamp(safeDrawerIdx, 0, 2));
    }
  };

  // 纯黑 DISC™ 舞台拖拽与滚轮
  const stepCase = useCallback(
    (next: number) => {
      if (drawerItems.length === 0) return;
      setCaseIndex(clamp(next, 0, drawerItems.length - 1));
    },
    [drawerItems.length]
  );

  const handleDiscPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (discView !== 'wave' || e.button !== 0 || seqPhase !== 'disc') return;
    dragRef.current = { active: true, startX: e.clientX, moved: false };
    setIsDragging(true);
    setDragDelta(0);
  };

  const handleDiscPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    if (Math.abs(dx) > 6) dragRef.current.moved = true;
    setDragDelta(dx);
  };

  const handleDiscPointerUp = () => {
    if (!dragRef.current.active) return;
    dragRef.current.active = false;
    setIsDragging(false);
    if (Math.abs(dragDelta) > 40) {
      const steps = Math.max(1, Math.round(Math.abs(dragDelta) / 115));
      stepCase(safeCaseIdx + (dragDelta < 0 ? steps : -steps));
    }
    setDragDelta(0);
  };

  const handleDiscWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (discView !== 'wave' || drawerItems.length <= 1 || isModalOpen || seqPhase !== 'disc') return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 10) return;
    const now = performance.now();
    if (now - discWheelLockRef.current < 130) return;
    discWheelLockRef.current = now;
    stepCase(safeCaseIdx + (delta > 0 ? 1 : -1));
  };

  const virtualCaseIndex = safeCaseIdx - dragDelta / 150;
  const visibleCases = useMemo(() => {
    const out: { item: ArchiveCaseItem; index: number }[] = [];
    const start = Math.max(0, safeCaseIdx - 6);
    const end = Math.min(drawerItems.length - 1, safeCaseIdx + 6);
    for (let i = start; i <= end; i++) {
      out.push({ item: drawerItems[i], index: i });
    }
    return out;
  }, [drawerItems, safeCaseIdx]);

  const rulerTicks = useMemo(() => {
    const total = drawerItems.length;
    if (total === 0) return [];
    const count = Math.min(total, 24);
    return Array.from({ length: count }, (_, i) => {
      const idx = count === 1 ? 0 : Math.round((i * (total - 1)) / (count - 1));
      return { tickIdx: i, itemIdx: idx, label: String(idx + 1).padStart(2, '0') };
    });
  }, [drawerItems.length]);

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

  // Scene A 相机：静置全景 vs 拉抽屉推进至对应木抽屉
  const overviewShiftX = isPortrait ? 3.8 : 0;
  const pullingSlot =
    pullingDrawerIdx !== null ? CABINET_DRAWER_SLOTS[pullingDrawerIdx] : CABINET_DRAWER_SLOTS[0];
  const sceneACameraStyle: CSSProperties =
    seqPhase === 'pull'
      ? {
          transformOrigin: `85.22% ${pullingSlot.centerY}`,
          transform: 'perspective(1400px) translate3d(0, 0, 0) scale(1.85)',
          opacity: 1,
          transition: 'transform 0.36s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.24s ease',
        }
      : seqPhase === 'focus' || seqPhase === 'explode' || seqPhase === 'disc'
        ? {
            transformOrigin: `85.22% ${pullingSlot.centerY}`,
            transform: 'perspective(1400px) translate3d(0, 0, 0) scale(2.15)',
            opacity: 0,
            pointerEvents: 'none',
            transition: 'transform 0.32s ease, opacity 0.22s ease',
          }
        : {
            transformOrigin: '50% 50%',
            transform: `perspective(1400px) translate3d(calc(var(--px, 0px) + ${overviewShiftX}%), var(--py, 0px), 0) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg)) scale(1.035)`,
            opacity: 1,
          };

  const isExploding = seqPhase === 'explode' || microBurst;
  const showRoom = seqPhase === 'idle' || seqPhase === 'pull';
  const showFocusDrawer = seqPhase === 'focus' || seqPhase === 'explode';
  const showDiscStage = seqPhase === 'explode' || seqPhase === 'disc';

  // 只在 rating 存在时显示极简星级副标题
  const crtRatingText =
    featuredItem?.badge && featuredItem.badge.includes('★') ? featuredItem.badge : '';

  return (
    <div
      ref={rootRef}
      className={cn('painterly-room-root', `phase-${seqPhase}`)}
      data-station={station}
      data-phase={seqPhase}
    >
      {/* Beat 1: Scene A — 极简油画书房 + CRT 电视 + 可物理滑出的胡桃木抽屉 */}
      <div
        className={cn('painterly-scene-layer', !showRoom && 'is-hidden')}
        onWheel={handleRoomWheel}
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

            {/* 实时嵌入 CRT 电视弧面玻璃内的极简交互影片屏 */}
            <div
              className={cn('painterly-crt-screen', isTuning && 'is-tuning')}
              onClick={() => {
                if (featuredItem && seqPhase === 'idle') {
                  onSelectCase(previewDrawerIdx, featuredItem);
                }
              }}
              role="button"
              tabIndex={showRoom ? 0 : -1}
              aria-label={featuredItem ? `播放 ${featuredItem.title}` : '复古电视屏幕'}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && featuredItem && seqPhase === 'idle') {
                  e.preventDefault();
                  onSelectCase(previewDrawerIdx, featuredItem);
                }
              }}
            >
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
                  <span className="text-lg font-semibold text-amber-50/90">
                    {featuredItem?.title ?? ''}
                  </span>
                </div>
              )}

              <div className="painterly-crt-vignette" aria-hidden="true" />
              <div className="painterly-crt-scanlines" aria-hidden="true" />
              <div className="painterly-crt-glass" aria-hidden="true" />
              <div className="painterly-crt-static" aria-hidden="true" />

              {/* 屏幕内顶部居中极简频道名 */}
              <div className="painterly-crt-top is-centered">
                <span className="painterly-crt-eyebrow">{previewDrawerObj.title}</span>
              </div>

              {/* 屏幕内底部切台箭头 + 标题 + 圆点（零冗余说明文字） */}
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
                    <div className="painterly-crt-title">{featuredItem?.title ?? ''}</div>
                    {crtRatingText && <div className="painterly-crt-sub">{crtRatingText}</div>}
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

            {/* 复古电视右侧上旋钮：换台（纯触感反馈，无浮层文字） */}
            <button
              type="button"
              className="painterly-dial-btn"
              style={{ left: '64.1%', top: '29.3%', width: '5.2%', height: '9.2%' }}
              aria-label="换台：下一部影片"
              onClick={handleUpperDialClick}
            >
              <span
                className="painterly-dial-ring"
                style={{ transform: `rotate(${upperDialAngle}deg)` }}
                aria-hidden="true"
              />
            </button>

            {/* 复古电视右侧下旋钮：切换频道 */}
            <button
              type="button"
              className="painterly-dial-btn"
              style={{ left: '64.1%', top: '40.2%', width: '5.2%', height: '9.2%' }}
              aria-label="切换片单频道"
              onClick={handleLowerDialClick}
            >
              <span
                className="painterly-dial-ring"
                style={{ transform: `rotate(${lowerDialAngle}deg)` }}
                aria-hidden="true"
              />
            </button>

            {/* 三格古董胡桃木抽屉：深色内腔阴影 + 裁剪实木滑出层 + 透明热区（零悬浮标签文字） */}
            {CABINET_DRAWER_SLOTS.map((slot, idx) => {
              const drawer = drawers[idx];
              if (!drawer) return null;
              const isHovered = hoveredDrawer === idx && seqPhase === 'idle';
              const isPulling = seqPhase === 'pull' && pullingDrawerIdx === idx;
              return (
                <div key={drawer.id} className="contents">
                  {/* 抽屉拉出后暴露出的深邃暗腔（仅点击拉开时显现） */}
                  <div
                    className={cn('painterly-drawer-recess', isPulling && 'is-visible')}
                    style={{
                      left: '77.05%',
                      top: slot.top,
                      width: '16.35%',
                      height: slot.height,
                    }}
                    aria-hidden="true"
                  />

                  {/* 裁剪自原图内缝的胡桃木抽屉面板（仅点击拉开时垂直向前滑出） */}
                  <div
                    className={cn('painterly-drawer-slice-wrap', isPulling && 'is-pulling')}
                    style={{
                      clipPath: slot.clipPath,
                      transformOrigin: slot.origin,
                    }}
                    aria-hidden="true"
                  >
                    <img
                      src="/scenes/cinema-room-hero.jpg"
                      alt=""
                      className="w-full h-full block select-none pointer-events-none"
                      draggable={false}
                    />
                  </div>

                  {/* 透明交互热区（悬停仅显现柔和暖光，无硬边框与切片位移） */}
                  <button
                    type="button"
                    className={cn('painterly-cabinet-drawer', isHovered && 'is-hovered')}
                    style={{
                      left: '77.05%',
                      top: slot.top,
                      width: '16.35%',
                      height: slot.height,
                    }}
                    aria-label={drawer.title}
                    onMouseEnter={() => {
                      if (seqPhase === 'idle') setHoveredDrawer(idx);
                    }}
                    onMouseLeave={() => setHoveredDrawer((cur) => (cur === idx ? null : cur))}
                    onFocus={() => {
                      if (seqPhase === 'idle') setHoveredDrawer(idx);
                    }}
                    onBlur={() => setHoveredDrawer((cur) => (cur === idx ? null : cur))}
                    onClick={() => launchDrawerSequence(idx)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Beat 2: 视角冲入拉开的实木抽屉内腔，随后爆散消融 */}
      {showFocusDrawer && (
        <div
          className={cn(
            'painterly-focus-layer',
            seqPhase === 'focus' && 'is-focusing',
            seqPhase === 'explode' && 'is-exploding'
          )}
          aria-hidden="true"
        >
          <div className="painterly-focus-camera">
            <div className="painterly-stage">
              <img
                src="/scenes/wooden-drawer-open.jpg"
                alt=""
                className="w-full h-full block select-none pointer-events-none"
                style={{ position: 'absolute', inset: 0, zIndex: 1 }}
                draggable={false}
              />

              {/* 抽屉内腔蓄能发光与紧压排列的透明碟片盒剪影 */}
              <div className="painterly-focus-pack">
                <div className="painterly-cavity-charge" />
                {FOCUS_PACK_OFFSETS.map((off) => {
                  const item = drawerItems[clamp(off + 3, 0, Math.max(drawerItems.length - 1, 0))];
                  return (
                    <div
                      key={off}
                      className="painterly-focus-disc"
                      style={{
                        transform: `translate3d(${off * 44}px, ${18 + Math.abs(off) * 4}px, ${-Math.abs(off) * 26}px) rotateY(-32deg) rotateX(10deg) scale(${(0.94 - Math.abs(off) * 0.04).toFixed(2)})`,
                        zIndex: 10 - Math.abs(off),
                      }}
                    >
                      {item ? (
                        <JewelCaseVisual
                          item={item}
                          imageProxyMode={imageProxyMode}
                          customImageProxy={customImageProxy}
                          compact
                        />
                      ) : (
                        <div className="painterly-focus-disc-blank" />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* 实木前唇遮挡层 */}
              <img
                src="/scenes/wooden-drawer-open.jpg"
                alt=""
                className="painterly-drawer-front-lip"
                draggable={false}
              />
            </div>
          </div>
        </div>
      )}

      {/* Beat 3: 突然爆炸 — 中心闪光 + 双层冲击波光环 + 28 道放射光束碎片 */}
      {seqPhase === 'explode' && !reducedMotion && (
        <div className="painterly-explosion-layer" aria-hidden="true">
          <div className="explosion-flash" />
          <div className="explosion-ring explosion-ring-1" />
          <div className="explosion-ring explosion-ring-2" />
          {EXPLOSION_SHARDS.map((s) => (
            <span
              key={s.id}
              className="explosion-shard"
              style={
                {
                  '--shard-angle': `${s.angle}deg`,
                  '--shard-len': `${s.len}px`,
                  '--shard-w': `${s.thickness}px`,
                  '--shard-color': s.tone,
                  '--shard-delay': `${s.delay}ms`,
                } as CSSProperties
              }
            />
          ))}
        </div>
      )}

      {/* Beat 4: 纯黑 DISC™ 碟片舞台（无木墙、无书房、只有碟片与瑞士极简档案栏） */}
      <div
        className={cn(
          'disc-void-stage',
          showDiscStage && 'is-active',
          seqPhase === 'explode' && 'is-exploding'
        )}
        aria-hidden={!showDiscStage}
      >
        {/* 右上角极简 Wave | Shelf 切换胶囊（桌面端自动避让右上 4 个图标） */}
        {seqPhase === 'disc' && (
          <div className="disc-void-view-toggle" role="tablist" aria-label="视图切换">
            <button
              type="button"
              role="tab"
              aria-selected={discView === 'wave'}
              onClick={() => setDiscView('wave')}
              className={cn('disc-void-toggle-btn', discView === 'wave' && 'is-active')}
            >
              Wave
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={discView === 'shelf'}
              onClick={() => setDiscView('shelf')}
              className={cn('disc-void-toggle-btn', discView === 'shelf' && 'is-active')}
            >
              Shelf
            </button>
          </div>
        )}

        {discView === 'wave' ? (
          <>
            <div
              className={cn('disc-void-wave-area', isDragging && 'is-dragging')}
              onPointerDown={handleDiscPointerDown}
              onPointerMove={handleDiscPointerMove}
              onPointerUp={handleDiscPointerUp}
              onPointerCancel={handleDiscPointerUp}
              onPointerLeave={handleDiscPointerUp}
              onWheel={handleDiscWheel}
            >
              {drawerItems.length === 0 ? (
                <p className="text-sm font-mono tracking-[0.2em] text-zinc-500">EMPTY ARCHIVE</p>
              ) : (
                <div className="disc-wave-track">
                  {visibleCases.map(({ item, index }) => {
                    const offset = index - virtualCaseIndex;
                    const abs = Math.abs(offset);
                    const isFocused = index === safeCaseIdx && !isDragging && !isExploding;

                    let tx: number;
                    let ty: number;
                    let tz: number;
                    let rx: number;
                    let ry: number;
                    let rz: number;
                    let scale: number;
                    let opacity: number;
                    let transition: string;

                    if (isExploding) {
                      const vec = getScatterVector(index - safeCaseIdx, activeDrawer + 1);
                      tx = vec.sx;
                      ty = vec.sy;
                      tz = vec.sz;
                      rx = vec.rx;
                      ry = vec.ry;
                      rz = vec.rz;
                      scale = 1.12;
                      opacity = seqPhase === 'explode' ? 1 : 0.72;
                      transition =
                        'transform 0.28s cubic-bezier(0.12, 0.92, 0.22, 1), opacity 0.2s ease';
                    } else {
                      tx = offset * 130 + (offset > 0 ? 18 : offset < 0 ? -18 : 0);
                      ty = isFocused ? -36 : Math.min(54, abs * 13 + offset * 4);
                      tz = isFocused ? 120 : -abs * 56;
                      ry = isFocused ? -12 : clamp(-36 - offset * 3.5, -56, -20);
                      rx = isFocused ? 2 : 5;
                      rz = 0;
                      scale = isFocused ? 1.09 : clamp(1 - abs * 0.055, 0.72, 1);
                      opacity = clamp(1 - abs * 0.15, 0.24, 1);
                      const stagger = Math.min(abs, 5) * 18;
                      transition = isDragging
                        ? 'opacity 0.2s ease'
                        : `transform 0.68s cubic-bezier(0.16, 1, 0.3, 1) ${stagger}ms, opacity 0.45s ease`;
                    }

                    const slotStyle: CSSProperties = {
                      transform: `translate3d(${tx.toFixed(1)}px, ${ty.toFixed(1)}px, ${tz.toFixed(1)}px) rotateY(${ry.toFixed(1)}deg) rotateX(${rx.toFixed(1)}deg) rotateZ(${rz.toFixed(1)}deg) scale(${scale.toFixed(3)})`,
                      opacity: Number(opacity.toFixed(2)),
                      zIndex: isFocused ? 60 : 40 - Math.round(abs * 5),
                      transition,
                    };

                    return (
                      <div
                        key={item.id}
                        className={cn('disc-jewel-slot', isFocused && 'is-pulled-out')}
                        style={slotStyle}
                        role="button"
                        tabIndex={seqPhase === 'disc' && isFocused ? 0 : -1}
                        aria-label={`${item.title}${isFocused ? '，点击开盒放映' : '，点击聚焦'}`}
                        onClick={() => {
                          if (dragRef.current.moved || seqPhase !== 'disc') return;
                          if (index === safeCaseIdx) {
                            onSelectCase(safeDrawerIdx, item);
                          } else {
                            stepCase(index);
                          }
                        }}
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === ' ') && seqPhase === 'disc') {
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

            {/* 底部精密刻度标尺与瑞士极简影片信息栏 */}
            {seqPhase === 'disc' && drawerItems.length > 0 && (
              <div className="disc-void-bottom">
                <div className="disc-ruler-wrap" aria-label="片库位置刻度">
                  <div className="disc-ruler-line" />
                  <div className="disc-ruler-ticks">
                    {rulerTicks.map((t) => {
                      const isNear =
                        Math.abs(t.itemIdx - safeCaseIdx) ===
                        Math.min(...rulerTicks.map((x) => Math.abs(x.itemIdx - safeCaseIdx)));
                      return (
                        <button
                          key={t.tickIdx}
                          type="button"
                          onClick={() => stepCase(t.itemIdx)}
                          className={cn('disc-ruler-tick', isNear && 'is-active')}
                          aria-label={`跳至第 ${t.itemIdx + 1} 盒`}
                        >
                          <span className="disc-ruler-label">{t.label}</span>
                          <span className="disc-ruler-mark" />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {activeCaseItem && (
                  <div className="disc-void-footer">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.14em] text-zinc-400 mb-1">
                        <span className="text-white font-semibold">
                          {String(safeCaseIdx + 1).padStart(2, '0')} /{' '}
                          {String(drawerItems.length).padStart(2, '0')}
                        </span>
                        <span>{activeCaseItem.code}</span>
                        {activeCaseItem.subtitle && (
                          <span className="text-zinc-500 truncate">{activeCaseItem.subtitle}</span>
                        )}
                      </div>
                      <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white truncate">
                        {activeCaseItem.title}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSelectCase(safeDrawerIdx, activeCaseItem)}
                        className="disc-open-cta"
                      >
                        <span>开盒放映</span>
                        <span aria-hidden="true">→</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => stepCase(safeCaseIdx - 1)}
                        disabled={safeCaseIdx <= 0}
                        className="disc-nav-btn"
                        aria-label="上一盒"
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        onClick={() => stepCase(safeCaseIdx + 1)}
                        disabled={safeCaseIdx >= drawerItems.length - 1}
                        className="disc-nav-btn"
                        aria-label="下一盒"
                      >
                        →
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        ) : (
          /* 纯黑 Shelf 网格视图 */
          <div className="disc-void-shelf scrollbar-thin">
            <div className="max-w-6xl mx-auto">
              {drawerItems.length === 0 ? (
                <p className="text-center text-sm font-mono tracking-[0.2em] text-zinc-500 py-24">
                  EMPTY ARCHIVE
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-5">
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
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono text-zinc-500">
                          <span>{item.code}</span>
                          {item.badge && <span className="text-amber-300">{item.badge}</span>}
                        </div>
                        <p className="text-xs sm:text-sm font-medium text-zinc-100 truncate mt-0.5 group-hover:text-amber-200 transition-colors">
                          {item.title}
                        </p>
                        {item.subtitle && (
                          <p className="text-[11px] text-zinc-500 truncate mt-0.5">
                            {item.subtitle}
                          </p>
                        )}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* 轻量金色夕阳浮尘（仅书房与推进阶段可见） */}
      {!reducedMotion && seqPhase !== 'disc' && (
        <canvas ref={dustCanvasRef} className="painterly-dust-canvas" aria-hidden="true" />
      )}
    </div>
  );
}
