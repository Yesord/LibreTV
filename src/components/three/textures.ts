'use client';

import * as THREE from 'three';

export interface DiscTextureItem {
  id: string;
  title: string;
  cover?: string;
  badge?: string;
  code: string;
}

/** 深胡桃木/烟熏橡木程序纹理（用于 3D 放映桌与片库抽屉柜） */
export function createWoodGrainTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 512, 512);
    grad.addColorStop(0, '#1e1714');
    grad.addColorStop(0.5, '#261c17');
    grad.addColorStop(1, '#191311');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 512);

    for (let i = 0; i < 180; i++) {
      const y = (i / 180) * 512;
      ctx.strokeStyle =
        i % 3 === 0 ? 'rgba(110, 78, 52, 0.14)' : 'rgba(10, 7, 6, 0.24)';
      ctx.lineWidth = 1 + (i % 3);
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 512; x += 64) {
        const dy = Math.sin(x * 0.015 + i * 0.37) * 4.5;
        ctx.lineTo(x, y + dy);
      }
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 拉丝枪灰阳极氧化金属纹理（用于 3D 放映机机身与金属滑轨） */
export function createBrushedMetalTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#252b36';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      const v = 34 + ((y * 17) % 14);
      ctx.fillStyle = `rgb(${v}, ${v + 4}, ${v + 11})`;
      ctx.fillRect(0, y, 256, 1);
    }
    for (let i = 0; i < 120; i++) {
      const y = (i * 23) % 256;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(0, y, 256, 1);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 抽屉正面黄铜铭牌纹理（如 01 · 热门电影） */
export function createDrawerLabelTexture(
  indexCode: string,
  title: string,
  sub: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    drawDrawerLabelCanvas(canvas, indexCode, title, sub);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function drawDrawerLabelCanvas(
  canvas: HTMLCanvasElement,
  indexCode: string,
  title: string,
  sub: string
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const g = ctx.createLinearGradient(0, 0, 512, 128);
  g.addColorStop(0, '#3a2e1a');
  g.addColorStop(0.5, '#594524');
  g.addColorStop(1, '#2b2213');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 128);

  ctx.strokeStyle = 'rgba(253, 230, 138, 0.55)';
  ctx.lineWidth = 4;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = '#fde68a';
  for (const [rx, ry] of [
    [26, 64],
    [486, 64],
  ]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = '#fde68a';
  ctx.font = 'bold 28px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(indexCode, 54, 48);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.fillText(title.slice(0, 10), 122, 48);

  ctx.fillStyle = 'rgba(253, 230, 138, 0.72)';
  ctx.font = '20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(sub.slice(0, 26), 54, 92);
}

/** 远端放映银幕实时氛围纹理 */
export function createCinemaScreenTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(256, 128, 24, 256, 128, 270);
    g.addColorStop(0, '#1e3a52');
    g.addColorStop(0.55, '#0f1c2e');
    g.addColorStop(1, '#070b14');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    ctx.strokeStyle = 'rgba(253, 230, 138, 0.14)';
    ctx.lineWidth = 2;
    ctx.strokeRect(20, 20, 472, 216);

    ctx.fillStyle = 'rgba(253, 230, 138, 0.55)';
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('SCREEN 01 · 35MM PRIVATE PROJECTOR', 256, 114);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = 'bold 42px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillText('NOLENTV', 256, 160);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** 绘制 3D 透明亚克力碟片/胶卷盒正面纹理（内置圆碟封面 + 四角卡扣 + 书脊 + 中心轴孔） */
function drawDiscCaseCanvas(
  canvas: HTMLCanvasElement,
  item: DiscTextureItem,
  poster?: HTMLImageElement
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;

  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, '#172033');
  bg.addColorStop(0.5, '#0c111d');
  bg.addColorStop(1, '#080b13');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const spineW = Math.round(w * 0.13);
  const spGrad = ctx.createLinearGradient(0, 0, spineW, 0);
  spGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
  spGrad.addColorStop(1, 'rgba(15,23,42,0.85)');
  ctx.fillStyle = spGrad;
  ctx.fillRect(0, 0, spineW, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(spineW, 0);
  ctx.lineTo(spineW, h);
  ctx.stroke();

  ctx.save();
  ctx.translate(spineW * 0.52, h * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = 'rgba(253, 230, 138, 0.85)';
  ctx.font = 'bold 20px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`${item.code}  ·  ${item.title.slice(0, 10)}`, 0, 0);
  ctx.restore();

  const cx = spineW + (w - spineW) * 0.5;
  const cy = h * 0.48;
  const r = Math.min(w - spineW, h) * 0.41;

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.clip();

  if (poster && poster.naturalWidth > 0) {
    const ratio = Math.max((r * 2) / poster.naturalWidth, (r * 2) / poster.naturalHeight);
    const dw = poster.naturalWidth * ratio;
    const dh = poster.naturalHeight * ratio;
    ctx.drawImage(poster, cx - dw / 2, cy - dh / 2, dw, dh);
  } else {
    const dg = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.3, 12, cx, cy, r);
    dg.addColorStop(0, '#22d3ee');
    dg.addColorStop(0.45, '#1e293b');
    dg.addColorStop(1, '#090d16');
    ctx.fillStyle = dg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    ctx.fillStyle = 'rgba(253, 230, 138, 0.9)';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.title.slice(0, 6), cx, cy - 36);
  }

  const sheen = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  sheen.addColorStop(0, 'rgba(255,255,255,0.24)');
  sheen.addColorStop(0.32, 'rgba(34,211,238,0.12)');
  sheen.addColorStop(0.55, 'rgba(251,191,36,0.14)');
  sheen.addColorStop(0.8, 'rgba(251,113,133,0.12)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.2)');
  ctx.fillStyle = sheen;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(226, 232, 240, 0.55)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#060910';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.11, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.34)';
  ctx.lineWidth = 3;
  for (const [kx, ky] of [
    [spineW + 24, 24],
    [w - 24, 24],
    [spineW + 24, h - 56],
    [w - 24, h - 56],
  ]) {
    ctx.beginPath();
    ctx.arc(kx, ky, 11, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(5, 8, 15, 0.82)';
  ctx.fillRect(spineW + 6, h - 46, w - spineW - 12, 40);
  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 21px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(item.title.slice(0, 12), spineW + 16, h - 26);

  if (item.badge) {
    ctx.fillStyle = '#fde68a';
    ctx.font = 'bold 17px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(item.badge.slice(0, 8), w - 16, h - 26);
  }

  const glass = ctx.createLinearGradient(0, 0, w * 0.7, h * 0.7);
  glass.addColorStop(0, 'rgba(255,255,255,0.22)');
  glass.addColorStop(0.28, 'rgba(255,255,255,0.03)');
  glass.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glass;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.42)';
  ctx.lineWidth = 5;
  ctx.strokeRect(2.5, 2.5, w - 5, h - 5);
}

/**
 * 为 3D 透明胶卷/碟片盒生成实时 CanvasTexture：
 * 先即刻渲染高质感占位碟面，再经本站 CORS 代理 `/api/proxy?url=...` 加载真实影片海报并热更新。
 */
export function createDiscCaseTexture(item: DiscTextureItem): {
  texture: THREE.CanvasTexture;
  cancel: () => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  drawDiscCaseCanvas(canvas, item);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  let cancelled = false;
  if (item.cover && /^https?:\/\//.test(item.cover)) {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      drawDiscCaseCanvas(canvas, item, img);
      texture.needsUpdate = true;
    };
    img.src = `/api/proxy?url=${encodeURIComponent(item.cover)}`;
  }

  return {
    texture,
    cancel: () => {
      cancelled = true;
    },
  };
}
