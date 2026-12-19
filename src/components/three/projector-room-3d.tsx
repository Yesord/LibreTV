'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ArchiveCaseItem } from '../disc-drawer-stage';
import {
  applyStudioEnvironment,
  loadRetroTvModel,
  loadWoodenCabinetModel,
  type RetroTvRig,
  type WoodenCabinetRig,
} from './build-models';
import { createDiscCaseTexture } from './textures';

export type CameraStation = 'overview' | 'drawer' | 'tv';

export interface RoomDrawerData {
  id: string;
  code: string;
  title: string;
  items: ArchiveCaseItem[];
}

interface ProjectorRoom3DProps {
  station: CameraStation;
  onStationChange: (next: CameraStation) => void;
  activeDrawer: number;
  onDrawerChange: (index: number) => void;
  drawers: RoomDrawerData[];
  onSelectCase: (drawerIndex: number, item: ArchiveCaseItem) => void;
  isModalOpen: boolean;
}

interface CaseEntry {
  drawerIndex: number;
  caseIndex: number;
  item: ArchiveCaseItem;
  mesh: THREE.Mesh;
  textures: THREE.Texture[];
  cancelLoad: () => void;
  currentY: number;
  currentRotX: number;
  currentScale: number;
}

interface HoverTooltip {
  x: number;
  y: number;
  title: string;
  sub: string;
  kind: 'case' | 'drawer' | 'tv';
}

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const CASE_SPACING_Z = 0.068;
const MAX_CASES_PER_DRAWER = 12;

/**
 * 全屏写实 Three.js 3D 复古电视 + 六格实木抽屉档案柜：
 * - 上方：CC0 Poly Haven `Television_01` 复古弧面双旋钮 CRT 电视（带实时荧光预览屏与漫射微光）
 * - 下方：CC0 Poly Haven `vintage_wooden_drawer_01` 六格实木抽屉柜（带黄铜拉手、索引卡标签）
 * - 抽屉内：透明亚克力 3D 碟片/胶卷盒如黑胶唱片般前后排列，拖拽/滚轮/方向键翻阅，悬停自动上浮并同步点亮 CRT 电视预览画面！
 */
export function ProjectorRoom3D({
  station,
  onStationChange,
  activeDrawer,
  onDrawerChange,
  drawers,
  onSelectCase,
  isModalOpen,
}: ProjectorRoom3DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [tooltip, setTooltip] = useState<HoverTooltip | null>(null);
  const [loading, setLoading] = useState(true);
  const [webglError, setWebglError] = useState(false);

  const stateRef = useRef({
    station,
    activeDrawer,
    drawers,
    isModalOpen,
    onStationChange,
    onDrawerChange,
    onSelectCase,
  });
  stateRef.current = {
    station,
    activeDrawer,
    drawers,
    isModalOpen,
    onStationChange,
    onDrawerChange,
    onSelectCase,
  };

  const tvRef = useRef<RetroTvRig | null>(null);
  const cabinetRef = useRef<WoodenCabinetRig | null>(null);
  const caseEntriesRef = useRef<CaseEntry[]>([]);
  const caseMeshesRef = useRef<THREE.Mesh[]>([]);
  const stackOffsetRef = useRef<number[]>([0, 0, 0, 0, 0, 0]);
  const stackTargetRef = useRef<number[]>([0, 0, 0, 0, 0, 0]);

  const clearDrawerCases = (cabinet: WoodenCabinetRig) => {
    for (const entry of caseEntriesRef.current) {
      entry.cancelLoad();
      entry.mesh.parent?.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      const mats = Array.isArray(entry.mesh.material)
        ? entry.mesh.material
        : [entry.mesh.material];
      mats.forEach((m) => m.dispose());
      entry.textures.forEach((t) => t.dispose());
    }
    for (const d of cabinet.drawers) {
      while (d.rackGroup.children.length > 0) {
        d.rackGroup.remove(d.rackGroup.children[0]);
      }
    }
    caseEntriesRef.current = [];
    caseMeshesRef.current = [];
  };

  const syncDrawersContent = (cabinet: WoodenCabinetRig, data: RoomDrawerData[]) => {
    clearDrawerCases(cabinet);

    const sideMat = new THREE.MeshStandardMaterial({
      color: 0xb8b2aa,
      metalness: 0.45,
      roughness: 0.2,
      transparent: true,
      opacity: 0.72,
    });
    const caseGeo = new THREE.BoxGeometry(0.36, 0.36, 0.022);

    const newEntries: CaseEntry[] = [];
    const newMeshes: THREE.Mesh[] = [];

    for (let dIdx = 0; dIdx < cabinet.drawers.length; dIdx++) {
      const rig = cabinet.drawers[dIdx];
      const info = data[dIdx];
      if (!info) continue;

      rig.tag.redraw(info.code, info.title);

      const items = info.items.slice(0, MAX_CASES_PER_DRAWER);
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const { texture, cancel } = createDiscCaseTexture({
          id: item.id,
          title: item.title,
          cover: item.cover,
          badge: item.badge,
          code: item.code,
        });
        const faceMat = new THREE.MeshStandardMaterial({
          map: texture,
          roughness: 0.24,
          metalness: 0.14,
        });
        const mesh = new THREE.Mesh(caseGeo.clone(), [
          sideMat.clone(),
          sideMat.clone(),
          sideMat.clone(),
          sideMat.clone(),
          faceMat,
          faceMat.clone(),
        ]);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.position.set(0, 0.2, 0);
        mesh.rotation.x = -0.14;
        mesh.userData = { interactKind: 'case', drawerIndex: dIdx, caseIndex: i };
        rig.rackGroup.add(mesh);

        newEntries.push({
          drawerIndex: dIdx,
          caseIndex: i,
          item,
          mesh,
          textures: [texture],
          cancelLoad: cancel,
          currentY: 0.2,
          currentRotX: -0.14,
          currentScale: 1,
        });
        newMeshes.push(mesh);
      }

      const maxStack = Math.max(0, (items.length - 1) * CASE_SPACING_Z);
      stackTargetRef.current[dIdx] = Math.min(maxStack, items.length > 2 ? CASE_SPACING_Z : 0);
      stackOffsetRef.current[dIdx] = stackTargetRef.current[dIdx];
    }

    sideMat.dispose();
    caseGeo.dispose();
    caseEntriesRef.current = newEntries;
    caseMeshesRef.current = newMeshes;
  };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglError(true);
      setLoading(false);
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0c0908);
    scene.fog = new THREE.FogExp2(0x0c0908, 0.12);

    const camera = new THREE.PerspectiveCamera(40, width / Math.max(height, 1), 0.1, 35);
    camera.position.set(0.28, 1.58, 3.05);

    const { envRT, pmrem, dustPoints } = applyStudioEnvironment(renderer, scene);

    // 温暖画廊三点布光
    const keySpot = new THREE.SpotLight(0xffe7c4, 18, 12, Math.PI / 3.2, 0.65, 1.3);
    keySpot.position.set(1.2, 4.2, 3.2);
    keySpot.target.position.set(0, 0.85, 0);
    keySpot.castShadow = true;
    keySpot.shadow.mapSize.set(1024, 1024);
    keySpot.shadow.bias = -0.0004;
    scene.add(keySpot, keySpot.target);

    const rimSpot = new THREE.SpotLight(0xfbbf24, 9.5, 10, Math.PI / 3, 0.8);
    rimSpot.position.set(-2.2, 2.8, -1.8);
    rimSpot.target.position.set(0, 1.0, 0);
    scene.add(rimSpot, rimSpot.target);

    const coolFill = new THREE.DirectionalLight(0x93c5fd, 0.55);
    coolFill.position.set(-2.5, 1.8, 2.2);
    scene.add(coolFill);

    let disposed = false;

    Promise.all([
      loadRetroTvModel(),
      loadWoodenCabinetModel(
        stateRef.current.drawers.map((d) => ({ code: d.code, title: d.title }))
      ),
    ])
      .then(([tv, cabinet]) => {
        if (disposed) {
          tv.crt.dispose();
          return;
        }
        cabinet.group.position.set(0, 0, 0);
        scene.add(cabinet.group);

        // 将 CC0 复古 CRT 电视稳稳放置在实木六抽屉柜顶面！
        tv.group.position.set(-0.08, 1.09, -0.02);
        tv.group.scale.setScalar(1.62);
        tv.group.rotation.y = 0.08;
        scene.add(tv.group);

        tvRef.current = tv;
        cabinetRef.current = cabinet;
        syncDrawersContent(cabinet, stateRef.current.drawers);
        setLoading(false);
      })
      .catch((err) => {
        console.error('[NolenTV] 加载 3D 模型失败:', err);
        if (!disposed) {
          setWebglError(true);
          setLoading(false);
        }
      });

    // 射线拾取 + 抽屉翻片交互
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-10, -10);
    let normMouseX = 0.5;
    let normMouseY = 0.5;
    let hoveredKind: 'none' | 'case' | 'drawer' | 'cabinet' | 'tv' = 'none';
    let hoveredDrawerIdx = -1;
    let hoveredCaseEntry: CaseEntry | null = null;
    let lastPreviewId = '';
    let lastIdleRedraw = 0;
    let dragActive = false;
    let dragStart = 0;
    let dragStartOffset = 0;
    let dragMoved = false;
    let lastTooltipSig = '';
    const tempVec = new THREE.Vector3();

    const updatePointer = (clientX: number, clientY: number) => {
      const rect = renderer.domElement.getBoundingClientRect();
      normMouseX = clamp((clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
      normMouseY = clamp((clientY - rect.top) / Math.max(rect.height, 1), 0, 1);
      pointerNdc.x = normMouseX * 2 - 1;
      pointerNdc.y = -(normMouseY * 2 - 1);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (stateRef.current.isModalOpen) return;
      updatePointer(e.clientX, e.clientY);

      if (dragActive && stateRef.current.station === 'drawer') {
        const dy = e.clientY - dragStart;
        if (Math.abs(dy) > 5) dragMoved = true;
        const dIdx = stateRef.current.activeDrawer;
        const count = Math.min(
          MAX_CASES_PER_DRAWER,
          stateRef.current.drawers[dIdx]?.items.length ?? 0
        );
        const maxStack = Math.max(0, (count - 1) * CASE_SPACING_Z);
        stackTargetRef.current[dIdx] = clamp(dragStartOffset - dy * 0.0028, 0, maxStack);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current.isModalOpen || e.button !== 0) return;
      updatePointer(e.clientX, e.clientY);
      dragActive = true;
      dragMoved = false;
      dragStart = e.clientY;
      dragStartOffset = stackTargetRef.current[stateRef.current.activeDrawer] ?? 0;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragActive) return;
      dragActive = false;
      if (dragMoved || stateRef.current.isModalOpen) return;
      const cabinet = cabinetRef.current;
      const tv = tvRef.current;
      if (!cabinet || !tv) return;

      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);
      const { station: curStation, activeDrawer: curDrawer } = stateRef.current;

      if (curStation === 'drawer') {
        const activeMeshes = caseMeshesRef.current.filter(
          (m) => m.userData.drawerIndex === curDrawer
        );
        const caseHits = raycaster.intersectObjects(activeMeshes, false);
        if (caseHits.length > 0) {
          const hitMesh = caseHits[0].object as THREE.Mesh;
          const entry = caseEntriesRef.current.find((c) => c.mesh === hitMesh);
          if (entry) {
            stateRef.current.onSelectCase(entry.drawerIndex, entry.item);
            return;
          }
        }
      }

      const hits = raycaster.intersectObjects([cabinet.group, tv.group], true);
      for (const hit of hits) {
        const k = hit.object.userData?.interactKind as string | undefined;
        if (k === 'drawer') {
          const idx = Number(hit.object.userData.drawerIndex ?? 0);
          stateRef.current.onDrawerChange(idx);
          stateRef.current.onStationChange('drawer');
          return;
        }
        if (k === 'cabinet') {
          stateRef.current.onStationChange('drawer');
          return;
        }
        if (k === 'tv') {
          stateRef.current.onStationChange('tv');
          return;
        }
      }
    };

    let wheelCooldown = 0;
    const onWheel = (e: WheelEvent) => {
      if (stateRef.current.isModalOpen) return;
      const { station: curStation, activeDrawer: curDrawer, drawers: curDrawers } = stateRef.current;

      if (curStation === 'drawer') {
        const count = Math.min(MAX_CASES_PER_DRAWER, curDrawers[curDrawer]?.items.length ?? 0);
        const maxStack = Math.max(0, (count - 1) * CASE_SPACING_Z);
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        stackTargetRef.current[curDrawer] = clamp(
          (stackTargetRef.current[curDrawer] ?? 0) + delta * 0.0012,
          0,
          maxStack
        );
        return;
      }

      const now = performance.now();
      if (now - wheelCooldown < 500 || Math.abs(e.deltaY) < 18) return;
      wheelCooldown = now;
      if (e.deltaY > 0 && curStation === 'overview') {
        stateRef.current.onStationChange('drawer');
      } else if (e.deltaY < 0 && curStation === 'tv') {
        stateRef.current.onStationChange('overview');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (stateRef.current.isModalOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const { station: curStation, activeDrawer: curDrawer, drawers: curDrawers } = stateRef.current;
      if (curStation === 'drawer') {
        const count = Math.min(MAX_CASES_PER_DRAWER, curDrawers[curDrawer]?.items.length ?? 0);
        const maxStack = Math.max(0, (count - 1) * CASE_SPACING_Z);
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          stackTargetRef.current[curDrawer] = clamp(
            (stackTargetRef.current[curDrawer] ?? 0) + CASE_SPACING_Z,
            0,
            maxStack
          );
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          stackTargetRef.current[curDrawer] = clamp(
            (stackTargetRef.current[curDrawer] ?? 0) - CASE_SPACING_Z,
            0,
            maxStack
          );
        } else if (e.key === 'Escape') {
          stateRef.current.onStationChange('overview');
        }
      }
    };

    const onResize = () => {
      const w = container.clientWidth || window.innerWidth;
      const h = container.clientHeight || window.innerHeight;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };

    renderer.domElement.addEventListener('pointermove', onPointerMove, { passive: true });
    renderer.domElement.addEventListener('pointerdown', onPointerDown, { passive: true });
    window.addEventListener('pointerup', onPointerUp, { passive: true });
    renderer.domElement.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);

    const currentLookAt = new THREE.Vector3(-0.02, 0.96, 0.02);
    const targetCamPos = new THREE.Vector3();
    const targetLookAt = new THREE.Vector3();

    let rafId = 0;
    let elapsed = 0;
    let last = performance.now();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      if (document.hidden) {
        last = now;
        return;
      }

      const dt = clamp((now - last) / 1000, 0.001, 0.05);
      last = now;
      elapsed += dt;

      dustPoints.rotation.y = Math.sin(elapsed * 0.08) * 0.08;
      dustPoints.position.y = Math.sin(elapsed * 0.24) * 0.05;

      const cabinet = cabinetRef.current;
      const tv = tvRef.current;
      const { station: curStation, activeDrawer: curDrawer, isModalOpen: modalOpen } = stateRef.current;

      // 射线拾取
      hoveredKind = 'none';
      hoveredDrawerIdx = -1;
      hoveredCaseEntry = null;

      if (!modalOpen && !dragActive && cabinet && tv) {
        raycaster.setFromCamera(pointerNdc, camera);
        if (curStation === 'drawer') {
          const activeMeshes = caseMeshesRef.current.filter(
            (m) => m.userData.drawerIndex === curDrawer
          );
          const caseHits = raycaster.intersectObjects(activeMeshes, false);
          if (caseHits.length > 0) {
            const hitMesh = caseHits[0].object as THREE.Mesh;
            const entry = caseEntriesRef.current.find((c) => c.mesh === hitMesh) ?? null;
            if (entry) {
              hoveredKind = 'case';
              hoveredCaseEntry = entry;
            }
          }
        }
        if (hoveredKind === 'none') {
          const hits = raycaster.intersectObjects([cabinet.group, tv.group], true);
          for (const hit of hits) {
            const k = hit.object.userData?.interactKind as string | undefined;
            if (k === 'drawer') {
              hoveredKind = 'drawer';
              hoveredDrawerIdx = Number(hit.object.userData.drawerIndex ?? -1);
              break;
            }
            if (k === 'cabinet') {
              hoveredKind = 'cabinet';
              break;
            }
            if (k === 'tv') {
              hoveredKind = 'tv';
              break;
            }
          }
        }
      }

      container.dataset.hover3d = hoveredKind !== 'none' ? 'true' : 'false';
      renderer.domElement.style.cursor = dragActive
        ? 'grabbing'
        : hoveredKind !== 'none'
          ? 'pointer'
          : 'default';

      // CRT 电视实时画面更新：悬停碟片盒即显示对应影片预览，否则呼吸待机信号
      if (tv) {
        if (hoveredCaseEntry) {
          if (lastPreviewId !== hoveredCaseEntry.item.id) {
            lastPreviewId = hoveredCaseEntry.item.id;
            tv.crt.renderPreview(
              hoveredCaseEntry.item.title,
              hoveredCaseEntry.item.badge,
              hoveredCaseEntry.item.cover
            );
          }
          tv.screenLight.intensity = 1.9 + Math.sin(elapsed * 8) * 0.1;
        } else {
          if (lastPreviewId !== '' || now - lastIdleRedraw > 95) {
            lastPreviewId = '';
            lastIdleRedraw = now;
            tv.crt.renderIdle(elapsed);
          }
          tv.screenLight.intensity = 1.2 + Math.sin(elapsed * 2.1) * 0.14;
        }
      }

      // 六格实木抽屉物理拉出 / 收回
      let activeCx = 0;
      let activeRowTop = true;
      if (cabinet) {
        const drawerEase = 1 - Math.exp(-6.5 * dt);
        for (let i = 0; i < cabinet.drawers.length; i++) {
          const d = cabinet.drawers[i];
          if (curStation === 'drawer' && i === curDrawer) {
            d.targetPull = 0.64;
            activeCx = d.cx;
            activeRowTop = i < 3;
          } else if (curStation !== 'drawer' && hoveredKind === 'drawer' && hoveredDrawerIdx === i) {
            d.targetPull = 0.08;
          } else {
            d.targetPull = 0;
          }
          d.currentPull += (d.targetPull - d.currentPull) * drawerEase;
          d.node.position.z = d.currentPull;

          stackOffsetRef.current[i] +=
            (stackTargetRef.current[i] - stackOffsetRef.current[i]) * (1 - Math.exp(-10 * dt));
        }

        // 抽屉内 3D 透明碟片盒（前后档案排列 + 边缘防穿模隐藏 + 悬停上浮）
        const caseEase = 1 - Math.exp(-11 * dt);
        for (const entry of caseEntriesRef.current) {
          const stackOff = stackOffsetRef.current[entry.drawerIndex] ?? 0;
          const localZ = entry.caseIndex * CASE_SPACING_Z - stackOff;
          const isHovered = hoveredCaseEntry === entry;

          const inBounds = localZ >= -0.34 && localZ <= 0.34;
          entry.mesh.visible = inBounds || isHovered;
          entry.mesh.position.z = localZ;

          const targetY = isHovered ? 0.45 : 0.2;
          const targetRotX = isHovered ? -0.02 : -0.14;
          const targetScale = isHovered ? 1.07 : 1;

          entry.currentY += (targetY - entry.currentY) * caseEase;
          entry.currentRotX += (targetRotX - entry.currentRotX) * caseEase;
          entry.currentScale += (targetScale - entry.currentScale) * caseEase;

          entry.mesh.position.y = entry.currentY;
          entry.mesh.rotation.x = entry.currentRotX;
          entry.mesh.scale.setScalar(entry.currentScale);
        }
      }

      // 3 工位平滑运镜 + 轻微鼠标视差
      const aspect = camera.aspect || 1;
      const isNarrow = aspect < 0.9;
      const px = (normMouseX - 0.5) * (modalOpen ? 0 : 0.26);
      const py = (0.5 - normMouseY) * (modalOpen ? 0 : 0.12);

      if (curStation === 'overview') {
        targetCamPos.set(0.28 + px, 1.58 + py, isNarrow ? 4.15 : 3.05);
        targetLookAt.set(-0.02, 0.96, 0.02);
      } else if (curStation === 'drawer') {
        targetCamPos.set(
          activeCx * 0.88 + 0.18 + px * 0.45,
          (activeRowTop ? 1.56 : 1.12) + py * 0.35,
          isNarrow ? 2.5 : activeRowTop ? 1.92 : 1.98
        );
        targetLookAt.set(activeCx, activeRowTop ? 0.84 : 0.42, 0.62);
      } else {
        targetCamPos.set(-0.04 + px * 0.45, 1.52 + py * 0.35, isNarrow ? 2.0 : 1.48);
        targetLookAt.set(-0.12, 1.44, 0.02);
      }

      const camEase = 1 - Math.exp(-4.2 * dt);
      camera.position.lerp(targetCamPos, camEase);
      currentLookAt.lerp(targetLookAt, camEase);
      camera.lookAt(currentLookAt);

      renderer.render(scene, camera);

      // 3D 空间锚定悬停提示
      let nextTip: HoverTooltip | null = null;
      if (!modalOpen && hoveredKind === 'case' && hoveredCaseEntry) {
        hoveredCaseEntry.mesh.getWorldPosition(tempVec);
        tempVec.y += 0.26;
        tempVec.project(camera);
        nextTip = {
          x: (tempVec.x * 0.5 + 0.5) * (container.clientWidth || width),
          y: (-tempVec.y * 0.5 + 0.5) * (container.clientHeight || height),
          title: hoveredCaseEntry.item.title,
          sub: hoveredCaseEntry.item.badge
            ? `${hoveredCaseEntry.item.badge} · 点击取出开盒`
            : '点击取出并开盒',
          kind: 'case',
        };
      } else if (!modalOpen && hoveredKind === 'drawer' && hoveredDrawerIdx >= 0 && cabinet) {
        const dData = stateRef.current.drawers[hoveredDrawerIdx];
        const dRig = cabinet.drawers[hoveredDrawerIdx];
        tempVec.set(dRig.cx, dRig.floorY + 0.25, dRig.currentPull + 0.48);
        tempVec.project(camera);
        nextTip = {
          x: (tempVec.x * 0.5 + 0.5) * (container.clientWidth || width),
          y: (-tempVec.y * 0.5 + 0.5) * (container.clientHeight || height),
          title: dData ? `${dData.code} · ${dData.title}` : '拉开实木抽屉',
          sub: '点击转动视角并拉出木质抽屉',
          kind: 'drawer',
        };
      } else if (!modalOpen && hoveredKind === 'tv' && curStation !== 'tv') {
        tempVec.set(-0.08, 1.88, 0.1);
        tempVec.project(camera);
        nextTip = {
          x: (tempVec.x * 0.5 + 0.5) * (container.clientWidth || width),
          y: (-tempVec.y * 0.5 + 0.5) * (container.clientHeight || height),
          title: '复古 CRT 3D 电视',
          sub: '点击推进镜头检视电视细节',
          kind: 'tv',
        };
      }

      const sig = nextTip
        ? `${nextTip.kind}|${nextTip.title}|${Math.round(nextTip.x / 3)}|${Math.round(nextTip.y / 3)}`
        : 'none';
      if (sig !== lastTooltipSig) {
        lastTooltipSig = sig;
        setTooltip(nextTip);
      }
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      if (cabinetRef.current) {
        clearDrawerCases(cabinetRef.current);
        cabinetRef.current.drawers.forEach((d) => d.tag.texture.dispose());
      }
      if (tvRef.current) {
        tvRef.current.crt.dispose();
      }
      envRT.dispose();
      pmrem.dispose();
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      tvRef.current = null;
      cabinetRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!cabinetRef.current) return;
    syncDrawersContent(cabinetRef.current, drawers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawers]);

  if (webglError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#0c0908] text-zinc-300 px-6 text-center">
        <div className="max-w-sm space-y-2">
          <p className="text-base font-semibold text-white">3D 电视与实木抽屉柜加载失败</p>
          <p className="text-xs text-zinc-400">请使用新版 Chrome、Safari 或 Edge 开启硬件加速后刷新页面。</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#0c0908]">
      {loading && (
        <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#0c0908] text-amber-200/85 font-mono text-xs tracking-[0.22em]">
          <span className="cinema-screen-dot" />
          <span>正在加载 3D 电视与实木抽屉柜...</span>
        </div>
      )}

      {tooltip && !loading && (
        <div
          className="room-tooltip-3d pointer-events-none"
          style={{ left: `${tooltip.x}px`, top: `${tooltip.y}px` }}
        >
          <div className="room-tooltip-title">{tooltip.title}</div>
          <div className="room-tooltip-sub">{tooltip.sub}</div>
        </div>
      )}
    </div>
  );
}
