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
import { buildImageCandidates, cn } from '@/lib/utils';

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

type Mode = 'room' | 'transition' | 'disc';

interface SlotPose {
  tx: number;
  ty: number;
  tz: number;
  rx: number;
  ry: number;
  rz: number;
  scale: number;
  opacity: number;
}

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

// 2 排紧压侧放透明碟片盒（后排 12 + 前排 14 = 26 盒，墙到墙铺满木抽屉内腔且大幅降低首帧挂载开销）
const PACKED_DRAWER_ROWS: Array<{
  id: string;
  count: number;
  top: string;
  leftStart: number;
  leftEnd: number;
  scale: number;
  ry: number;
  rx: number;
  brightness: number;
  zBase: number;
}> = [
  { id: 'back', count: 12, top: '23%', leftStart: 22.0, leftEnd: 78.0, scale: 0.78, ry: -65, rx: 13, brightness: 0.76, zBase: 10 },
  { id: 'front', count: 14, top: '37.5%', leftStart: 12.5, leftEnd: 87.5, scale: 1.0, ry: -62, rx: 10, brightness: 1.0, zBase: 40 },
];

const PACKED_CASE_SLOTS = PACKED_DRAWER_ROWS.flatMap((row) =>
  Array.from({ length: row.count }, (_, idx) => {
    const t = row.count === 1 ? 0.5 : idx / (row.count - 1);
    const left = row.leftStart + (row.leftEnd - row.leftStart) * t;
    const tiltJitter = ((idx * 7) % 5) - 2;
    return {
      key: `${row.id}-${idx}`,
      itemIdx: idx + (row.id === 'front' ? 5 : 0),
      left: `${left.toFixed(2)}%`,
      top: row.top,
      zIndex: row.zBase + (row.count - Math.abs(idx - Math.floor(row.count / 2))),
      transform: `translate(-50%, -18%) scale(${row.scale}) rotateY(${row.ry + tiltJitter}deg) rotateX(${row.rx}deg)`,
      opacity: row.brightness,
    };
  })
);

// 24 道确定性放射光学细线（单一 2D Canvas 爆发绘制，零 DOM style recalc）
const BURST_SHARDS = Array.from({ length: 24 }, (_, i) => {
  const angleRad = ((i * (360 / 24) + ((i % 3) - 1) * 3.5) * Math.PI) / 180;
  const len = 54 + ((i * 31) % 72);
  const w = i % 4 === 0 ? 2.6 : i % 2 === 0 ? 1.8 : 1.2;
  const color =
    i % 3 === 0 ? '#fde68a' : i % 3 === 1 ? '#ffffff' : '#67e8f9';
  return { id: i, cos: Math.cos(angleRad), sin: Math.sin(angleRad), len, w, color };
});

// 缓动与插值纯函数
const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 4);
const easeInCubic = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * c;
};
const easeOutQuad = (t: number) => {
  const c = clamp(t, 0, 1);
  return 1 - (1 - c) * (1 - c);
};
const easeOutQuint = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 5);
const easeOutExpo = (t: number) => {
  const c = clamp(t, 0, 1);
  return c === 1 ? 1 : 1 - Math.pow(2, -10 * c);
};
const quadBezier = (p0: number, p1: number, p2: number, u: number) => {
  const inv = 1 - u;
  return inv * inv * p0 + 2 * inv * u * p1 + u * u * p2;
};

/** 循环有符号偏移：让对角线从左上到右下始终铺满对称连续 */
function signedCyclicOffset(index: number, virtualCenter: number, total: number): number {
  if (total < 5) return index - virtualCenter;
  const half = Math.floor(total / 2);
  let d = (((index - virtualCenter) % total) + total) % total;
  if (d >= total - half) d -= total;
  return d;
}

/** 唯一共享的对角线槽位函数（左上 → 右下斜贯全屏，保证 rAF 交棒 0.00px 零跳变） */
function computeDiagonalSlot(d: number, isFocused: boolean): SlotPose {
  const abs = Math.abs(d);
  const tx = d * 124 + (d > 0 ? 18 : d < 0 ? -18 : 0);
  const ty = isFocused ? -44 : d * 42;
  const tz = isFocused ? 130 : -abs * 44;
  const rx = isFocused ? 4 : 10;
  const ry = isFocused ? -20 : clamp(-36 - d * 1.8, -46, -26);
  const rz = isFocused ? -6 : -8;
  const scale = isFocused ? 1.1 : clamp(1 - abs * 0.045, 0.72, 1);
  const opacity = abs > 4.6 ? clamp(1 - (abs - 4.6) * 1.25, 0, 1) : clamp(1 - abs * 0.12, 0.32, 1);
  return { tx, ty, tz, rx, ry, rz, scale, opacity };
}

/** 确定性 3D 二次贝塞尔爆炸顶点 */
function getBezierBurstApex(d: number, seed: number): SlotPose {
  const goldenAngle = 2.399963229728653;
  const a = (d + 0.35) * goldenAngle + seed * 0.55;
  const dist = 280 + (Math.abs(Math.round(d)) % 4) * 125 + (seed % 3) * 34;
  return {
    tx: Math.cos(a) * dist * 1.38,
    ty: Math.sin(a) * dist * 0.9,
    tz: 210 + ((Math.abs(Math.round(d)) * 84 + seed * 42) % 270),
    rx: ((Math.round(d) * 37 + seed * 19) % 52) - 26,
    ry: ((Math.round(d) * 53 - seed * 23) % 72) - 36,
    rz: ((Math.round(d) * 29 + seed * 13) % 60) - 30,
    scale: 1.16,
    opacity: 1,
  };
}

function formatSlotTransform(p: SlotPose): string {
  return `translate3d(${p.tx.toFixed(1)}px, ${p.ty.toFixed(1)}px, ${p.tz.toFixed(1)}px) rotateY(${p.ry.toFixed(1)}deg) rotateX(${p.rx.toFixed(1)}deg) rotateZ(${p.rz.toFixed(1)}deg) scale(${p.scale.toFixed(3)})`;
}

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

const TOTAL_SEQ_MS = 1750;

/**
 * 油画写实复古书房 + 单一 rAF 丝滑四拍过场 + 满柜侧放透明碟片盒 + 全屏对角线纯黑 DISC™ 舞台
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
  const roomLayerRef = useRef<HTMLDivElement>(null);
  const roomCameraRef = useRef<HTMLDivElement>(null);
  const focusLayerRef = useRef<HTMLDivElement>(null);
  const focusCameraRef = useRef<HTMLDivElement>(null);
  const cavityGlowRef = useRef<HTMLDivElement>(null);
  const burstCanvasRef = useRef<HTMLCanvasElement>(null);
  const discVoidRef = useRef<HTMLDivElement>(null);
  const dustCanvasRef = useRef<HTMLCanvasElement>(null);

  const sliceRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const recessRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const discSlotRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const seqRafRef = useRef<number | null>(null);
  const phaseAttrRef = useRef<string>(station === 'disc' ? 'disc' : 'idle');
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const pointerCurrentRef = useRef({ x: 0, y: 0 });
  const tuningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomWheelLockRef = useRef(0);
  const discWheelLockRef = useRef(0);
  const dragRef = useRef<{ active: boolean; startX: number; moved: boolean }>({
    active: false,
    startX: 0,
    moved: false,
  });

  const [mode, setMode] = useState<Mode>(station === 'disc' ? 'disc' : 'room');
  const modeRef = useRef<Mode>(mode);
  modeRef.current = mode;
  const prevStationRef = useRef<RoomStage>(station);
  const [pullingDrawerIdx, setPullingDrawerIdx] = useState<number | null>(null);

  const [isPortrait, setIsPortrait] = useState(false);
  const [hoveredDrawer, setHoveredDrawer] = useState<number | null>(null);
  const [crtIndex, setCrtIndex] = useState(0);
  const [crtImgFailed, setCrtImgFailed] = useState(false);
  const [isTuning, setIsTuning] = useState(false);
  const [upperDialAngle, setUpperDialAngle] = useState(0);
  const [lowerDialAngle, setLowerDialAngle] = useState(0);

  const [caseIndex, setCaseIndex] = useState(0);
  const [dragDelta, setDragDelta] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const prevDrawerRef = useRef(activeDrawer);

  const setPhaseAttr = useCallback((next: 'idle' | 'pull' | 'focus' | 'explode' | 'disc') => {
    if (phaseAttrRef.current === next) return;
    phaseAttrRef.current = next;
    rootRef.current?.setAttribute('data-phase', next);
  }, []);

  const stopSequenceRaf = useCallback(() => {
    if (seqRafRef.current !== null) {
      window.cancelAnimationFrame(seqRafRef.current);
      seqRafRef.current = null;
    }
  }, []);

  const triggerTuneFlash = useCallback(() => {
    setIsTuning(true);
    if (tuningTimerRef.current) clearTimeout(tuningTimerRef.current);
    tuningTimerRef.current = setTimeout(() => setIsTuning(false), 185);
  }, []);

  useEffect(() => {
    return () => {
      stopSequenceRaf();
      if (tuningTimerRef.current) clearTimeout(tuningTimerRef.current);
    };
  }, [stopSequenceRaf]);

  // 响应外部 station 真正切换（如点击 ← 返回书房、或 ⌘K 搜索直达碟片舞台）
  useEffect(() => {
    if (prevStationRef.current === station) return;
    prevStationRef.current = station;

    if (station === 'room') {
      stopSequenceRaf();
      setMode('room');
      setPullingDrawerIdx(null);
      setHoveredDrawer(null);
      setPhaseAttr('idle');
      // 清除 rAF 写入的内联过渡样式
      if (roomLayerRef.current) roomLayerRef.current.style.opacity = '';
      if (roomCameraRef.current) {
        roomCameraRef.current.style.transform = '';
        roomCameraRef.current.style.transformOrigin = '';
      }
      sliceRefs.current.forEach((el) => {
        if (!el) return;
        el.style.opacity = '0';
        el.style.transform = '';
      });
      recessRefs.current.forEach((el) => {
        if (el) el.style.opacity = '0';
      });
    } else if (station === 'disc' && modeRef.current === 'room') {
      setMode('disc');
      setPhaseAttr('disc');
    }
  }, [station, stopSequenceRaf, setPhaseAttr]);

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

  const drawerItemsRef = useRef(drawerItems);
  drawerItemsRef.current = drawerItems;

  // 切换抽屉分类时重置索引
  useEffect(() => {
    if (prevDrawerRef.current !== activeDrawer) {
      prevDrawerRef.current = activeDrawer;
      setCrtIndex(0);
      setCaseIndex(0);
      triggerTuneFlash();
    }
  }, [activeDrawer, triggerTuneFlash]);

  useEffect(() => {
    const syncOrientation = () => {
      setIsPortrait(window.innerWidth < window.innerHeight);
    };
    syncOrientation();
    window.addEventListener('resize', syncOrientation);
    return () => window.removeEventListener('resize', syncOrientation);
  }, []);

  // 预解码木抽屉特写底图，消除首次点击时的同步解码掉帧
  useEffect(() => {
    const img = new Image();
    img.src = '/scenes/wooden-drawer-open.jpg';
    img.decode?.().catch(() => {});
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

  // 单一 rAF 1750ms 丝滑时间轴（GPU transform/opacity 直写 DOM，零模糊、零卡顿、零交棒跳变）
  const launchDrawerSequence = useCallback(
    (drawerIdx: number) => {
      if (modeRef.current !== 'room' || drawers.length === 0) return;
      const targetIdx = clamp(drawerIdx, 0, drawers.length - 1);
      const slotIdx = clamp(targetIdx, 0, 2);
      const slot = CABINET_DRAWER_SLOTS[slotIdx];

      onDrawerChange(targetIdx);
      setCaseIndex(0);
      setHoveredDrawer(null);

      if (reducedMotion) {
        setPullingDrawerIdx(null);
        setMode('disc');
        setPhaseAttr('disc');
        onStationChange('disc');
        return;
      }

      stopSequenceRaf();
      setPullingDrawerIdx(slotIdx);
      setMode('transition');
      setPhaseAttr('pull');

      const seed = targetIdx + 1;
      const startTime = performance.now();
      let burstCleared = true;

      const tick = (now: number) => {
        const ms = now - startTime;

        // 更新语义化阶段属性（仅跨越阈值时写入 DOM attribute，零 React 重渲染）
        if (ms < 320) setPhaseAttr('pull');
        else if (ms < 1030) setPhaseAttr('focus');
        else if (ms < 1520) setPhaseAttr('explode');
        else setPhaseAttr('disc');

        // ---- Beat 1: 书房与内缝木抽屉滑出 (0 → 480ms) ----
        const roomLayer = roomLayerRef.current;
        const roomCam = roomCameraRef.current;
        const pullSlice = sliceRefs.current[slotIdx];
        const pullRecess = recessRefs.current[slotIdx];

        if (pullSlice && pullRecess) {
          const uPull = easeOutQuart(ms / 380);
          pullRecess.style.opacity = ms < 480 ? String(clamp(uPull * 2.4, 0, 1)) : '0';
          pullSlice.style.opacity = ms < 480 ? '1' : '0';
          pullSlice.style.transform = `translate3d(0, ${(uPull * 1.55).toFixed(3)}%, 0) scale(${(1 + uPull * 0.11).toFixed(4)})`;
        }
        if (roomCam) {
          const uZoom = easeInOutCubic(clamp(ms / 460, 0, 1));
          roomCam.style.transformOrigin = `85.22% ${slot.centerY}`;
          roomCam.style.transform = `perspective(1400px) translate3d(0, 0, 0) scale(${(1.035 + uZoom * 1.02).toFixed(4)})`;
        }
        if (roomLayer) {
          roomLayer.style.opacity = (1 - smoothstep(260, 480, ms)).toFixed(3);
        }

        // ---- Beat 2: 满载侧放碟片盒的实木抽屉滑出 → 稳住 → 加速冲入内腔 → 炸开消融 (260 → 1280ms) ----
        const focusLayer = focusLayerRef.current;
        const focusCam = focusCameraRef.current;
        const cavityGlow = cavityGlowRef.current;

        if (focusLayer) {
          const fOpacity =
            ms < 260
              ? 0
              : ms < 1040
                ? smoothstep(260, 450, ms)
                : 1 - smoothstep(1040, 1280, ms);
          focusLayer.style.opacity = fOpacity.toFixed(3);
        }
        if (focusCam && ms >= 240) {
          let fy = -15;
          let fs = 0.86;
          if (ms < 740) {
            const uOpen = easeOutQuart((ms - 260) / 480);
            fy = lerp(-15, 0, uOpen);
            fs = lerp(0.86, 1.03, uOpen);
          } else if (ms < 1050) {
            const uDive = easeInCubic((ms - 740) / 310);
            fy = lerp(0, 3.0, uDive);
            fs = lerp(1.03, 1.82, uDive);
          } else {
            const uBlow = easeOutQuad((ms - 1050) / 230);
            fy = 3.0;
            fs = lerp(1.82, 2.25, uBlow);
          }
          focusCam.style.transform = `translate3d(0, ${fy.toFixed(2)}%, 0) scale(${fs.toFixed(4)})`;
        }
        if (cavityGlow) {
          const gOpacity =
            ms < 700
              ? 0
              : ms < 1080
                ? smoothstep(700, 1050, ms)
                : 1 - smoothstep(1050, 1240, ms);
          const gScale = 0.4 + smoothstep(700, 1080, ms) * 1.25;
          cavityGlow.style.opacity = gOpacity.toFixed(3);
          cavityGlow.style.transform = `scale(${gScale.toFixed(3)})`;
        }

        // ---- Beat 3: 单一 1× DPR 2D Canvas 光学爆发 (1030 → 1540ms，零 DOM 样式重算) ----
        const burstCanvas = burstCanvasRef.current;
        if (burstCanvas) {
          const vw = window.innerWidth;
          const vh = window.innerHeight;
          if (burstCanvas.width !== vw || burstCanvas.height !== vh) {
            burstCanvas.width = vw;
            burstCanvas.height = vh;
          }
          const bCtx = burstCanvas.getContext('2d');
          if (bCtx) {
            if (ms >= 1030 && ms <= 1540) {
              burstCleared = false;
              const bp = clamp((ms - 1030) / 490, 0, 1);
              const cx = vw * 0.5;
              const cy = vh * 0.5;
              const vmax = Math.max(vw, vh);

              bCtx.clearRect(0, 0, vw, vh);

              // 中心光学闪爆
              const fo = bp < 0.14 ? bp / 0.14 : Math.max(0, 1 - (bp - 0.14) / 0.56);
              if (fo > 0.01) {
                const fRadius = vmax * (0.08 + easeOutExpo(bp) * 0.34);
                const grad = bCtx.createRadialGradient(cx, cy, 0, cx, cy, fRadius);
                grad.addColorStop(0, `rgba(255,255,255,${(fo * 0.92).toFixed(3)})`);
                grad.addColorStop(0.28, `rgba(253,230,138,${(fo * 0.72).toFixed(3)})`);
                grad.addColorStop(0.58, `rgba(103,232,249,${(fo * 0.28).toFixed(3)})`);
                grad.addColorStop(1, 'rgba(103,232,249,0)');
                bCtx.fillStyle = grad;
                bCtx.beginPath();
                bCtx.arc(cx, cy, fRadius, 0, Math.PI * 2);
                bCtx.fill();
              }

              // 双层冲击波光环
              const r1Alpha = Math.max(0, 1 - bp * 1.15);
              if (r1Alpha > 0.01) {
                bCtx.strokeStyle = `rgba(255,240,200,${(r1Alpha * 0.9).toFixed(3)})`;
                bCtx.lineWidth = 2;
                bCtx.beginPath();
                bCtx.arc(cx, cy, vmax * (0.02 + easeOutQuart(bp) * 0.42), 0, Math.PI * 2);
                bCtx.stroke();
              }
              const bp2 = clamp((bp - 0.08) / 0.92, 0, 1);
              const r2Alpha = Math.max(0, 1 - bp2 * 1.15);
              if (r2Alpha > 0.01) {
                bCtx.strokeStyle = `rgba(103,232,249,${(r2Alpha * 0.85).toFixed(3)})`;
                bCtx.lineWidth = 1.5;
                bCtx.beginPath();
                bCtx.arc(cx, cy, vmax * (0.015 + easeOutQuart(bp2) * 0.38), 0, Math.PI * 2);
                bCtx.stroke();
              }

              // 24 道放射光学细线
              const shardAlpha = clamp((1 - bp) * 1.35, 0, 1);
              if (shardAlpha > 0.01) {
                bCtx.globalAlpha = shardAlpha;
                bCtx.lineCap = 'round';
                const travel = bp * vmax * 0.56;
                const scaleLen = 0.3 + bp * 1.1;
                for (let i = 0; i < BURST_SHARDS.length; i++) {
                  const s = BURST_SHARDS[i];
                  const sx = cx + s.cos * travel;
                  const sy = cy + s.sin * travel;
                  const ex = sx + s.cos * s.len * scaleLen;
                  const ey = sy + s.sin * s.len * scaleLen;
                  bCtx.strokeStyle = s.color;
                  bCtx.lineWidth = s.w;
                  bCtx.beginPath();
                  bCtx.moveTo(sx, sy);
                  bCtx.lineTo(ex, ey);
                  bCtx.stroke();
                }
                bCtx.globalAlpha = 1;
              }
            } else if (!burstCleared) {
              burstCleared = true;
              bCtx.clearRect(0, 0, vw, vh);
            }
          }
        }

        // ---- Beat 4: 纯黑画布浮现 + 3D 二次贝塞尔炸散并磁吸落位对角线 (1030 → 1750ms) ----
        const discVoid = discVoidRef.current;
        if (discVoid) {
          discVoid.style.opacity = smoothstep(1030, 1170, ms).toFixed(3);
        }

        const items = drawerItemsRef.current;
        const total = items.length;
        const tNorm = clamp((ms - 1030) / (TOTAL_SEQ_MS - 1030), 0, 1);

        if (ms >= 1030 && total > 0) {
          for (let i = 0; i < total; i++) {
            const d = signedCyclicOffset(i, 0, total);
            if (Math.abs(d) > 4.8) continue;
            const item = items[i];
            const el = discSlotRefs.current.get(item.id);
            if (!el) continue;

            const isFocused = i === 0;
            const p0: SlotPose = {
              tx: d * 18,
              ty: -12,
              tz: -140,
              rx: 18,
              ry: -64,
              rz: 0,
              scale: 0.42,
              opacity: 0.85,
            };
            const p1 = getBezierBurstApex(d, seed);
            const p2 = computeDiagonalSlot(d, isFocused);

            const st = Math.min(Math.abs(d), 5) * 0.025;
            const ui = clamp((tNorm - st) / (1 - st), 0, 1);
            const u = easeOutQuint(ui);

            const pose: SlotPose = {
              tx: quadBezier(p0.tx, p1.tx, p2.tx, u),
              ty: quadBezier(p0.ty, p1.ty, p2.ty, u),
              tz: quadBezier(p0.tz, p1.tz, p2.tz, u),
              rx: quadBezier(p0.rx, p1.rx, p2.rx, u),
              ry: quadBezier(p0.ry, p1.ry, p2.ry, u),
              rz: quadBezier(p0.rz, p1.rz, p2.rz, u),
              scale: quadBezier(p0.scale, p1.scale, p2.scale, u),
              opacity: u < 0.2 ? lerp(0.75, 1, u / 0.2) : lerp(1, p2.opacity, (u - 0.2) / 0.8),
            };
            el.style.transform = formatSlotTransform(pose);
            el.style.opacity = pose.opacity.toFixed(3);
          }
        }

        if (ms < TOTAL_SEQ_MS) {
          seqRafRef.current = window.requestAnimationFrame(tick);
        } else {
          seqRafRef.current = null;
          setMode('disc');
          setPhaseAttr('disc');
          onStationChange('disc');
        }
      };

      seqRafRef.current = window.requestAnimationFrame(tick);
    },
    [drawers.length, onDrawerChange, reducedMotion, stopSequenceRaf, setPhaseAttr, onStationChange]
  );

  const overviewShiftX = isPortrait ? 3.8 : 0;

  // 2.5D 阻尼视差（直接写 roomCameraRef transform，静止后自动休眠 rAF，零 CSS 变量重算）
  useEffect(() => {
    const cam = roomCameraRef.current;
    if (!cam) return;

    if (reducedMotion || isModalOpen || mode !== 'room') {
      return;
    }

    const applyTransform = (cx: number, cy: number) => {
      cam.style.transform = `perspective(1400px) translate3d(calc(${(-cx * 11).toFixed(2)}px + ${overviewShiftX}%), ${(-cy * 8.5).toFixed(2)}px, 0) rotateX(${(-cy * 1.15).toFixed(3)}deg) rotateY(${(cx * 1.15).toFixed(3)}deg) scale(1.035)`;
    };

    let rafId = 0;
    const tick = () => {
      rafId = 0;
      if (modeRef.current !== 'room') return;
      const cur = pointerCurrentRef.current;
      const tgt = pointerTargetRef.current;
      const dx = tgt.x - cur.x;
      const dy = tgt.y - cur.y;
      if (Math.abs(dx) < 0.0005 && Math.abs(dy) < 0.0005) {
        cur.x = tgt.x;
        cur.y = tgt.y;
        applyTransform(cur.x, cur.y);
        return;
      }
      cur.x += dx * 0.09;
      cur.y += dy * 0.09;
      applyTransform(cur.x, cur.y);
      rafId = window.requestAnimationFrame(tick);
    };

    const wake = () => {
      if (!rafId && modeRef.current === 'room') {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const onMove = (e: PointerEvent) => {
      const nx = (e.clientX / Math.max(window.innerWidth, 1) - 0.5) * 2;
      const ny = (e.clientY / Math.max(window.innerHeight, 1) - 0.5) * 2;
      pointerTargetRef.current.x = clamp(nx, -1, 1);
      pointerTargetRef.current.y = clamp(ny, -1, 1);
      wake();
    };
    const onLeave = () => {
      pointerTargetRef.current.x = 0;
      pointerTargetRef.current.y = 0;
      wake();
    };

    applyTransform(pointerCurrentRef.current.x, pointerCurrentRef.current.y);
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerleave', onLeave);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerleave', onLeave);
    };
  }, [mode, isModalOpen, reducedMotion, overviewShiftX]);

  // 轻量金色浮尘（仅书房静置态运行，1× DPR + 预烘焙离屏光点精灵，零每帧 createRadialGradient）
  useEffect(() => {
    const canvas = dustCanvasRef.current;
    if (!canvas || reducedMotion || mode !== 'room' || isModalOpen) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 预烘焙 24×24 径向光晕精灵
    const sprite = document.createElement('canvas');
    sprite.width = 24;
    sprite.height = 24;
    const sCtx = sprite.getContext('2d');
    if (sCtx) {
      const g = sCtx.createRadialGradient(12, 12, 0, 12, 12, 12);
      g.addColorStop(0, 'rgba(255, 224, 152, 1)');
      g.addColorStop(0.5, 'rgba(245, 190, 102, 0.4)');
      g.addColorStop(1, 'rgba(245, 190, 102, 0)');
      sCtx.fillStyle = g;
      sCtx.fillRect(0, 0, 24, 24);
    }

    type Mote = { x: number; y: number; size: number; vx: number; vy: number; alpha: number; phase: number };
    let width = window.innerWidth;
    let height = window.innerHeight;

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, width);
      canvas.height = Math.max(1, height);
    };
    resize();

    const motes: Mote[] = Array.from({ length: 20 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      size: 6 + Math.random() * 10,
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
        ctx.globalAlpha = m.alpha * twinkle;
        const half = m.size * 0.5;
        ctx.drawImage(sprite, m.x - half, m.y - half, m.size, m.size);
      }
      ctx.globalAlpha = 1;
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
  }, [reducedMotion, mode, isModalOpen]);

  // 键盘循环切换与 Escape 返回书房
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
      if (mode === 'disc' && drawerItems.length > 1) {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setCaseIndex((i) => (i + 1) % drawerItems.length);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setCaseIndex((i) => (i - 1 + drawerItems.length) % drawerItems.length);
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isModalOpen, station, onStationChange, mode, drawerItems.length]);

  const stepCrt = useCallback(
    (delta: number) => {
      if (previewItems.length <= 1) return;
      triggerTuneFlash();
      setCrtIndex((i) => (i + delta + previewItems.length) % previewItems.length);
    },
    [previewItems.length, triggerTuneFlash]
  );

  const handleUpperDialClick = () => {
    if (modeRef.current !== 'room') return;
    setUpperDialAngle((a) => a + 30);
    stepCrt(1);
  };

  const handleLowerDialClick = () => {
    if (modeRef.current !== 'room' || drawers.length === 0) return;
    setLowerDialAngle((a) => a + 45);
    triggerTuneFlash();
    onDrawerChange((safeDrawerIdx + 1) % drawers.length);
  };

  const handleRoomWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (isModalOpen || modeRef.current !== 'room') return;
    const now = performance.now();
    if (now - roomWheelLockRef.current < 480) return;
    if (e.deltaY > 28) {
      roomWheelLockRef.current = now;
      launchDrawerSequence(clamp(safeDrawerIdx, 0, 2));
    }
  };

  // 纯黑对角线舞台循环拖拽与滚轮
  const stepCase = useCallback(
    (delta: number) => {
      if (drawerItems.length <= 1) return;
      setCaseIndex((i) => (i + delta + drawerItems.length * 100) % drawerItems.length);
    },
    [drawerItems.length]
  );

  const handleDiscPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || mode !== 'disc') return;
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
      stepCase(dragDelta < 0 ? steps : -steps);
    }
    setDragDelta(0);
  };

  const handleDiscWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (drawerItems.length <= 1 || isModalOpen || mode !== 'disc') return;
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(delta) < 10) return;
    const now = performance.now();
    if (now - discWheelLockRef.current < 130) return;
    discWheelLockRef.current = now;
    stepCase(delta > 0 ? 1 : -1);
  };

  const virtualCaseIndex = safeCaseIdx - dragDelta / 150;
  const crtRatingText =
    featuredItem?.badge && featuredItem.badge.includes('★') ? featuredItem.badge : '';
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

  return (
    <div
      ref={rootRef}
      className={cn('painterly-room-root', `mode-${mode}`)}
      data-station={station}
      data-phase={mode === 'disc' ? 'disc' : mode === 'room' ? 'idle' : phaseAttrRef.current}
    >
      {/* Beat 1: Scene A — 极简油画书房 + 内嵌 CRT 电视 + 内缝胡桃木抽屉 */}
      <div
        ref={roomLayerRef}
        className={cn('painterly-scene-layer', mode === 'disc' && 'is-hidden')}
        onWheel={handleRoomWheel}
      >
        <div
          ref={roomCameraRef}
          className="painterly-camera"
          style={{
            transformOrigin: '50% 50%',
            transform: `perspective(1400px) translate3d(${overviewShiftX}%, 0, 0) scale(1.035)`,
          }}
        >
          <div className="painterly-stage">
            <img
              src="/scenes/cinema-room-hero.jpg"
              alt="油画风格复古书房、实木桌上的 CRT 电视与三层胡桃木抽屉柜"
              className="w-full h-full block select-none pointer-events-none"
              draggable={false}
            />

            <div className="painterly-lamp-glow" aria-hidden="true" />

            {/* 嵌入 CRT 玻璃内的极简交互影片屏（移除顶部多余分类字） */}
            <div
              className={cn('painterly-crt-screen', isTuning && 'is-tuning')}
              onClick={() => {
                if (featuredItem && mode === 'room') {
                  onSelectCase(previewDrawerIdx, featuredItem);
                }
              }}
              role="button"
              tabIndex={mode === 'room' ? 0 : -1}
              aria-label={featuredItem ? `播放 ${featuredItem.title}` : '复古电视屏幕'}
              onKeyDown={(e) => {
                if ((e.key === 'Enter' || e.key === ' ') && featuredItem && mode === 'room') {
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

            {/* 复古电视右侧上下旋钮（无文字提示） */}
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

            {/* 三格古董胡桃木抽屉 */}
            {CABINET_DRAWER_SLOTS.map((slot, idx) => {
              const drawer = drawers[idx];
              if (!drawer) return null;
              const isHovered = hoveredDrawer === idx && mode === 'room';
              const isPulling = mode === 'transition' && pullingDrawerIdx === idx;
              return (
                <div key={drawer.id} className="contents">
                  <div
                    ref={(el) => {
                      recessRefs.current[idx] = el;
                    }}
                    className={cn('painterly-drawer-recess', isPulling && 'is-visible')}
                    style={{
                      left: '77.05%',
                      top: slot.top,
                      width: '16.35%',
                      height: slot.height,
                    }}
                    aria-hidden="true"
                  />

                  <div
                    ref={(el) => {
                      sliceRefs.current[idx] = el;
                    }}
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
                      if (mode === 'room') setHoveredDrawer(idx);
                    }}
                    onMouseLeave={() => setHoveredDrawer((cur) => (cur === idx ? null : cur))}
                    onFocus={() => {
                      if (mode === 'room') setHoveredDrawer(idx);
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

      {/* Beat 2: 实木抽屉特写（3 排共 42 盒侧放透明碟片盒铺满整个木抽屉内腔，由 rAF 驱动滑出 → 推进 → 消散） */}
      {mode === 'transition' && (
        <div ref={focusLayerRef} className="painterly-focus-layer" aria-hidden="true">
          <div ref={focusCameraRef} className="painterly-focus-camera">
            <div className="painterly-stage">
              <img
                src="/scenes/wooden-drawer-open.jpg"
                alt=""
                className="w-full h-full block select-none pointer-events-none"
                style={{ position: 'absolute', inset: 0, zIndex: 1 }}
                draggable={false}
              />

              {/* 梯形裁剪内腔：2 排 26 盒侧放透明碟片盒墙到墙铺满（零 SmartImage 状态挂载开销） */}
              <div className="painterly-focus-pack">
                {PACKED_CASE_SLOTS.map((s) => {
                  const coverItem =
                    drawerItems.length > 0 ? drawerItems[s.itemIdx % drawerItems.length] : undefined;
                  const directSrc = coverItem?.cover
                    ? buildImageCandidates(coverItem.cover, imageProxyMode, customImageProxy)[0]
                    : undefined;
                  return (
                    <div
                      key={s.key}
                      className="drawer-side-case"
                      style={{
                        left: s.left,
                        top: s.top,
                        zIndex: s.zIndex,
                        transform: s.transform,
                        opacity: s.opacity,
                      }}
                    >
                      <span className="drawer-side-spine" />
                      <span className="drawer-side-body">
                        {directSrc && (
                          <img
                            src={directSrc}
                            alt=""
                            loading="eager"
                            decoding="async"
                            referrerPolicy="no-referrer"
                            className="drawer-side-art"
                          />
                        )}
                      </span>
                    </div>
                  );
                })}
                <div ref={cavityGlowRef} className="painterly-cavity-charge" />
              </div>

              {/* 实木前唇与黄铜拉手遮挡层 */}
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

      {/* Beat 3: 单一 1× DPR 2D Canvas 光学爆发层（闪光 + 双层冲击波 + 24 道放射细线） */}
      {mode === 'transition' && !reducedMotion && (
        <canvas ref={burstCanvasRef} className="painterly-burst-canvas" aria-hidden="true" />
      )}

      {/* Beat 4: 纯黑 `#000` 全屏对角线透明碟片舞台（左上 → 右下循环贯通，零多余导航栏字） */}
      <div
        ref={discVoidRef}
        className={cn('disc-void-stage', mode === 'disc' && 'is-active')}
        style={mode === 'transition' ? { opacity: 0, pointerEvents: 'none' } : undefined}
        aria-hidden={mode === 'room'}
      >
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
            <p className="text-sm font-mono tracking-[0.2em] text-zinc-600">—</p>
          ) : (
            <div className="disc-wave-track">
              {drawerItems.map((item, index) => {
                const d = signedCyclicOffset(index, virtualCaseIndex, drawerItems.length);
                const abs = Math.abs(d);
                if (abs > 4.8) return null;
                const isFocused = index === safeCaseIdx && !isDragging && mode === 'disc';
                const pose = computeDiagonalSlot(d, isFocused);

                const slotStyle: CSSProperties = {
                  transform: formatSlotTransform(pose),
                  opacity: Number(pose.opacity.toFixed(3)),
                  zIndex: isFocused ? 60 : 40 - Math.round(abs * 5),
                  transition:
                    mode === 'transition'
                      ? 'none'
                      : isDragging
                        ? 'opacity 0.2s ease'
                        : 'transform 0.58s cubic-bezier(0.16, 1, 0.3, 1), opacity 0.42s ease',
                };

                return (
                  <div
                    key={item.id}
                    ref={(el) => {
                      if (el) discSlotRefs.current.set(item.id, el);
                      else discSlotRefs.current.delete(item.id);
                    }}
                    className={cn('disc-jewel-slot', isFocused && 'is-pulled-out')}
                    style={slotStyle}
                    role="button"
                    tabIndex={mode === 'disc' && isFocused ? 0 : -1}
                    aria-label={item.title}
                    onClick={() => {
                      if (dragRef.current.moved || mode !== 'disc') return;
                      if (index === safeCaseIdx) {
                        onSelectCase(safeDrawerIdx, item);
                      } else {
                        setCaseIndex(index);
                      }
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === ' ') && mode === 'disc') {
                        e.preventDefault();
                        onSelectCase(safeDrawerIdx, item);
                      }
                    }}
                  >
                    {isFocused && (item.badge || item.code) && (
                      <div className="disc-callout" aria-hidden="true">
                        <span className="disc-callout-dot" />
                        <span className="disc-callout-line" />
                        <div className="disc-callout-box">
                          <div className="disc-callout-primary">{item.badge || item.code}</div>
                          <div className="disc-callout-secondary">{item.code}</div>
                        </div>
                      </div>
                    )}

                    <JewelCaseVisual
                      item={item}
                      imageProxyMode={imageProxyMode}
                      customImageProxy={customImageProxy}
                      active={isFocused}
                      eager={abs <= 3.5}
                    />
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* 底部极简刻度尺（仅当前刻度显示数字）+ 片名与左右箭头 */}
        {mode === 'disc' && drawerItems.length > 0 && (
          <div className="disc-void-bottom">
            <div className="disc-ruler-wrap" aria-label="片库位置刻度">
              <div className="disc-ruler-line" />
              <div className="disc-ruler-ticks">
                {drawerItems.map((it, idx) => {
                  const isActive = idx === safeCaseIdx;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setCaseIndex(idx)}
                      className={cn('disc-ruler-tick', isActive && 'is-active')}
                      aria-label={`跳至第 ${idx + 1} 盒`}
                    >
                      <span className="disc-ruler-label">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="disc-ruler-mark" />
                    </button>
                  );
                })}
              </div>
            </div>

            {activeCaseItem && (
              <div className="disc-void-footer">
                <button
                  type="button"
                  onClick={() => onSelectCase(safeDrawerIdx, activeCaseItem)}
                  className="min-w-0 flex-1 text-left group"
                >
                  <div className="font-mono text-[10.5px] tracking-[0.16em] text-zinc-500 mb-0.5">
                    {String(safeCaseIdx + 1).padStart(2, '0')} /{' '}
                    {String(drawerItems.length).padStart(2, '0')}
                  </div>
                  <h2 className="text-2xl sm:text-4xl font-bold tracking-tight text-white truncate group-hover:text-amber-200 transition-colors">
                    {activeCaseItem.title}
                  </h2>
                </button>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => stepCase(-1)}
                    className="disc-nav-btn"
                    aria-label="上一盒"
                  >
                    ←
                  </button>
                  <button
                    type="button"
                    onClick={() => stepCase(1)}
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
      </div>

      {/* 轻量金色浮尘（仅书房静置态渲染运行） */}
      {!reducedMotion && mode === 'room' && !isModalOpen && (
        <canvas ref={dustCanvasRef} className="painterly-dust-canvas" aria-hidden="true" />
      )}
    </div>
  );
}
