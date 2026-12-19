'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { ArchiveCaseItem } from '../disc-drawer-stage';
import {
  buildArchiveCabinetModel,
  buildProjectorModel,
  buildStudioEnvironment,
  updateDrawerLabel,
  type ArchiveCabinetRig,
  type ProjectorRig,
} from './build-models';
import { createDiscCaseTexture } from './textures';

export type CameraStation = 'overview' | 'drawer' | 'projector';

export interface RoomDrawerData {
  id: string;
  code: string;
  title: string;
  sub: string;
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
  currentZ: number;
  currentRotX: number;
  currentScale: number;
}

interface HoverTooltip {
  x: number;
  y: number;
  title: string;
  sub: string;
  kind: 'case' | 'drawer' | 'projector';
}

const clamp = (v: number, min: number, max: number) => (v < min ? min : v > max ? max : v);
const CASE_SPACING = 0.72;
const MAX_CASES_PER_DRAWER = 14;

/**
 * 全屏交互式 Three.js 3D 放映室世界：
 * - 左侧：高精度 3D 电影放映机模型（双旋转 35mm 卷盘、光学镜头筒、体积丁达尔光束、发光插片槽）
 * - 右侧：3 层胡桃木+黄铜 3D 片库抽屉柜，视角转向抽屉时抽屉沿金属导轨物理拉出
 * - 抽屉内：真实 3D 透明胶卷/碟片盒横排陈列，支持拖拽/滚轮/方向键翻阅，悬停自动上浮抽出，点击开盒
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
  const [webglError, setWebglError] = useState(false);

  // 最新 props 镜像给 60fps 渲染循环读取，避免频繁重建 WebGL 场景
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

  const projectorRef = useRef<ProjectorRig | null>(null);
  const cabinetRef = useRef<ArchiveCabinetRig | null>(null);
  const caseEntriesRef = useRef<CaseEntry[]>([]);
  const caseMeshesRef = useRef<THREE.Mesh[]>([]);
  const rackScrollRef = useRef<[number, number, number]>([0, 0, 0]);
  const rackScrollTargetRef = useRef<[number, number, number]>([0, 0, 0]);

  // 清理单个抽屉内的旧 3D 碟片盒资源
  const clearDrawerCases = (cabinet: ArchiveCabinetRig) => {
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

  // 数据变更时同步更新 3D 抽屉铭牌与内部透明碟片盒
  const syncDrawersContent = (cabinet: ArchiveCabinetRig, data: RoomDrawerData[]) => {
    clearDrawerCases(cabinet);

    const sideMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      metalness: 0.45,
      roughness: 0.16,
      transparent: true,
      opacity: 0.72,
    });
    const caseGeo = new THREE.BoxGeometry(0.62, 0.62, 0.052);

    const newEntries: CaseEntry[] = [];
    const newMeshes: THREE.Mesh[] = [];

    for (let dIdx = 0; dIdx < cabinet.drawers.length; dIdx++) {
      const rig = cabinet.drawers[dIdx];
      const info = data[dIdx];
      if (!info) continue;

      updateDrawerLabel(rig, info.code, info.title, info.sub);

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
        mesh.position.set(i * CASE_SPACING, 0.24, 0.22);
        mesh.rotation.x = -0.26;
        mesh.userData = { interactKind: 'case', drawerIndex: dIdx, caseIndex: i };
        rig.rackGroup.add(mesh);

        newEntries.push({
          drawerIndex: dIdx,
          caseIndex: i,
          item,
          mesh,
          textures: [texture],
          cancelLoad: cancel,
          currentY: 0.24,
          currentZ: 0.22,
          currentRotX: -0.26,
          currentScale: 1,
        });
        newMeshes.push(mesh);
      }

      // 将抽屉内初始滚轮位置居中于前 3 盒
      const maxScroll = Math.max(0, (items.length - 1) * CASE_SPACING);
      const initial = Math.min(maxScroll, items.length > 2 ? CASE_SPACING : 0);
      rackScrollTargetRef.current[dIdx] = initial;
      rackScrollRef.current[dIdx] = initial;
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
      return;
    }

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070c);
    scene.fog = new THREE.FogExp2(0x060911, 0.068);

    const camera = new THREE.PerspectiveCamera(42, width / Math.max(height, 1), 0.1, 45);
    camera.position.set(0.15, 2.55, 6.2);

    // 影棚级三点布光 + 放映机青蓝边缘光 + 抽屉柜暖金画廊灯
    const ambient = new THREE.AmbientLight(0x263248, 0.95);
    scene.add(ambient);

    const hemi = new THREE.HemisphereLight(0x8ecae6, 0x1b1410, 0.72);
    scene.add(hemi);

    const keySpot = new THREE.SpotLight(0xffe7c2, 32, 18, Math.PI / 3.4, 0.55, 1.35);
    keySpot.position.set(0.6, 5.4, 4.6);
    keySpot.target.position.set(0.3, 0.8, 0.1);
    keySpot.castShadow = true;
    keySpot.shadow.mapSize.set(1024, 1024);
    keySpot.shadow.bias = -0.0005;
    scene.add(keySpot, keySpot.target);

    const lensRimLight = new THREE.PointLight(0x38bdf8, 8.5, 6.5);
    lensRimLight.position.set(-0.3, 1.25, 0.3);
    scene.add(lensRimLight);

    const cabinetGalleryLight = new THREE.PointLight(0xfbbf24, 7.5, 5.5);
    cabinetGalleryLight.position.set(1.45, 2.2, 1.25);
    scene.add(cabinetGalleryLight);

    const { dustPoints } = buildStudioEnvironment(scene);

    const projector = buildProjectorModel();
    projector.group.position.set(-1.35, 0, -0.35);
    projector.group.rotation.y = 0.34;
    scene.add(projector.group);
    projectorRef.current = projector;

    const cabinet = buildArchiveCabinetModel(
      stateRef.current.drawers.map((d) => ({ code: d.code, title: d.title, sub: d.sub }))
    );
    cabinet.group.position.set(1.38, 0, 0.05);
    cabinet.group.rotation.y = -0.22;
    scene.add(cabinet.group);
    cabinetRef.current = cabinet;

    syncDrawersContent(cabinet, stateRef.current.drawers);

    // 交互态：Pointer 射线拾取 + 抽屉内横拖翻片 + 滚轮镜头切换
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2(-10, -10);
    let normMouseX = 0.5;
    let normMouseY = 0.5;
    let hoveredKind: 'none' | 'case' | 'drawer' | 'cabinet' | 'projector' = 'none';
    let hoveredDrawerIdx = -1;
    let hoveredCaseEntry: CaseEntry | null = null;
    let dragActive = false;
    let dragStartX = 0;
    let dragStartScroll = 0;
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
        const dx = e.clientX - dragStartX;
        if (Math.abs(dx) > 6) dragMoved = true;
        const dIdx = stateRef.current.activeDrawer;
        const itemsCount = Math.min(
          MAX_CASES_PER_DRAWER,
          stateRef.current.drawers[dIdx]?.items.length ?? 0
        );
        const maxScroll = Math.max(0, (itemsCount - 1) * CASE_SPACING);
        rackScrollTargetRef.current[dIdx] = clamp(dragStartScroll - dx * 0.008, 0, maxScroll);
      }
    };

    const onPointerDown = (e: PointerEvent) => {
      if (stateRef.current.isModalOpen || e.button !== 0) return;
      updatePointer(e.clientX, e.clientY);
      dragActive = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartScroll = rackScrollTargetRef.current[stateRef.current.activeDrawer] ?? 0;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!dragActive) return;
      dragActive = false;
      if (dragMoved || stateRef.current.isModalOpen) return;

      updatePointer(e.clientX, e.clientY);
      raycaster.setFromCamera(pointerNdc, camera);

      const { station: curStation, activeDrawer: curDrawer } = stateRef.current;

      // 在抽屉视角下优先拾取 3D 胶卷/碟片盒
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

      // 拾取抽屉 / 柜体 / 放映机
      const bodyHits = raycaster.intersectObjects([cabinet.group, projector.group], true);
      for (const hit of bodyHits) {
        const kind = hit.object.userData?.interactKind as string | undefined;
        if (kind === 'drawer') {
          const dIdx = Number(hit.object.userData.drawerIndex ?? 0);
          stateRef.current.onDrawerChange(dIdx);
          stateRef.current.onStationChange('drawer');
          return;
        }
        if (kind === 'cabinet') {
          stateRef.current.onStationChange('drawer');
          return;
        }
        if (kind === 'projector') {
          stateRef.current.onStationChange('projector');
          return;
        }
      }
    };

    let wheelCooldown = 0;
    const onWheel = (e: WheelEvent) => {
      if (stateRef.current.isModalOpen) return;
      const { station: curStation, activeDrawer: curDrawer, drawers: curDrawers } = stateRef.current;

      if (curStation === 'drawer') {
        const itemsCount = Math.min(MAX_CASES_PER_DRAWER, curDrawers[curDrawer]?.items.length ?? 0);
        const maxScroll = Math.max(0, (itemsCount - 1) * CASE_SPACING);
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        rackScrollTargetRef.current[curDrawer] = clamp(
          (rackScrollTargetRef.current[curDrawer] ?? 0) + delta * 0.0045,
          0,
          maxScroll
        );
        return;
      }

      const now = performance.now();
      if (now - wheelCooldown < 500 || Math.abs(e.deltaY) < 18) return;
      wheelCooldown = now;
      if (e.deltaY > 0 && curStation === 'overview') {
        stateRef.current.onStationChange('drawer');
      } else if (e.deltaY < 0 && curStation === 'projector') {
        stateRef.current.onStationChange('overview');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (stateRef.current.isModalOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      const { station: curStation, activeDrawer: curDrawer, drawers: curDrawers } = stateRef.current;
      if (curStation === 'drawer') {
        const itemsCount = Math.min(MAX_CASES_PER_DRAWER, curDrawers[curDrawer]?.items.length ?? 0);
        const maxScroll = Math.max(0, (itemsCount - 1) * CASE_SPACING);
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          rackScrollTargetRef.current[curDrawer] = clamp(
            (rackScrollTargetRef.current[curDrawer] ?? 0) + CASE_SPACING,
            0,
            maxScroll
          );
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          rackScrollTargetRef.current[curDrawer] = clamp(
            (rackScrollTargetRef.current[curDrawer] ?? 0) - CASE_SPACING,
            0,
            maxScroll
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

    // 摄像机平滑阻尼状态
    const currentLookAt = new THREE.Vector3(0.05, 0.92, -0.25);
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

      const { station: curStation, activeDrawer: curDrawer, isModalOpen: modalOpen } = stateRef.current;

      // 1) 放映机双 35mm 卷盘旋转 + 丁达尔光束呼吸
      const reelSpeed = curStation === 'projector' ? 2.4 : 1.1;
      projector.leftReel.rotation.z -= reelSpeed * dt;
      projector.rightReel.rotation.z -= reelSpeed * 0.92 * dt;
      projector.beamMat.uniforms.uTime.value = elapsed;
      projector.beamMat.uniforms.uIntensity.value =
        curStation === 'projector' ? 0.56 : 0.42 + Math.sin(elapsed * 1.4) * 0.04;
      projector.slotGlowMat.opacity = 0.55 + 0.35 * Math.sin(elapsed * 2.8);
      projector.ledAmberMat.color.setHex(Math.sin(elapsed * 3.5) > 0 ? 0xfbbf24 : 0x78500d);

      // 2) 浮尘漂移
      dustPoints.rotation.y = Math.sin(elapsed * 0.08) * 0.08;
      dustPoints.position.y = Math.sin(elapsed * 0.25) * 0.06;

      // 3) 射线拾取（弹窗打开时不检测 hover）
      hoveredKind = 'none';
      hoveredDrawerIdx = -1;
      hoveredCaseEntry = null;

      if (!modalOpen && !dragActive) {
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
          const bodyHits = raycaster.intersectObjects([cabinet.group, projector.group], true);
          for (const hit of bodyHits) {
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
            if (k === 'projector') {
              hoveredKind = 'projector';
              break;
            }
          }
        }
      }

      container.dataset.hover3d = hoveredKind !== 'none' ? 'true' : 'false';
      renderer.domElement.style.cursor =
        dragActive ? 'grabbing' : hoveredKind !== 'none' ? 'pointer' : 'default';

      // 4) 3D 片库抽屉物理滑出 / 收回动画（含悬停预滑出反馈）
      const drawerEase = 1 - Math.exp(-6.2 * dt);
      for (let i = 0; i < cabinet.drawers.length; i++) {
        const d = cabinet.drawers[i];
        if (curStation === 'drawer' && i === curDrawer) {
          d.targetPull = 1.42;
        } else if (curStation !== 'drawer' && hoveredKind === 'drawer' && hoveredDrawerIdx === i) {
          d.targetPull = 0.16;
        } else {
          d.targetPull = 0;
        }
        d.currentPull += (d.targetPull - d.currentPull) * drawerEase;
        d.group.position.z = d.currentPull;

        // 黄铜拉手悬停微发光
        const lit =
          (curStation === 'drawer' && i === curDrawer) ||
          (hoveredKind === 'drawer' && hoveredDrawerIdx === i);
        d.handleMat.emissive.setHex(lit ? 0x5c3c08 : 0x000000);
        d.labelMat.emissive.setHex(lit ? 0x2a1c04 : 0x000000);

        // 抽屉内 3D 透明碟片盒滚动与悬停上浮抽出
        rackScrollRef.current[i] +=
          (rackScrollTargetRef.current[i] - rackScrollRef.current[i]) * (1 - Math.exp(-9.5 * dt));
      }

      const caseEase = 1 - Math.exp(-10.5 * dt);
      for (const entry of caseEntriesRef.current) {
        const scrollX = rackScrollRef.current[entry.drawerIndex] ?? 0;
        const localX = entry.caseIndex * CASE_SPACING - scrollX;
        const isHovered = hoveredCaseEntry === entry;

        // 超出抽屉左右边缘的碟片盒平滑隐入两侧深度
        const edgeDist = Math.abs(localX);
        entry.mesh.visible = edgeDist < 1.38 || isHovered;
        entry.mesh.position.x = localX;

        const targetY = isHovered ? 0.56 : 0.24 - Math.min(0.08, edgeDist * 0.04);
        const targetZ = isHovered ? 0.34 : 0.22 - edgeDist * 0.08;
        const targetRotX = isHovered ? -0.04 : -0.26;
        const targetScale = isHovered ? 1.12 : clamp(1 - edgeDist * 0.09, 0.84, 1);

        entry.currentY += (targetY - entry.currentY) * caseEase;
        entry.currentZ += (targetZ - entry.currentZ) * caseEase;
        entry.currentRotX += (targetRotX - entry.currentRotX) * caseEase;
        entry.currentScale += (targetScale - entry.currentScale) * caseEase;

        entry.mesh.position.y = entry.currentY;
        entry.mesh.position.z = entry.currentZ;
        entry.mesh.rotation.x = entry.currentRotX;
        entry.mesh.scale.setScalar(entry.currentScale);
      }

      // 5) 3D 摄像机多工位平滑运镜 + 细腻鼠标视差
      const aspect = camera.aspect || 1;
      const isNarrow = aspect < 0.9;
      const px = (normMouseX - 0.5) * (modalOpen ? 0 : 0.36);
      const py = (0.5 - normMouseY) * (modalOpen ? 0 : 0.16);

      if (curStation === 'overview') {
        targetCamPos.set(0.15 + px, 2.2 + py, isNarrow ? 7.6 : 5.55);
        targetLookAt.set(0.05, 0.92, -0.25);
      } else if (curStation === 'drawer') {
        const dRig = cabinet.drawers[curDrawer] ?? cabinet.drawers[0];
        const dy = dRig.baseY;
        targetCamPos.set(1.66 + px * 0.5, dy + 1.38 + py * 0.4, isNarrow ? 4.35 : 3.45);
        targetLookAt.set(1.26, dy + 0.04, 1.18);
      } else {
        targetCamPos.set(-1.12 + px * 0.55, 1.54 + py * 0.45, isNarrow ? 3.35 : 2.38);
        targetLookAt.set(-1.26, 0.84, -0.32);
      }

      const camEase = 1 - Math.exp(-4.2 * dt);
      camera.position.lerp(targetCamPos, camEase);
      currentLookAt.lerp(targetLookAt, camEase);
      camera.lookAt(currentLookAt);

      renderer.render(scene, camera);

      // 6) 更新 3D 锚定悬浮提示标签
      let nextTip: HoverTooltip | null = null;
      if (!modalOpen && hoveredKind === 'case' && hoveredCaseEntry) {
        hoveredCaseEntry.mesh.getWorldPosition(tempVec);
        tempVec.y += 0.46;
        tempVec.project(camera);
        const sx = (tempVec.x * 0.5 + 0.5) * (container.clientWidth || width);
        const sy = (-tempVec.y * 0.5 + 0.5) * (container.clientHeight || height);
        nextTip = {
          x: sx,
          y: sy,
          title: hoveredCaseEntry.item.title,
          sub: hoveredCaseEntry.item.badge
            ? `${hoveredCaseEntry.item.badge} · 点击取出开盒`
            : '点击取出并开盒',
          kind: 'case',
        };
      } else if (!modalOpen && hoveredKind === 'drawer' && hoveredDrawerIdx >= 0) {
        const dData = stateRef.current.drawers[hoveredDrawerIdx];
        const dRig = cabinet.drawers[hoveredDrawerIdx];
        dRig.group.getWorldPosition(tempVec);
        tempVec.z += 0.9;
        tempVec.y += 0.25;
        tempVec.project(camera);
        const sx = (tempVec.x * 0.5 + 0.5) * (container.clientWidth || width);
        const sy = (-tempVec.y * 0.5 + 0.5) * (container.clientHeight || height);
        nextTip = {
          x: sx,
          y: sy,
          title: dData ? `${dData.code} · ${dData.title}` : '拉开片库抽屉',
          sub: '点击转动视角并拉出抽屉',
          kind: 'drawer',
        };
      } else if (!modalOpen && hoveredKind === 'projector' && curStation !== 'projector') {
        projector.group.getWorldPosition(tempVec);
        tempVec.y += 1.95;
        tempVec.project(camera);
        const sx = (tempVec.x * 0.5 + 0.5) * (container.clientWidth || width);
        const sy = (-tempVec.y * 0.5 + 0.5) * (container.clientHeight || height);
        nextTip = {
          x: sx,
          y: sy,
          title: '35MM 电影放映机',
          sub: '点击推进镜头检视放映机',
          kind: 'projector',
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
      cancelAnimationFrame(rafId);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      clearDrawerCases(cabinet);
      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.Points) {
          obj.geometry?.dispose();
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          mats.forEach((m) => m?.dispose());
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
      projectorRef.current = null;
      cabinetRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 片单数据变化时热更新抽屉铭牌与 3D 碟片盒纹理
  useEffect(() => {
    if (!cabinetRef.current) return;
    syncDrawersContent(cabinetRef.current, drawers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawers]);

  if (webglError) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-[#05070c] text-zinc-300 px-6 text-center">
        <div className="max-w-sm space-y-2">
          <p className="text-base font-semibold text-white">当前浏览器暂不支持 3D WebGL 渲染</p>
          <p className="text-xs text-zinc-400">请使用新版 Chrome、Safari 或 Edge 开启硬件加速体验 3D 放映室。</p>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="fixed inset-0 w-screen h-screen overflow-hidden bg-[#05070c]">
      {/* 3D 空间锚定悬停提示签 */}
      {tooltip && (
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
