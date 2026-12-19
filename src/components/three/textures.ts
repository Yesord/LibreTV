'use client';

import * as THREE from 'three';

export interface DiscTextureItem {
  id: string;
  title: string;
  cover?: string;
  badge?: string;
  code: string;
}

/** 复古木抽屉黄铜标签框内的做旧索引卡片纹理 */
export function createDrawerCardTagTexture(code: string, title: string): {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  redraw: (nextCode: string, nextTitle: string) => void;
} {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 112;

  const draw = (c: string, t: string) => {
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 做旧象牙白图书索引卡底
    const g = ctx.createLinearGradient(0, 0, 256, 112);
    g.addColorStop(0, '#f3ebd8');
    g.addColorStop(1, '#e0d3b6');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 112);

    // 细微边框与横线
    ctx.strokeStyle = 'rgba(72, 48, 28, 0.35)';
    ctx.lineWidth = 3;
    ctx.strokeRect(5, 5, 246, 102);

    ctx.strokeStyle = 'rgba(90, 62, 36, 0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(16, 42);
    ctx.lineTo(240, 42);
    ctx.stroke();

    ctx.fillStyle = '#6b3e1b';
    ctx.font = 'bold 24px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(c, 128, 25);

    ctx.fillStyle = '#1f160f';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText(t.slice(0, 5), 128, 76);
  };

  draw(code, title);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  return {
    canvas,
    texture,
    redraw: (nextCode: string, nextTitle: string) => {
      draw(nextCode, nextTitle);
      texture.needsUpdate = true;
    },
  };
}

export interface CrtScreenController {
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  renderIdle: (t: number) => void;
  renderPreview: (title: string, badge?: string, cover?: string) => void;
  dispose: () => void;
}

/**
 * 复古弧面 CRT 荧光屏实时动态贴图：
 * - 待机态：扫描线 + 暖青荧光暗角 + CH-01 · NOLENTV 信号标识
 * - 预览态：悬停抽屉内某张碟片盒或 /watch 装片时，经 /api/proxy 加载真实海报并渲染 scanline 电视画面！
 */
export function createCrtScreenTexture(): CrtScreenController {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  let loadToken = 0;
  let lastPreviewKey = '';

  const drawScanlinesAndGlass = () => {
    if (!ctx) return;
    // CRT 水平扫描线
    ctx.fillStyle = 'rgba(0, 0, 0, 0.19)';
    for (let y = 0; y < 384; y += 4) {
      ctx.fillRect(0, y, 512, 1.5);
    }
    // 弧面玻璃四周暗角
    const vig = ctx.createRadialGradient(256, 192, 95, 256, 192, 310);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(0.75, 'rgba(0,0,0,0.18)');
    vig.addColorStop(1, 'rgba(0,0,0,0.72)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, 512, 384);
  };

  const renderIdle = (t: number) => {
    if (!ctx) return;
    lastPreviewKey = '';
    const w = 512;
    const h = 384;

    const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 20, w * 0.5, h * 0.5, 285);
    bg.addColorStop(0, '#1e424d');
    bg.addColorStop(0.55, '#0c1f28');
    bg.addColorStop(1, '#04090d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 轻微模拟 CRT 滚动亮度带
    const bandY = ((t * 58) % (h + 90)) - 45;
    const band = ctx.createLinearGradient(0, bandY - 36, 0, bandY + 36);
    band.addColorStop(0, 'rgba(139, 233, 253, 0)');
    band.addColorStop(0.5, 'rgba(139, 233, 253, 0.08)');
    band.addColorStop(1, 'rgba(139, 233, 253, 0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, bandY - 36, w, 72);

    // 电视角标 CH-01
    ctx.fillStyle = 'rgba(167, 243, 208, 0.9)';
    ctx.font = 'bold 20px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText('CH-01', 28, 26);

    const pulse = 0.5 + 0.5 * Math.sin(t * 2.8);
    ctx.fillStyle = `rgba(251, 191, 36, ${0.45 + pulse * 0.5})`;
    ctx.textAlign = 'right';
    ctx.fillText('● STANDBY', 484, 26);

    // 居中台标
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(224, 247, 250, 0.92)';
    ctx.font = 'bold 52px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.fillText('NOLENTV', w / 2, h * 0.46);

    ctx.fillStyle = 'rgba(253, 230, 138, 0.72)';
    ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('PULL A WOODEN DRAWER TO LOAD', w / 2, h * 0.6);

    drawScanlinesAndGlass();
    texture.needsUpdate = true;
  };

  const paintPreviewCanvas = (title: string, badge?: string, img?: HTMLImageElement) => {
    if (!ctx) return;
    const w = 512;
    const h = 384;

    if (img && img.naturalWidth > 0) {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const dw = img.naturalWidth * scale;
      const dh = img.naturalHeight * scale;
      ctx.drawImage(img, (w - dw) / 2, (h - dh) / 2, dw, dh);
      // 柔和压暗确保文字可读
      const shade = ctx.createLinearGradient(0, h * 0.45, 0, h);
      shade.addColorStop(0, 'rgba(0, 0, 0, 0.08)');
      shade.addColorStop(1, 'rgba(4, 8, 14, 0.88)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, 0, w, h);
    } else {
      const bg = ctx.createRadialGradient(w * 0.5, h * 0.48, 20, w * 0.5, h * 0.5, 290);
      bg.addColorStop(0, '#2a4a5e');
      bg.addColorStop(1, '#080e16');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
    }

    ctx.fillStyle = 'rgba(251, 191, 36, 0.95)';
    ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(badge ? `PLAYING · ${badge}` : 'CRT PREVIEW', 26, 24);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillText(title.slice(0, 14), 26, h - 24);

    drawScanlinesAndGlass();
    texture.needsUpdate = true;
  };

  const renderPreview = (title: string, badge?: string, cover?: string) => {
    const key = `${title}|${badge || ''}|${cover || ''}`;
    if (key === lastPreviewKey) return;
    lastPreviewKey = key;
    const myToken = ++loadToken;

    paintPreviewCanvas(title, badge);
    if (cover && /^https?:\/\//.test(cover)) {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (myToken !== loadToken) return;
        paintPreviewCanvas(title, badge, img);
      };
      img.src = `/api/proxy?url=${encodeURIComponent(cover)}`;
    }
  };

  renderIdle(0);

  return {
    canvas,
    texture,
    renderIdle,
    renderPreview,
    dispose: () => {
      loadToken++;
      texture.dispose();
    },
  };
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
  bg.addColorStop(0, '#1e1916');
  bg.addColorStop(0.5, '#120f0d');
  bg.addColorStop(1, '#090706');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  const spineW = Math.round(w * 0.13);
  const spGrad = ctx.createLinearGradient(0, 0, spineW, 0);
  spGrad.addColorStop(0, 'rgba(255,255,255,0.22)');
  spGrad.addColorStop(1, 'rgba(18,14,12,0.88)');
  ctx.fillStyle = spGrad;
  ctx.fillRect(0, 0, spineW, h);

  ctx.strokeStyle = 'rgba(255,255,255,0.26)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(spineW, 0);
  ctx.lineTo(spineW, h);
  ctx.stroke();

  ctx.save();
  ctx.translate(spineW * 0.52, h * 0.5);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = 'rgba(253, 230, 138, 0.88)';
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
    dg.addColorStop(0, '#c08457');
    dg.addColorStop(0.45, '#2b2019');
    dg.addColorStop(1, '#0c0908');
    ctx.fillStyle = dg;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

    ctx.fillStyle = 'rgba(253, 230, 138, 0.92)';
    ctx.font = 'bold 34px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(item.title.slice(0, 6), cx, cy - 36);
  }

  const sheen = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  sheen.addColorStop(0, 'rgba(255,255,255,0.22)');
  sheen.addColorStop(0.32, 'rgba(139,233,253,0.1)');
  sheen.addColorStop(0.55, 'rgba(251,191,36,0.14)');
  sheen.addColorStop(0.8, 'rgba(251,113,133,0.1)');
  sheen.addColorStop(1, 'rgba(255,255,255,0.18)');
  ctx.fillStyle = sheen;
  ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255,255,255,0.58)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = 'rgba(226, 232, 240, 0.58)';
  ctx.beginPath();
  ctx.arc(cx, cy, r * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.78)';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#080605';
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

  ctx.fillStyle = 'rgba(8, 6, 5, 0.85)';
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

  ctx.strokeStyle = 'rgba(255,255,255,0.44)';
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
