'use client';

import * as THREE from 'three';
import {
  createBrushedMetalTexture,
  createCinemaScreenTexture,
  createDrawerLabelTexture,
  createWoodGrainTexture,
  drawDrawerLabelCanvas,
} from './textures';

export interface ProjectorRig {
  group: THREE.Group;
  leftReel: THREE.Group;
  rightReel: THREE.Group;
  lensGlowMat: THREE.MeshBasicMaterial;
  slotGlowMat: THREE.MeshBasicMaterial;
  beamMat: THREE.ShaderMaterial;
  ledGreenMat: THREE.MeshBasicMaterial;
  ledAmberMat: THREE.MeshBasicMaterial;
  ledCyanMat: THREE.MeshBasicMaterial;
  cartridgeGroup: THREE.Group;
  cartridgeFaceMat: THREE.MeshStandardMaterial;
}

export interface DrawerUnitRig {
  index: number;
  group: THREE.Group;
  rackGroup: THREE.Group;
  handleMat: THREE.MeshStandardMaterial;
  labelMat: THREE.MeshStandardMaterial;
  labelCanvas: HTMLCanvasElement;
  labelTexture: THREE.CanvasTexture;
  baseY: number;
  currentPull: number;
  targetPull: number;
}

export interface ArchiveCabinetRig {
  group: THREE.Group;
  drawers: DrawerUnitRig[];
}

export function updateDrawerLabel(
  rig: DrawerUnitRig,
  code: string,
  title: string,
  sub: string
): void {
  drawDrawerLabelCanvas(rig.labelCanvas, code, title, sub);
  rig.labelTexture.needsUpdate = true;
}

function createFilmReel(
  metalMat: THREE.Material,
  filmMat: THREE.Material,
  brassMat: THREE.Material
): THREE.Group {
  const reel = new THREE.Group();

  const rimGeo = new THREE.TorusGeometry(0.42, 0.028, 12, 40);
  const frontRim = new THREE.Mesh(rimGeo, metalMat);
  frontRim.position.z = 0.06;
  frontRim.castShadow = true;
  const backRim = new THREE.Mesh(rimGeo, metalMat);
  backRim.position.z = -0.06;
  backRim.castShadow = true;
  reel.add(frontRim, backRim);

  const filmRoll = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 32), filmMat);
  filmRoll.rotation.x = Math.PI / 2;
  reel.add(filmRoll);

  const spokeGeo = new THREE.BoxGeometry(0.82, 0.045, 0.016);
  for (let i = 0; i < 3; i++) {
    const fSpoke = new THREE.Mesh(spokeGeo, metalMat);
    fSpoke.position.z = 0.06;
    fSpoke.rotation.z = (i * Math.PI) / 3;
    const bSpoke = new THREE.Mesh(spokeGeo, metalMat);
    bSpoke.position.z = -0.06;
    bSpoke.rotation.z = (i * Math.PI) / 3;
    reel.add(fSpoke, bSpoke);
  }

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.095, 0.16, 20), brassMat);
  hub.rotation.x = Math.PI / 2;
  reel.add(hub);

  return reel;
}

/**
 * 构建高精度 3D 现代复古电影放映机模型：
 * - 拉丝阳极氧化枪灰机身 + 散热百叶 + 黄铜铆钉边饰
 * - 顶部双旋转 35mm 电影胶片卷盘与倾角支臂
 * - 多段阶梯光学镜头筒 + 蓝宝石发光物镜 + 体积丁达尔放映光束
 * - 机身正面发光碟片/胶卷盒插槽 + 实时动画插片盒载体
 */
export function buildProjectorModel(): ProjectorRig {
  const group = new THREE.Group();
  group.name = 'projector_root';

  const metalTex = createBrushedMetalTexture();
  const bodyMat = new THREE.MeshStandardMaterial({
    map: metalTex,
    color: 0x262d3a,
    metalness: 0.78,
    roughness: 0.28,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: 0x11151f,
    metalness: 0.7,
    roughness: 0.36,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: 0xd4dbe6,
    metalness: 0.92,
    roughness: 0.16,
  });
  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a44c,
    metalness: 0.88,
    roughness: 0.24,
  });
  const filmMat = new THREE.MeshStandardMaterial({
    color: 0x090b10,
    metalness: 0.25,
    roughness: 0.22,
  });

  const basePlate = new THREE.Mesh(new THREE.BoxGeometry(1.68, 0.12, 0.96), darkMetalMat);
  basePlate.position.set(0, 0.12, 0);
  basePlate.castShadow = true;
  basePlate.receiveShadow = true;
  group.add(basePlate);

  const footGeo = new THREE.CylinderGeometry(0.075, 0.09, 0.08, 16);
  for (const [fx, fz] of [
    [-0.68, -0.34],
    [0.68, -0.34],
    [-0.68, 0.34],
    [0.68, 0.34],
  ]) {
    const foot = new THREE.Mesh(footGeo, brassMat);
    foot.position.set(fx, 0.04, fz);
    group.add(foot);
  }

  const mainBody = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.88, 0.82), bodyMat);
  mainBody.position.set(-0.04, 0.62, 0);
  mainBody.castShadow = true;
  mainBody.receiveShadow = true;
  group.add(mainBody);

  const topCap = new THREE.Mesh(new THREE.BoxGeometry(1.36, 0.1, 0.74), darkMetalMat);
  topCap.position.set(-0.04, 1.1, 0);
  topCap.castShadow = true;
  group.add(topCap);

  const lampHouse = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.72, 0.7), darkMetalMat);
  lampHouse.position.set(-0.88, 0.56, 0);
  lampHouse.castShadow = true;
  group.add(lampHouse);

  const louverGeo = new THREE.BoxGeometry(0.02, 0.42, 0.56);
  for (let i = 0; i < 6; i++) {
    const louver = new THREE.Mesh(louverGeo, chromeMat);
    louver.position.set(-1.155, 0.56, -0.22 + i * 0.088);
    group.add(louver);
  }

  const trimFront = new THREE.Mesh(new THREE.BoxGeometry(1.49, 0.026, 0.02), brassMat);
  trimFront.position.set(-0.04, 0.94, 0.415);
  group.add(trimFront);

  // 正面发光碟片/胶卷盒插槽
  const slotFrame = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.13, 0.05), darkMetalMat);
  slotFrame.position.set(0.05, 0.52, 0.415);
  group.add(slotFrame);

  const slotMouth = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.055, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x020306 })
  );
  slotMouth.position.set(0.05, 0.52, 0.425);
  group.add(slotMouth);

  const slotGlowMat = new THREE.MeshBasicMaterial({
    color: 0x22d3ee,
    transparent: true,
    opacity: 0.75,
  });
  const slotGlow = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.014, 0.02), slotGlowMat);
  slotGlow.position.set(0.05, 0.552, 0.442);
  group.add(slotGlow);

  // 三颗状态指示灯（绿 / 琥珀 / 青蓝）
  const ledGeo = new THREE.SphereGeometry(0.022, 12, 12);
  const ledGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const ledAmberMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
  const ledCyanMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
  const led1 = new THREE.Mesh(ledGeo, ledGreenMat);
  const led2 = new THREE.Mesh(ledGeo, ledAmberMat);
  const led3 = new THREE.Mesh(ledGeo, ledCyanMat);
  led1.position.set(-0.56, 0.82, 0.42);
  led2.position.set(-0.48, 0.82, 0.42);
  led3.position.set(-0.4, 0.82, 0.42);
  group.add(led1, led2, led3);

  // 双倾角卷盘支臂 + 双旋转 35mm 铝制卷盘
  const armGeo = new THREE.BoxGeometry(0.11, 0.62, 0.08);
  const leftArm = new THREE.Mesh(armGeo, darkMetalMat);
  leftArm.position.set(-0.48, 1.36, 0);
  leftArm.rotation.z = 0.24;
  const rightArm = new THREE.Mesh(armGeo, darkMetalMat);
  rightArm.position.set(0.36, 1.36, 0);
  rightArm.rotation.z = -0.24;
  group.add(leftArm, rightArm);

  const leftReel = createFilmReel(chromeMat, filmMat, brassMat);
  leftReel.position.set(-0.56, 1.66, 0.06);
  const rightReel = createFilmReel(chromeMat, filmMat, brassMat);
  rightReel.position.set(0.44, 1.66, 0.06);
  group.add(leftReel, rightReel);

  // 前置多级光学镜头筒（朝向 +X）
  const lensGroup = new THREE.Group();
  lensGroup.position.set(0.7, 0.68, 0);

  const barrel1 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.27, 0.22, 28), darkMetalMat);
  barrel1.rotation.z = Math.PI / 2;
  barrel1.position.x = 0.11;
  barrel1.castShadow = true;

  const focusRing = new THREE.Mesh(new THREE.CylinderGeometry(0.215, 0.215, 0.14, 28), brassMat);
  focusRing.rotation.z = Math.PI / 2;
  focusRing.position.x = 0.28;

  const barrel2 = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.21, 0.26, 28), chromeMat);
  barrel2.rotation.z = Math.PI / 2;
  barrel2.position.x = 0.44;
  barrel2.castShadow = true;

  const hood = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.19, 0.12, 28, 1, true), darkMetalMat);
  hood.rotation.z = Math.PI / 2;
  hood.position.x = 0.6;

  const lensGlowMat = new THREE.MeshBasicMaterial({
    color: 0xbef5ff,
    transparent: true,
    opacity: 0.92,
  });
  const lensGlass = new THREE.Mesh(new THREE.CircleGeometry(0.165, 28), lensGlowMat);
  lensGlass.rotation.y = Math.PI / 2;
  lensGlass.position.x = 0.575;

  lensGroup.add(barrel1, focusRing, barrel2, hood, lensGlass);
  group.add(lensGroup);

  // 体积丁达尔放映光束锥（软边缘 GLSL 着色器，避免负数传给 pow）
  const beamLen = 5.4;
  const beamGeo = new THREE.ConeGeometry(1.55, beamLen, 36, 1, true);
  beamGeo.translate(0, -beamLen / 2, 0);
  beamGeo.rotateZ(Math.PI / 2);

  const beamMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.42 },
      uColorA: { value: new THREE.Color(0x67e8f9) },
      uColorB: { value: new THREE.Color(0xfbbf24) },
    },
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        float distFade = smoothstep(0.0, 0.92, vUv.y) * smoothstep(1.0, 0.72, vUv.y);
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float edge = pow(max(0.0001, abs(dot(n, v))), 1.65);
        float flicker = 0.92 + 0.08 * sin(uTime * 14.0) * cos(uTime * 3.1);
        float streak = 0.8 + 0.2 * sin(vUv.x * 37.699 + uTime * 0.6);
        vec3 col = mix(uColorA, uColorB, 0.35 + 0.25 * (1.0 - vUv.y));
        float alpha = distFade * edge * streak * flicker * uIntensity;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  const beamMesh = new THREE.Mesh(beamGeo, beamMat);
  beamMesh.position.set(1.26, 0.68, 0);
  group.add(beamMesh);

  // 插片盒动画载体（默认隐藏，在 /watch 装片时由远至近滑入 slotMouth）
  const cartridgeGroup = new THREE.Group();
  cartridgeGroup.visible = false;
  const cartridgeFaceMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.22,
    metalness: 0.15,
  });
  const acrylicShellMat = new THREE.MeshStandardMaterial({
    color: 0x94a3b8,
    metalness: 0.4,
    roughness: 0.15,
    transparent: true,
    opacity: 0.85,
  });
  const cartMaterials = [
    acrylicShellMat,
    acrylicShellMat,
    cartridgeFaceMat,
    acrylicShellMat,
    cartridgeFaceMat,
    acrylicShellMat,
  ];
  const cartMesh = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.042, 0.62), cartMaterials);
  cartMesh.castShadow = true;
  cartridgeGroup.add(cartMesh);
  cartridgeGroup.position.set(0.05, 0.52, 1.45);
  group.add(cartridgeGroup);

  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child !== beamMesh) {
      child.userData.interactKind = 'projector';
    }
  });

  return {
    group,
    leftReel,
    rightReel,
    lensGlowMat,
    slotGlowMat,
    beamMat,
    ledGreenMat,
    ledAmberMat,
    ledCyanMat,
    cartridgeGroup,
    cartridgeFaceMat,
  };
}

/**
 * 构建 3 层实体 3D 胡桃木+黄铜片库抽屉柜：
 * - 每层抽屉包含真实 3D 箱体、两侧拉丝金属滑轨、黄铜拉手、黄铜铭牌；
 * - 抽屉内部留出完整收纳槽 (`rackGroup`)，用于竖直陈列 3D 透明碟片/胶卷盒。
 */
export function buildArchiveCabinetModel(
  drawerLabels: { code: string; title: string; sub: string }[]
): ArchiveCabinetRig {
  const group = new THREE.Group();
  group.name = 'archive_cabinet_root';

  const woodTex = createWoodGrainTexture();
  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0x3b2c24,
    roughness: 0.58,
    metalness: 0.08,
  });
  const darkWoodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    color: 0x221915,
    roughness: 0.68,
    metalness: 0.06,
  });
  const feltMat = new THREE.MeshStandardMaterial({
    color: 0x0d121c,
    roughness: 0.92,
    metalness: 0.02,
  });
  const railMat = new THREE.MeshStandardMaterial({
    color: 0xb8c2d1,
    metalness: 0.9,
    roughness: 0.22,
  });
  const brassBaseMat = new THREE.MeshStandardMaterial({
    color: 0xd9aa52,
    metalness: 0.88,
    roughness: 0.22,
  });

  const cabW = 2.48;
  const cabH = 1.66;
  const cabD = 1.68;

  const topSlab = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.08, 0.09, cabD + 0.08), woodMat);
  topSlab.position.set(0, cabH, 0);
  topSlab.castShadow = true;
  topSlab.receiveShadow = true;
  group.add(topSlab);

  const topTrim = new THREE.Mesh(new THREE.BoxGeometry(cabW + 0.09, 0.018, 0.02), brassBaseMat);
  topTrim.position.set(0, cabH - 0.04, (cabD + 0.08) / 2);
  group.add(topTrim);

  const botSlab = new THREE.Mesh(new THREE.BoxGeometry(cabW, 0.08, cabD), darkWoodMat);
  botSlab.position.set(0, 0.04, 0);
  botSlab.receiveShadow = true;
  group.add(botSlab);

  const sideGeo = new THREE.BoxGeometry(0.09, cabH, cabD);
  const leftSide = new THREE.Mesh(sideGeo, woodMat);
  leftSide.position.set(-cabW / 2 + 0.045, cabH / 2, 0);
  leftSide.castShadow = true;
  leftSide.receiveShadow = true;
  const rightSide = new THREE.Mesh(sideGeo, woodMat);
  rightSide.position.set(cabW / 2 - 0.045, cabH / 2, 0);
  rightSide.castShadow = true;
  rightSide.receiveShadow = true;
  group.add(leftSide, rightSide);

  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(cabW, cabH, 0.07), darkWoodMat);
  backPlate.position.set(0, cabH / 2, -cabD / 2 + 0.035);
  group.add(backPlate);

  const lampBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 1.35, 16), brassBaseMat);
  lampBar.rotation.z = Math.PI / 2;
  lampBar.position.set(0, cabH + 0.22, cabD / 2 + 0.06);
  const lampPostL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 12), brassBaseMat);
  lampPostL.position.set(-0.48, cabH + 0.11, cabD / 2 - 0.1);
  const lampPostR = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.22, 12), brassBaseMat);
  lampPostR.position.set(0.48, cabH + 0.11, cabD / 2 - 0.1);
  group.add(lampBar, lampPostL, lampPostR);

  const drawerW = cabW - 0.22;
  const drawerH = 0.44;
  const drawerD = cabD - 0.16;
  const tierYs = [1.28, 0.79, 0.3];
  const drawers: DrawerUnitRig[] = [];

  for (let i = 0; i < 3; i++) {
    const labelInfo = drawerLabels[i] ?? {
      code: `0${i + 1}`,
      title: `片库抽屉 0${i + 1}`,
      sub: '35MM FILM ARCHIVE',
    };
    const dGroup = new THREE.Group();
    dGroup.position.set(0, tierYs[i], 0);

    const front = new THREE.Mesh(new THREE.BoxGeometry(drawerW + 0.04, drawerH, 0.065), woodMat);
    front.position.set(0, 0, drawerD / 2);
    front.castShadow = true;
    front.receiveShadow = true;
    dGroup.add(front);

    const bottom = new THREE.Mesh(new THREE.BoxGeometry(drawerW - 0.06, 0.035, drawerD - 0.04), feltMat);
    bottom.position.set(0, -drawerH / 2 + 0.03, -0.02);
    bottom.receiveShadow = true;
    dGroup.add(bottom);

    const wallGeo = new THREE.BoxGeometry(0.045, drawerH - 0.07, drawerD - 0.04);
    const lWall = new THREE.Mesh(wallGeo, darkWoodMat);
    lWall.position.set(-drawerW / 2 + 0.025, -0.02, -0.02);
    const rWall = new THREE.Mesh(wallGeo, darkWoodMat);
    rWall.position.set(drawerW / 2 - 0.025, -0.02, -0.02);
    dGroup.add(lWall, rWall);

    const railGeo = new THREE.BoxGeometry(0.02, 0.035, drawerD + 0.06);
    const lRail = new THREE.Mesh(railGeo, railMat);
    lRail.position.set(-drawerW / 2 - 0.01, -0.04, -0.04);
    const rRail = new THREE.Mesh(railGeo, railMat);
    rRail.position.set(drawerW / 2 + 0.01, -0.04, -0.04);
    dGroup.add(lRail, rRail);

    const dBack = new THREE.Mesh(new THREE.BoxGeometry(drawerW - 0.06, drawerH - 0.07, 0.04), darkWoodMat);
    dBack.position.set(0, -0.02, -drawerD / 2 + 0.02);
    dGroup.add(dBack);

    const handleMat = brassBaseMat.clone();
    const handleBar = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 16), handleMat);
    handleBar.rotation.z = Math.PI / 2;
    handleBar.position.set(0, -0.07, drawerD / 2 + 0.11);
    const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 12), handleMat);
    postL.rotation.x = Math.PI / 2;
    postL.position.set(-0.24, -0.07, drawerD / 2 + 0.06);
    const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.09, 12), handleMat);
    postR.rotation.x = Math.PI / 2;
    postR.position.set(0.24, -0.07, drawerD / 2 + 0.06);
    dGroup.add(handleBar, postL, postR);

    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 512;
    labelCanvas.height = 128;
    drawDrawerLabelCanvas(labelCanvas, labelInfo.code, labelInfo.title, labelInfo.sub);
    const labelTexture = new THREE.CanvasTexture(labelCanvas);
    labelTexture.colorSpace = THREE.SRGBColorSpace;
    labelTexture.anisotropy = 4;
    const labelMat = new THREE.MeshStandardMaterial({
      map: labelTexture,
      roughness: 0.32,
      metalness: 0.55,
    });
    const nameplate = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.2), labelMat);
    nameplate.position.set(0, 0.09, drawerD / 2 + 0.036);
    dGroup.add(nameplate);

    // 保留备用纹理工厂调用兼容
    void createDrawerLabelTexture;

    const rackGroup = new THREE.Group();
    rackGroup.position.set(0, -drawerH / 2 + 0.06, 0.05);
    dGroup.add(rackGroup);

    dGroup.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = { interactKind: 'drawer', drawerIndex: i };
      }
    });

    group.add(dGroup);
    drawers.push({
      index: i,
      group: dGroup,
      rackGroup,
      handleMat,
      labelMat,
      labelCanvas,
      labelTexture,
      baseY: tierYs[i],
      currentPull: 0,
      targetPull: 0,
    });
  }

  for (const shell of [topSlab, botSlab, leftSide, rightSide, backPlate]) {
    shell.userData = { interactKind: 'cabinet' };
  }

  return { group, drawers };
}

/** 构建放映室桌面、远端弧面银幕与 220 颗 3D 浮尘粒子 */
export function buildStudioEnvironment(scene: THREE.Scene): {
  dustPoints: THREE.Points;
  screenMat: THREE.MeshBasicMaterial;
} {
  const woodTex = createWoodGrainTexture();
  woodTex.repeat.set(4, 2);

  const desk = new THREE.Mesh(
    new THREE.BoxGeometry(10.5, 0.24, 5.8),
    new THREE.MeshStandardMaterial({
      map: woodTex,
      color: 0x1b1615,
      roughness: 0.44,
      metalness: 0.14,
    })
  );
  desk.position.set(0.3, -0.12, 0.35);
  desk.receiveShadow = true;
  scene.add(desk);

  const deskTrim = new THREE.Mesh(
    new THREE.BoxGeometry(10.52, 0.022, 0.025),
    new THREE.MeshBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.42 })
  );
  deskTrim.position.set(0.3, -0.01, 3.26);
  scene.add(deskTrim);

  const backWall = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 12),
    new THREE.MeshStandardMaterial({
      color: 0x070a12,
      roughness: 0.92,
      metalness: 0.04,
    })
  );
  backWall.position.set(0, 3.8, -4.4);
  scene.add(backWall);

  const screenMat = new THREE.MeshBasicMaterial({
    map: createCinemaScreenTexture(),
    transparent: true,
    opacity: 0.9,
  });
  const screenMesh = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 2.75), screenMat);
  screenMesh.position.set(1.6, 2.55, -4.22);
  scene.add(screenMesh);

  const frameBorder = new THREE.Mesh(
    new THREE.BoxGeometry(5.82, 2.95, 0.08),
    new THREE.MeshStandardMaterial({ color: 0x0a0d16, metalness: 0.6, roughness: 0.4 })
  );
  frameBorder.position.set(1.6, 2.55, -4.28);
  scene.add(frameBorder);

  const count = 220;
  const positions = new Float32Array(count * 3);
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < count; i++) {
    positions[i * 3 + 0] = (rand() - 0.5) * 9.5;
    positions[i * 3 + 1] = 0.2 + rand() * 4.2;
    positions[i * 3 + 2] = -3.8 + rand() * 7.2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xfde68a,
    size: 0.036,
    transparent: true,
    opacity: 0.48,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  return { dustPoints, screenMat };
}
