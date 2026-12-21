'use client';
/* eslint-disable @next/next/no-img-element */

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
} from 'react';
import type { ArchiveCaseItem } from '@/components/disc-drawer-stage';
import { ZzzFilmVaultStage } from '@/components/zzz-film-vault-stage';
import { SmartImage } from '@/components/smart-image';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';

export type RoomStage = 'room' | 'drawer' | 'disc';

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
  onSelectCase: (drawerIdx: number, item: ArchiveCaseItem, startOpen?: boolean) => void;
  isModalOpen?: boolean;
}

type Mode = 'room' | 'opening-drawer' | 'drawer' | 'exploding' | 'disc';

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

// 2 排铺满胡桃木抽屉内腔的写实立式铁皮锈迹胶卷盒（后排 11 盒 + 前排 12 盒 = 23 盒，每盒悬停顺滑抽出、点击切入选片舞台）
const CANISTER_TINTS = [
  'rgba(120, 62, 24, 0.14)',
  'rgba(32, 54, 62, 0.16)',
  'rgba(0, 0, 0, 0)',
  'rgba(155, 86, 30, 0.16)',
  'rgba(20, 26, 32, 0.18)',
  'rgba(92, 56, 28, 0.12)',
];

const PACKED_CANISTER_ROWS: Array<{
  id: 'back' | 'front';
  count: number;
  top: string;
  leftStart: number;
  leftEnd: number;
  scale: number;
  zBase: number;
  dim: number;
}> = [
  { id: 'back', count: 11, top: '22.5%', leftStart: 23.8, leftEnd: 76.2, scale: 0.78, zBase: 10, dim: 0.84 },
  { id: 'front', count: 12, top: '35.2%', leftStart: 17.6, leftEnd: 82.4, scale: 0.98, zBase: 40, dim: 1.0 },
];

const PACKED_CANISTER_SLOTS = PACKED_CANISTER_ROWS.flatMap((row) =>
  Array.from({ length: row.count }, (_, idx) => {
    const t = row.count === 1 ? 0.5 : idx / (row.count - 1);
    const left = row.leftStart + (row.leftEnd - row.leftStart) * t;
    const tiltDeg = (t - 0.5) * 6.5 + (((idx * 5) % 3) - 1) * 0.8;
    const itemIdx = row.id === 'front' ? idx : (idx + 6) % 12;
    return {
      key: `${row.id}-${idx}`,
      rowId: row.id,
      itemIdx,
      left: `${left.toFixed(2)}%`,
      top: row.top,
      scale: row.scale,
      tiltDeg: Number(tiltDeg.toFixed(2)),
      zIndex: row.zBase + (row.count - Math.abs(idx - Math.floor(row.count / 2))),
      dim: row.dim,
      tint: CANISTER_TINTS[(idx + (row.id === 'back' ? 2 : 0)) % CANISTER_TINTS.length],
    };
  })
);

// 与绝区零舞台同步的 6 组工业强调色（写实 → 绝区零斜切渐变转场直接使用当前抽屉主色）
const DRAWER_MORPH_COLORS = ['#D9F93D', '#FACC15', '#FF6B35', '#FBBF24', '#22D3EE', '#FB7185'];

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (edge0: number, edge1: number, x: number) => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};
const easeInOutCubic = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutQuart = (t: number) => 1 - Math.pow(1 - clamp(t, 0, 1), 4);
const easeInOutQuart = (t: number) => {
  const c = clamp(t, 0, 1);
  return c < 0.5 ? 8 * c * c * c * c : 1 - Math.pow(-2 * c + 2, 4) / 2;
};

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

const OPEN_DRAWER_MS = 640;
const MORPH_MS = 860;

/**
 * 油画写实复古书房 → 可交互满柜锈迹铁皮胶卷盒抽屉 → 点选任意铁盒触发绝区零风爆炸 → 绝区零胶卷选片舞台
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

  const seqRafRef = useRef<number | null>(null);
  const pointerTargetRef = useRef({ x: 0, y: 0 });
  const pointerCurrentRef = useRef({ x: 0, y: 0 });
  const tuningTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const roomWheelLockRef = useRef(0);

  const [mode, setMode] = useState<Mode>(
    station === 'disc' ? 'disc' : station === 'drawer' ? 'drawer' : 'room'
  );
  const modeRef = useRef<Mode>(mode);
  modeRef.current = mode;
  const prevStationRef = useRef<RoomStage>(station);

  const [pullingDrawerIdx, setPullingDrawerIdx] = useState<number | null>(null);
  const [hoveredCanisterKey, setHoveredCanisterKey] = useState<string | null>(null);
  const [burstingCanisterKey, setBurstingCanisterKey] = useState<string | null>(null);

  const [isPortrait, setIsPortrait] = useState(false);
  const [hoveredDrawer, setHoveredDrawer] = useState<number | null>(null);
  const [crtIndex, setCrtIndex] = useState(0);
  const [crtImgFailed, setCrtImgFailed] = useState(false);
  const [isTuning, setIsTuning] = useState(false);
  const [upperDialAngle, setUpperDialAngle] = useState(0);
  const [lowerDialAngle, setLowerDialAngle] = useState(0);

  const [caseIndex, setCaseIndex] = useState(0);
  const prevDrawerRef = useRef(activeDrawer);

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

  const resetRoomInlineStyles = useCallback(() => {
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
  }, []);

  const resetFocusInlineStyles = useCallback(() => {
    if (focusLayerRef.current) focusLayerRef.current.style.opacity = '';
    if (focusCameraRef.current) {
      focusCameraRef.current.style.transform = '';
      focusCameraRef.current.style.transformOrigin = '';
    }
    if (cavityGlowRef.current) {
      cavityGlowRef.current.style.opacity = '0';
      cavityGlowRef.current.style.transform = 'scale(0.4)';
    }
  }, []);

  // 响应外部 station 切换（返回书房 / 返回抽屉 / ⌘K 检索直达绝区零选片舞台）
  useEffect(() => {
    if (prevStationRef.current === station) return;
    prevStationRef.current = station;

    stopSequenceRaf();
    setBurstingCanisterKey(null);
    setHoveredCanisterKey(null);

    if (station === 'room') {
      setMode('room');
      setPullingDrawerIdx(null);
      setHoveredDrawer(null);
      resetRoomInlineStyles();
      resetFocusInlineStyles();
      if (discVoidRef.current) {
        discVoidRef.current.style.opacity = '';
        discVoidRef.current.style.transform = '';
        discVoidRef.current.style.clipPath = '';
      }
    } else if (station === 'drawer') {
      setMode('drawer');
      setPullingDrawerIdx(null);
      resetFocusInlineStyles();
      if (discVoidRef.current) {
        discVoidRef.current.style.opacity = '';
        discVoidRef.current.style.transform = '';
        discVoidRef.current.style.clipPath = '';
      }
    } else if (station === 'disc' && modeRef.current !== 'exploding') {
      setMode('disc');
      if (discVoidRef.current) {
        discVoidRef.current.style.opacity = '';
        discVoidRef.current.style.transform = '';
        discVoidRef.current.style.clipPath = '';
      }
    }
  }, [station, stopSequenceRaf, resetRoomInlineStyles, resetFocusInlineStyles]);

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

  useEffect(() => {
    if (prevDrawerRef.current !== activeDrawer) {
      prevDrawerRef.current = activeDrawer;
      setCrtIndex(0);
      setCaseIndex(0);
      setHoveredCanisterKey(null);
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

  // 预解码木抽屉与铁皮胶卷贴图，确保点击拉开与点盒爆炸零解码卡顿
  useEffect(() => {
    const assets = [
      '/scenes/wooden-drawer-open.jpg',
      '/scenes/film-canister-spine.jpg',
      '/scenes/film-canister-face.jpg',
      '/scenes/film-reel-metal.jpg',
    ];
    assets.forEach((src) => {
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => {});
    });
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

  // 阶段 1 → 阶段 2：拉开书房胡桃木抽屉，平滑推近并停在满柜铁皮胶卷盒的交互抽屉视图
  const openWalnutDrawer = useCallback(
    (drawerIdx: number) => {
      if (modeRef.current !== 'room' || drawers.length === 0) return;
      const targetIdx = clamp(drawerIdx, 0, drawers.length - 1);
      const slotIdx = clamp(targetIdx, 0, 2);
      const slot = CABINET_DRAWER_SLOTS[slotIdx];

      onDrawerChange(targetIdx);
      setHoveredDrawer(null);
      setHoveredCanisterKey(null);
      setBurstingCanisterKey(null);

      if (reducedMotion) {
        setPullingDrawerIdx(null);
        setMode('drawer');
        onStationChange('drawer');
        return;
      }

      stopSequenceRaf();
      setPullingDrawerIdx(slotIdx);
      setMode('opening-drawer');

      const startTime = performance.now();
      const tick = (now: number) => {
        const ms = now - startTime;

        const roomLayer = roomLayerRef.current;
        const roomCam = roomCameraRef.current;
        const pullSlice = sliceRefs.current[slotIdx];
        const pullRecess = recessRefs.current[slotIdx];

        if (pullSlice && pullRecess) {
          const uPull = easeOutQuart(ms / 340);
          pullRecess.style.opacity = ms < 440 ? String(clamp(uPull * 2.4, 0, 1)) : '0';
          pullSlice.style.opacity = ms < 440 ? '1' : '0';
          pullSlice.style.transform = `translate3d(0, ${(uPull * 1.6).toFixed(3)}%, 0) scale(${(1 + uPull * 0.11).toFixed(4)})`;
        }
        if (roomCam) {
          const uZoom = easeInOutCubic(clamp(ms / 440, 0, 1));
          roomCam.style.transformOrigin = `85.22% ${slot.centerY}`;
          roomCam.style.transform = `perspective(1400px) translate3d(0, 0, 0) scale(${(1.035 + uZoom * 0.96).toFixed(4)})`;
        }
        if (roomLayer) {
          roomLayer.style.opacity = (1 - smoothstep(230, 440, ms)).toFixed(3);
        }

        const focusLayer = focusLayerRef.current;
        const focusCam = focusCameraRef.current;
        if (focusLayer) {
          focusLayer.style.opacity = smoothstep(220, 420, ms).toFixed(3);
        }
        if (focusCam) {
          const uOpen = easeOutQuart(clamp((ms - 220) / (OPEN_DRAWER_MS - 220), 0, 1));
          const fy = lerp(-14, 0, uOpen);
          const fs = lerp(0.88, 1.0, uOpen);
          focusCam.style.transformOrigin = '50% 42%';
          focusCam.style.transform = `translate3d(0, ${fy.toFixed(2)}%, 0) scale(${fs.toFixed(4)})`;
        }

        if (ms < OPEN_DRAWER_MS) {
          seqRafRef.current = window.requestAnimationFrame(tick);
        } else {
          seqRafRef.current = null;
          setPullingDrawerIdx(null);
          if (focusLayerRef.current) focusLayerRef.current.style.opacity = '1';
          if (focusCameraRef.current) {
            focusCameraRef.current.style.transformOrigin = '50% 42%';
            focusCameraRef.current.style.transform = 'translate3d(0, 0%, 0) scale(1)';
          }
          setMode('drawer');
          onStationChange('drawer');
        }
      };

      seqRafRef.current = window.requestAnimationFrame(tick);
    },
    [drawers.length, onDrawerChange, reducedMotion, stopSequenceRaf, onStationChange]
  );

  // 阶段 2 → 阶段 3：写实油画抽屉 → 绝区零工业斜切 35mm 胶片剥离转场（像素级对齐 clip-path，丝滑 120fps）
  // 1) 0–220ms：选中 3D 铁皮胶卷盒立起拉出，写实胡桃木镜头平滑推近并泛起 35mm 暖钨丝胶片过曝；
  // 2) 180–800ms：一道倾斜的「古铜暖金晕染 | 35mm 电影胶片齿孔碳黑带 | 绝区零斜纹荧光色刃」由左向右横扫，
  //    绝区零选片舞台严格跟随斜切接缝同步剥离显现，实现写实风格 → 绝区零风格的无缝渐变过渡。
  const launchCanisterMorph = useCallback(
    (itemIdx: number, slotKey: string, e: MouseEvent<HTMLButtonElement>) => {
      if (modeRef.current !== 'drawer') return;
      const safeTarget = drawerItems.length > 0 ? itemIdx % drawerItems.length : 0;
      setCaseIndex(safeTarget);
      setHoveredCanisterKey(null);

      if (reducedMotion) {
        setMode('disc');
        onStationChange('disc');
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const vw = Math.max(window.innerWidth, 1);
      const vh = Math.max(window.innerHeight, 1);
      const originXPct = clamp(((rect.left + rect.width * 0.5) / vw) * 100, 18, 82);
      const originYPct = clamp(((rect.top + rect.height * 0.45) / vh) * 100, 18, 70);
      const accentHex = DRAWER_MORPH_COLORS[safeDrawerIdx % DRAWER_MORPH_COLORS.length] ?? '#D9F93D';

      stopSequenceRaf();
      setBurstingCanisterKey(slotKey);
      setMode('exploding');

      const startTime = performance.now();
      let canvasCleared = true;

      const tick = (now: number) => {
        const ms = now - startTime;
        const cw = Math.max(window.innerWidth, 1);
        const ch = Math.max(window.innerHeight, 1);

        // Beat 1: 写实胡桃木抽屉持续保持可见并平滑推近选中铁盒，等待斜切胶片刃将其物理剥离
        const focusLayer = focusLayerRef.current;
        const focusCam = focusCameraRef.current;
        if (focusCam) {
          const uZoom = easeInOutCubic(clamp(ms / 620, 0, 1));
          const fs = lerp(1.0, 1.38, uZoom);
          focusCam.style.transformOrigin = `${originXPct.toFixed(1)}% ${originYPct.toFixed(1)}%`;
          focusCam.style.transform = `translate3d(0, ${(-uZoom * 1.8).toFixed(2)}%, 0) scale(${fs.toFixed(4)})`;
        }
        if (focusLayer) {
          focusLayer.style.opacity = ms < 780 ? '1' : '0';
        }

        // 斜切接缝坐标：严格同步 Canvas 风格渐变刀刃与 discVoid 的 polygon clip-path
        const skew = ch * 0.26;
        const bladePad = cw * 0.16;
        const sweepStart = 170;
        const sweepEnd = 800;
        const rawSweep = clamp((ms - sweepStart) / (sweepEnd - sweepStart), 0, 1);
        const p = easeInOutQuart(rawSweep);
        const seamBotX = lerp(-skew - bladePad, cw + bladePad, p);
        const seamTopX = seamBotX + skew;

        // Beat 2: 绝区零选片舞台紧贴斜切接缝左侧同步揭幕（像素级零穿帮）
        const discVoid = discVoidRef.current;
        if (discVoid) {
          if (ms < sweepStart) {
            discVoid.style.opacity = '1';
            discVoid.style.transform = '';
            discVoid.style.clipPath = 'polygon(0px 0px, 0px 0px, 0px 100%, 0px 100%)';
          } else if (ms < sweepEnd) {
            const topCut = clamp(seamTopX, -20, cw + 40);
            const botCut = clamp(seamBotX, -20, cw + 40);
            discVoid.style.opacity = '1';
            discVoid.style.transform = '';
            discVoid.style.clipPath = `polygon(0px 0px, ${topCut.toFixed(1)}px 0px, ${botCut.toFixed(1)}px ${ch}px, 0px ${ch}px)`;
          } else {
            discVoid.style.opacity = '1';
            discVoid.style.transform = '';
            discVoid.style.clipPath = '';
          }
        }

        // Beat 3: 单一 1× DPR 2D Canvas 绘制「写实暖琥珀胶片 → 35mm 齿孔碳黑带 → 绝区零斜切主色刃」
        const morphCanvas = burstCanvasRef.current;
        if (morphCanvas) {
          if (morphCanvas.width !== cw || morphCanvas.height !== ch) {
            morphCanvas.width = cw;
            morphCanvas.height = ch;
          }
          const ctx = morphCanvas.getContext('2d');
          if (ctx) {
            if (ms >= 40 && ms <= sweepEnd + 20) {
              canvasCleared = false;
              ctx.clearRect(0, 0, cw, ch);

              // A) 写实侧前导 35mm 暖钨丝过曝柔光（仅在抽屉未剥离区域承接胡桃木油画暖色调）
              const warmAlpha =
                ms < 260
                  ? smoothstep(40, 230, ms) * 0.22
                  : (1 - smoothstep(260, 620, ms)) * 0.22;
              if (warmAlpha > 0.004) {
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(Math.max(0, seamTopX), 0);
                ctx.lineTo(cw, 0);
                ctx.lineTo(cw, ch);
                ctx.lineTo(Math.max(0, seamBotX), ch);
                ctx.closePath();
                ctx.clip();
                const warmGrad = ctx.createLinearGradient(0, 0, cw, ch);
                warmGrad.addColorStop(0, `rgba(255, 214, 138, ${warmAlpha.toFixed(3)})`);
                warmGrad.addColorStop(0.6, `rgba(205, 138, 62, ${(warmAlpha * 0.72).toFixed(3)})`);
                warmGrad.addColorStop(1, `rgba(42, 26, 14, ${(warmAlpha * 0.5).toFixed(3)})`);
                ctx.fillStyle = warmGrad;
                ctx.fillRect(0, 0, cw, ch);
                ctx.restore();
              }

              // B) 沿斜切接缝移动的多层写实→绝区零渐变刀刃
              if (ms >= sweepStart && ms <= sweepEnd) {
                const drawSlantStrip = (
                  offsetLeft: number,
                  offsetRight: number,
                  fill: string | CanvasGradient,
                  alpha = 1
                ) => {
                  if (alpha <= 0.004) return;
                  ctx.save();
                  ctx.globalAlpha = alpha;
                  ctx.fillStyle = fill;
                  ctx.beginPath();
                  ctx.moveTo(seamTopX + offsetLeft, 0);
                  ctx.lineTo(seamTopX + offsetRight, 0);
                  ctx.lineTo(seamBotX + offsetRight, ch);
                  ctx.lineTo(seamBotX + offsetLeft, ch);
                  ctx.closePath();
                  ctx.fill();
                  ctx.restore();
                };

                // 1. 最前缘写实暖金胶片光晕羽毛（平滑溶解写实木纹与工业切面）
                const haloW = Math.min(130, cw * 0.1);
                const haloGrad = ctx.createLinearGradient(
                  seamBotX + 6,
                  0,
                  seamBotX + 6 + haloW,
                  0
                );
                haloGrad.addColorStop(0, 'rgba(217, 152, 74, 0.58)');
                haloGrad.addColorStop(0.45, 'rgba(186, 118, 48, 0.24)');
                haloGrad.addColorStop(1, 'rgba(186, 118, 48, 0)');
                drawSlantStrip(6, 6 + haloW, haloGrad, 1);

                // 2. 古铜金属细边（衔接写实铁皮胶卷盒的氧化古铜色调）
                drawSlantStrip(4, 18, '#c78c46', 0.92);

                // 3. 中央 35mm 电影胶片碳黑骨架带（严密盖住接缝 seam=0）
                drawSlantStrip(-42, 10, '#101216', 1);

                // 4. 嵌在 35mm 碳黑胶片带内的 12 枚动态发光胶片齿孔（暖琥珀渐变为绝区零主色）
                const holeCount = 12;
                const stepY = ch / holeCount;
                const scrollOffset = p * stepY * 1.4;
                ctx.save();
                ctx.fillStyle = p < 0.45 ? '#e4a853' : accentHex;
                ctx.globalAlpha = 0.92;
                for (let i = -1; i <= holeCount; i++) {
                  const hy = i * stepY + (scrollOffset % stepY);
                  const tY = hy / ch;
                  const hx = lerp(seamTopX, seamBotX, tY) - 16;
                  ctx.fillRect(hx - 5, hy + stepY * 0.24, 10, stepY * 0.44);
                }
                ctx.restore();

                // 5. 绝区零标志性分区主色斜切刃（荧光酸橙 / 安全琥珀 / 工业橘）
                const accentW = Math.min(72, cw * 0.056);
                drawSlantStrip(-42 - accentW, -42, accentHex, 0.98);

                // 6. 主色刃内的倾斜工业斜纹刻度（绝区零标识性视觉语言）
                ctx.save();
                ctx.beginPath();
                ctx.moveTo(seamTopX - 42 - accentW, 0);
                ctx.lineTo(seamTopX - 42, 0);
                ctx.lineTo(seamBotX - 42, ch);
                ctx.lineTo(seamBotX - 42 - accentW, ch);
                ctx.closePath();
                ctx.clip();
                ctx.fillStyle = 'rgba(16, 18, 22, 0.24)';
                for (let y = -ch; y < ch * 2; y += 34) {
                  ctx.beginPath();
                  ctx.moveTo(seamTopX - 42 - accentW - 40, y);
                  ctx.lineTo(seamTopX - 30, y - 24);
                  ctx.lineTo(seamTopX - 30, y - 12);
                  ctx.lineTo(seamTopX - 42 - accentW - 40, y + 12);
                  ctx.closePath();
                  ctx.fill();
                }
                ctx.restore();

                // 7. 尾部高光锐利白线（利落收口进入绝区零选片舞台）
                drawSlantStrip(-42 - accentW - 5, -42 - accentW, '#ffffff', 0.85 * (1 - p * 0.35));
              }
            } else if (!canvasCleared) {
              canvasCleared = true;
              ctx.clearRect(0, 0, cw, ch);
            }
          }
        }

        if (ms < MORPH_MS) {
          seqRafRef.current = window.requestAnimationFrame(tick);
        } else {
          seqRafRef.current = null;
          setBurstingCanisterKey(null);
          if (discVoidRef.current) {
            discVoidRef.current.style.opacity = '1';
            discVoidRef.current.style.transform = '';
            discVoidRef.current.style.clipPath = '';
          }
          setMode('disc');
          onStationChange('disc');
        }
      };

      seqRafRef.current = window.requestAnimationFrame(tick);
    },
    [drawerItems.length, safeDrawerIdx, reducedMotion, stopSequenceRaf, onStationChange]
  );

  const overviewShiftX = isPortrait ? 3.8 : 0;

  // 2.5D 阻尼视差（仅书房静置态启用，静止后自动休眠 rAF）
  useEffect(() => {
    const cam = roomCameraRef.current;
    if (!cam) return;
    if (reducedMotion || isModalOpen || mode !== 'room') return;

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

  // 轻量金色浮尘（仅书房静置态渲染，1× DPR + 预烘焙精灵）
  useEffect(() => {
    const canvas = dustCanvasRef.current;
    if (!canvas || reducedMotion || mode !== 'room' || isModalOpen) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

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

  // 键盘导航与 Escape 逐级返回（绝区零选片舞台 → 铁皮胶卷抽屉 → 复古书房）
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isModalOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      if (e.key === 'Escape') {
        if (modeRef.current === 'disc') {
          e.preventDefault();
          onStationChange('drawer');
        } else if (modeRef.current === 'drawer') {
          e.preventDefault();
          onStationChange('room');
        }
        return;
      }
      if (modeRef.current === 'disc' && drawerItems.length > 1) {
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
  }, [isModalOpen, onStationChange, drawerItems.length]);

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
      openWalnutDrawer(clamp(safeDrawerIdx, 0, 2));
    }
  };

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

  // 当前在抽屉中悬停的铁皮胶卷盒预览信息
  const hoveredSlot = hoveredCanisterKey
    ? PACKED_CANISTER_SLOTS.find((s) => s.key === hoveredCanisterKey)
    : undefined;
  const hoveredCanisterItem =
    hoveredSlot && drawerItems.length > 0
      ? drawerItems[hoveredSlot.itemIdx % drawerItems.length]
      : undefined;

  const isTransitioning = mode === 'opening-drawer' || mode === 'exploding';
  const showDrawerLayer = mode === 'opening-drawer' || mode === 'drawer' || mode === 'exploding';
  const showVaultLayer = mode === 'exploding' || mode === 'disc';

  return (
    <div
      ref={rootRef}
      className={cn(
        'painterly-room-root',
        `mode-${mode}`,
        isTransitioning && 'mode-transition'
      )}
      data-station={station}
      data-phase={mode}
    >
      {/* Scene 1 — 极简油画复古书房 + 活态 CRT 电视 + 三格古董胡桃木抽屉 */}
      <div
        ref={roomLayerRef}
        className={cn(
          'painterly-scene-layer',
          mode !== 'room' && mode !== 'opening-drawer' && 'is-hidden'
        )}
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

            {/* 嵌入 CRT 玻璃内的交互影片屏 */}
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

            {/* 复古电视右侧上下旋钮 */}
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
              const isPulling = mode === 'opening-drawer' && pullingDrawerIdx === idx;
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
                    aria-label={`拉开 ${drawer.title} 抽屉`}
                    onMouseEnter={() => {
                      if (mode === 'room') setHoveredDrawer(idx);
                    }}
                    onMouseLeave={() => setHoveredDrawer((cur) => (cur === idx ? null : cur))}
                    onFocus={() => {
                      if (mode === 'room') setHoveredDrawer(idx);
                    }}
                    onBlur={() => setHoveredDrawer((cur) => (cur === idx ? null : cur))}
                    onClick={() => openWalnutDrawer(idx)}
                  />
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Scene 2 — 拉开的实木抽屉：墙到墙铺满写实铁皮锈迹胶卷盒，点击任意铁盒原地炸开进入选片舞台 */}
      {showDrawerLayer && (
        <div
          ref={focusLayerRef}
          className={cn(
            'painterly-focus-layer',
            mode === 'drawer' && 'is-interactive'
          )}
          style={mode === 'drawer' ? { opacity: 1 } : undefined}
        >
          <div
            ref={focusCameraRef}
            className="painterly-focus-camera"
            style={
              mode === 'drawer'
                ? { transform: 'translate3d(0, 0%, 0) scale(1)', transformOrigin: '50% 42%' }
                : undefined
            }
          >
            <div className="painterly-stage">
              <img
                src="/scenes/wooden-drawer-open.jpg"
                alt="拉开装满铁皮胶卷盒的胡桃木片库抽屉"
                className="w-full h-full block select-none pointer-events-none"
                style={{ position: 'absolute', inset: 0, zIndex: 1 }}
                draggable={false}
              />

              {/* 梯形裁剪内腔：2 排共 23 盒写实立式铁皮锈迹胶卷盒铺满抽屉，悬停顺滑抽出，点击切入绝区零选片舞台 */}
              <div className="painterly-focus-pack">
                {PACKED_CANISTER_SLOTS.map((s) => {
                  const filmItem =
                    drawerItems.length > 0 ? drawerItems[s.itemIdx % drawerItems.length] : undefined;
                  const isHov = mode === 'drawer' && hoveredCanisterKey === s.key;
                  const isBurst = burstingCanisterKey === s.key;
                  const liftY = isBurst ? -34 : isHov ? -24 : 0;
                  const scale = isBurst ? s.scale * 1.14 : isHov ? s.scale * 1.07 : s.scale;

                  return (
                    <button
                      key={s.key}
                      type="button"
                      disabled={mode !== 'drawer'}
                      onMouseEnter={() => {
                        if (mode === 'drawer') setHoveredCanisterKey(s.key);
                      }}
                      onMouseLeave={() =>
                        setHoveredCanisterKey((cur) => (cur === s.key ? null : cur))
                      }
                      onFocus={() => {
                        if (mode === 'drawer') setHoveredCanisterKey(s.key);
                      }}
                      onBlur={() =>
                        setHoveredCanisterKey((cur) => (cur === s.key ? null : cur))
                      }
                      onClick={(e) => launchCanisterMorph(s.itemIdx, s.key, e)}
                      className={cn(
                        'drawer-steel-canister',
                        s.rowId === 'back' && 'is-back-row',
                        isHov && 'is-hovered',
                        isBurst && 'is-bursting'
                      )}
                      style={{
                        left: s.left,
                        top: s.top,
                        zIndex: isBurst ? 95 : isHov ? 88 : s.zIndex,
                        opacity: isHov || isBurst ? 1 : s.dim,
                        transform: `translate(-50%, calc(-18% + ${liftY}px)) rotate(${s.tiltDeg}deg) scale(${scale.toFixed(3)})`,
                      }}
                      aria-label={
                        filmItem
                          ? `抽出 ${filmItem.title} 铁皮胶卷盒，进入绝区零选片舞台`
                          : '抽出铁皮胶卷盒'
                      }
                    >
                      <span className="drawer-canister-face">
                        <img
                          src="/scenes/film-canister-spine.jpg"
                          alt=""
                          loading="eager"
                          decoding="async"
                          draggable={false}
                          className="drawer-canister-tex"
                        />
                        <span
                          className="drawer-canister-tint"
                          style={{ background: s.tint }}
                          aria-hidden="true"
                        />
                        <span className="drawer-canister-ink">
                          {filmItem?.title ? filmItem.title.slice(0, 8) : '35MM 胶卷'}
                        </span>
                      </span>
                      <span className="drawer-canister-edge" aria-hidden="true" />
                    </button>
                  );
                })}

                <div ref={cavityGlowRef} className="painterly-cavity-charge" />
              </div>

              {/* 实木前唇与黄铜拉手遮挡层（pointer-events: none，使铁盒自然坐落于抽屉腔体内） */}
              <img
                src="/scenes/wooden-drawer-open.jpg"
                alt=""
                className="painterly-drawer-front-lip"
                draggable={false}
              />
            </div>
          </div>

          {/* 抽屉交互层叠 HUD：左上绝区零红橘返回键 + 顶部悬停胶卷标识 + 底部三格抽屉快切 */}
          {mode === 'drawer' && (
            <>
              <div className="drawer-hud-top-left">
                <button
                  type="button"
                  onClick={() => onStationChange('room')}
                  className="zzz-back-btn"
                  aria-label="合上抽屉返回书房"
                >
                  <span className="zzz-back-arrow">←</span>
                  <span>返回书房</span>
                </button>
                <span className="zzz-loc-pill">
                  <span className="zzz-loc-dot" />
                  <span>
                    {activeDrawerObj.code} · {activeDrawerObj.title}
                  </span>
                </span>
              </div>

              <div className="drawer-canister-callout" aria-live="polite">
                {hoveredCanisterItem ? (
                  <>
                    <span className="drawer-callout-code">{hoveredCanisterItem.code}</span>
                    <span className="drawer-callout-title">{hoveredCanisterItem.title}</span>
                    {hoveredCanisterItem.badge && (
                      <span className="drawer-callout-badge">{hoveredCanisterItem.badge}</span>
                    )}
                    <span className="drawer-callout-cta">抽出选片 ▶</span>
                  </>
                ) : (
                  <span className="drawer-callout-hint">
                    悬停抽出铁皮胶卷盒 · 点击切入胶卷放映库
                  </span>
                )}
              </div>

              <div className="drawer-hud-bottom" role="tablist" aria-label="切换片库抽屉">
                {drawers.slice(0, 6).map((d, idx) => (
                  <button
                    key={d.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === safeDrawerIdx}
                    onClick={() => onDrawerChange(idx)}
                    className={cn('drawer-switch-pill', idx === safeDrawerIdx && 'is-active')}
                  >
                    <span className="font-mono opacity-70">{d.code}</span>
                    <span>{d.title}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Scene 2.5 — 1× DPR 2D Canvas 绝区零式爆发特效层（以点击的铁皮胶卷盒为中心炸开） */}
      {mode === 'exploding' && !reducedMotion && (
        <canvas ref={burstCanvasRef} className="painterly-burst-canvas" aria-hidden="true" />
      )}

      {/* Scene 3 — 绝区零风格 × 写实/厚涂 35mm 胶卷选片舞台 */}
      {showVaultLayer && (
        <div
          ref={discVoidRef}
          className={cn('disc-void-stage', mode === 'disc' && 'is-active')}
          style={mode === 'exploding' ? { pointerEvents: 'none' } : undefined}
          aria-hidden={mode !== 'disc'}
        >
          <ZzzFilmVaultStage
            drawers={drawers}
            activeDrawerIdx={safeDrawerIdx}
            onDrawerChange={onDrawerChange}
            items={drawerItems}
            activeIndex={safeCaseIdx}
            onActiveIndexChange={setCaseIndex}
            onOpenCanister={(item, startOpen) => onSelectCase(safeDrawerIdx, item, startOpen)}
            onBackToDrawer={() => onStationChange('drawer')}
            onBackToRoom={() => onStationChange('room')}
            imageProxyMode={imageProxyMode}
            customImageProxy={customImageProxy}
            isActive={mode === 'disc' && !isModalOpen}
          />
        </div>
      )}

      {/* 轻量金色浮尘（仅书房静置态渲染） */}
      {!reducedMotion && mode === 'room' && !isModalOpen && (
        <canvas ref={dustCanvasRef} className="painterly-dust-canvas" aria-hidden="true" />
      )}
    </div>
  );
}
