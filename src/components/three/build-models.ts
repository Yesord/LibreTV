'use client';

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  createCrtScreenTexture,
  createDrawerCardTagTexture,
  type CrtScreenController,
} from './textures';

export interface RetroTvRig {
  group: THREE.Group;
  crt: CrtScreenController;
  screenMat: THREE.MeshBasicMaterial;
  screenLight: THREE.PointLight;
  cartridgeGroup: THREE.Group;
  cartridgeFaceMat: THREE.MeshStandardMaterial;
}

export interface WoodenDrawerRig {
  index: number;
  node: THREE.Object3D;
  rackGroup: THREE.Group;
  cx: number;
  floorY: number;
  currentPull: number;
  targetPull: number;
  tag: {
    canvas: HTMLCanvasElement;
    texture: THREE.CanvasTexture;
    redraw: (code: string, title: string) => void;
  };
}

export interface WoodenCabinetRig {
  group: THREE.Group;
  drawers: WoodenDrawerRig[];
}

const gltfLoader = new GLTFLoader();

function loadGltf(url: string): Promise<THREE.Group> {
  return new Promise((resolve, reject) => {
    gltfLoader.load(
      url,
      (gltf) => resolve(gltf.scene),
      undefined,
      (err) => reject(err)
    );
  });
}

/**
 * 配置影棚级真实环境光（RoomEnvironment IBL）+ 温暖胡桃木暗调地面 + 漂浮暖金微尘。
 * 让 Poly Haven 实木抽屉柜法线、黄铜拉手与复古 CRT 电视金属旋钮呈现写实高光反射。
 */
export function applyStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene
): { envRT: THREE.WebGLRenderTarget; pmrem: THREE.PMREMGenerator; dustPoints: THREE.Points } {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  const envRT = pmrem.fromScene(envScene, 0.04);
  envScene.dispose();
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.72;

  // 暖暗影棚哑光地面
  const floorGeo = new THREE.CircleGeometry(14, 64);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0x16110e,
    roughness: 0.88,
    metalness: 0.05,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = 0;
  floor.receiveShadow = true;
  scene.add(floor);

  // 160 颗温暖漂浮微尘粒子
  const count = 160;
  const positions = new Float32Array(count * 3);
  let seed = 7919;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (rand() - 0.5) * 6.5;
    positions[i * 3 + 1] = 0.25 + rand() * 3.1;
    positions[i * 3 + 2] = (rand() - 0.5) * 5.2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xfde68a,
    size: 0.022,
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  return { envRT, pmrem, dustPoints };
}

/**
 * 加载 CC0 Poly Haven 写实复古 CRT 电视（Television_01_1k.gltf），
 * 并贴合真实弧面玻璃曲率叠加可动态刷新的 CRT 荧光屏预览与微光投射！
 */
export async function loadRetroTvModel(): Promise<RetroTvRig> {
  const tvRoot = await loadGltf('/models/television_01/Television_01_1k.gltf');
  tvRoot.name = 'retro_tv_root';

  tvRoot.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      child.userData = { interactKind: 'tv' };
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.envMapIntensity = 0.9;
          m.needsUpdate = true;
        }
      }
    }
  });

  // 精确拟合 Television_01 弧面玻璃荧光屏曲率（实测 center Z: 0.1727..0.1924）
  const crt = createCrtScreenTexture();
  const screenW = 0.325;
  const screenH = 0.255;
  const screenGeo = new THREE.PlaneGeometry(screenW, screenH, 16, 12);
  const posAttr = screenGeo.attributes.position;
  for (let i = 0; i < posAttr.count; i++) {
    const x = posAttr.getX(i);
    const y = posAttr.getY(i);
    const u = x / (screenW * 0.5);
    const v = y / (screenH * 0.5);
    const zCurve = 0.1945 - 0.022 * (u * u + v * v);
    posAttr.setZ(i, zCurve);
  }
  screenGeo.computeVertexNormals();

  const screenMat = new THREE.MeshBasicMaterial({
    map: crt.texture,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const screenMesh = new THREE.Mesh(screenGeo, screenMat);
  screenMesh.position.set(-0.072, 0.242, 0);
  screenMesh.userData = { interactKind: 'tv' };
  tvRoot.add(screenMesh);

  // CRT 荧光屏向外散发柔和的青白漫反射光，照亮下方实木柜顶面
  const screenLight = new THREE.PointLight(0x8be9fd, 1.35, 2.2);
  screenLight.position.set(-0.07, 0.24, 0.34);
  tvRoot.add(screenLight);

  // /watch 装片专用 3D 碟片盒载体（默认隐藏）
  const cartridgeGroup = new THREE.Group();
  cartridgeGroup.visible = false;
  const cartridgeFaceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.12,
  });
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.18,
    metalness: 0.4,
    transparent: true,
    opacity: 0.78,
  });
  const cartMesh = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.28), [
    shellMat,
    shellMat,
    cartridgeFaceMat,
    shellMat,
    cartridgeFaceMat,
    shellMat,
  ]);
  cartMesh.castShadow = true;
  cartridgeGroup.add(cartMesh);
  cartridgeGroup.position.set(-0.04, 0.03, 0.56);
  tvRoot.add(cartridgeGroup);

  return {
    group: tvRoot,
    crt,
    screenMat,
    screenLight,
    cartridgeGroup,
    cartridgeFaceMat,
  };
}

/**
 * 加载 CC0 Poly Haven 写实复古六格实木抽屉柜（vintage_wooden_drawer_01_1k.gltf）：
 * - 6 个独立可拉出木质抽屉节点 (`drawer01..drawer06`)；
 * - 每个抽屉正面黄铜卡槽内嵌实时做旧索引卡片，内部挂接 `rackGroup` 收纳 3D 透明电影碟片盒！
 */
export async function loadWoodenCabinetModel(
  labels: { code: string; title: string }[]
): Promise<WoodenCabinetRig> {
  const cabRoot = await loadGltf('/models/wooden_drawer_01/vintage_wooden_drawer_01_1k.gltf');
  cabRoot.name = 'wooden_cabinet_root';

  const colCenters = [-0.553, 0.0, 0.552, -0.553, 0.0, 0.552];
  const floorYs = [0.595, 0.595, 0.595, 0.165, 0.165, 0.165];
  const labelYs = [0.818, 0.818, 0.818, 0.388, 0.388, 0.388];
  const labelZ = 0.449;

  cabRoot.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.envMapIntensity = 0.65;
          m.needsUpdate = true;
        }
      }
    }
  });

  const bodyNode = cabRoot.getObjectByName('vintage_wooden_drawer_01_body');
  if (bodyNode) {
    bodyNode.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = { interactKind: 'cabinet' };
      }
    });
  }

  const drawers: WoodenDrawerRig[] = [];

  for (let i = 0; i < 6; i++) {
    const nodeName = `vintage_wooden_drawer_01_drawer0${i + 1}`;
    const node = cabRoot.getObjectByName(nodeName);
    if (!node) continue;

    // 归零 GLTF 预设的零散微拉出偏移，闭合态完全齐平
    node.position.z = 0;
    node.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = { interactKind: 'drawer', drawerIndex: i };
      }
    });

    const labelInfo = labels[i] ?? { code: `0${i + 1}`, title: `片库 ${i + 1}` };
    const tag = createDrawerCardTagTexture(labelInfo.code, labelInfo.title);
    const tagMat = new THREE.MeshStandardMaterial({
      map: tag.texture,
      roughness: 0.72,
      metalness: 0.04,
    });
    const tagMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.115, 0.052), tagMat);
    tagMesh.position.set(colCenters[i], labelYs[i], labelZ);
    tagMesh.userData = { interactKind: 'drawer', drawerIndex: i };
    node.add(tagMesh);

    const rackGroup = new THREE.Group();
    rackGroup.name = `drawer_rack_${i}`;
    rackGroup.position.set(colCenters[i], floorYs[i], 0.02);
    node.add(rackGroup);

    drawers.push({
      index: i,
      node,
      rackGroup,
      cx: colCenters[i],
      floorY: floorYs[i],
      currentPull: 0,
      targetPull: 0,
      tag,
    });
  }

  return { group: cabRoot, drawers };
}
