import fs from 'node:fs/promises';
import path from 'node:path';
import { get as blobGet, put as blobPut, del as blobDel } from '@vercel/blob';
import { getEnvSources } from './env-sources';
import { getEnvLiveSources } from './env-live-sources';
import { getEnvRecommendSource } from './env-recommend-source';
import { getEnvImageMode } from './env-image-mode';
import type { ManagedLiveSource, ManagedSource, SiteConfig } from './types';

const CONFIG_BLOB_PATH = 'config/site-config.json';
const LOCAL_CONFIG_PATH = path.join(process.cwd(), '.data', 'site-config.json');
const MEMORY_TTL_MS = 15_000;

let memoryCache: { config: SiteConfig; storage: 'vercel-blob' | 'local' | 'env'; expiresAt: number } | null = null;

function hasVercelBlob(): boolean {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

/** 从环境变量构造默认站点配置（首次部署或重置时使用） */
export function buildDefaultSiteConfig(): SiteConfig {
  const sources: ManagedSource[] = getEnvSources().map((s) => ({ ...s, enabled: true }));
  const liveSources: ManagedLiveSource[] = getEnvLiveSources().map((s) => ({ ...s, enabled: true }));
  const recommendSource = getEnvRecommendSource() ?? 'douban';
  const imageProxyMode = getEnvImageMode() ?? 'direct';
  return {
    sources,
    liveSources,
    recommendSource,
    imageProxyMode,
    yellowFilter: true,
    updatedAt: 0,
  };
}

/** 校验并清洗站点配置，确保 URL 合法、key 唯一且字段白名单安全 */
export function sanitizeSiteConfig(raw: unknown): SiteConfig {
  const fallback = buildDefaultSiteConfig();
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Record<string, unknown>;

  const seenVod = new Set<string>();
  const sources: ManagedSource[] = [];
  if (Array.isArray(obj.sources)) {
    for (let i = 0; i < Math.min(obj.sources.length, 200); i++) {
      const entry = obj.sources[i];
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      const name = typeof r.name === 'string' ? r.name.trim().slice(0, 60) : '';
      const url = typeof r.url === 'string' ? r.url.trim().replace(/\/+$/, '') : '';
      if (!name || !/^https?:\/\//.test(url)) continue;
      const rawKey = typeof r.key === 'string' && r.key.trim() ? r.key.trim().slice(0, 64) : `srv_${i}`;
      let key = rawKey;
      let suffix = 1;
      while (seenVod.has(key)) {
        key = `${rawKey}_${suffix++}`;
      }
      seenVod.add(key);
      const detail =
        typeof r.detail === 'string' && /^https?:\/\//.test(r.detail.trim())
          ? r.detail.trim().replace(/\/+$/, '')
          : undefined;
      sources.push({
        key,
        name,
        url,
        detail,
        isAdult: r.isAdult === true,
        enabled: r.enabled !== false,
      });
    }
  } else {
    sources.push(...fallback.sources);
  }

  const seenLive = new Set<string>();
  const liveSources: ManagedLiveSource[] = [];
  if (Array.isArray(obj.liveSources)) {
    for (let i = 0; i < Math.min(obj.liveSources.length, 100); i++) {
      const entry = obj.liveSources[i];
      if (!entry || typeof entry !== 'object') continue;
      const r = entry as Record<string, unknown>;
      const name = typeof r.name === 'string' ? r.name.trim().slice(0, 60) : '';
      const url = typeof r.url === 'string' ? r.url.trim() : '';
      if (!name || !/^https?:\/\//.test(url) || seenLive.has(url)) continue;
      seenLive.add(url);
      const key = typeof r.key === 'string' && r.key.trim() ? r.key.trim().slice(0, 64) : `live_srv_${i}`;
      const epg =
        typeof r.epg === 'string' && /^https?:\/\//.test(r.epg.trim()) ? r.epg.trim() : undefined;
      liveSources.push({
        key,
        name,
        url,
        epg,
        enabled: r.enabled !== false,
      });
    }
  } else {
    liveSources.push(...fallback.liveSources);
  }

  const recommendSource =
    obj.recommendSource === 'douban' || obj.recommendSource === 'bangumi' || obj.recommendSource === 'hot-list'
      ? obj.recommendSource
      : fallback.recommendSource;

  const imageProxyMode =
    obj.imageProxyMode === 'direct' || obj.imageProxyMode === 'proxy'
      ? obj.imageProxyMode
      : fallback.imageProxyMode;

  const yellowFilter = typeof obj.yellowFilter === 'boolean' ? obj.yellowFilter : fallback.yellowFilter;
  const updatedAt = typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now();

  return {
    sources,
    liveSources,
    recommendSource,
    imageProxyMode,
    yellowFilter,
    updatedAt,
  };
}

export function clearSiteConfigCache(): void {
  memoryCache = null;
}

/** 读取服务端生效的站点配置（Vercel Blob → 本地 .data → 环境变量默认） */
export async function loadSiteConfig(): Promise<{
  config: SiteConfig;
  storage: 'vercel-blob' | 'local' | 'env';
}> {
  if (memoryCache && memoryCache.expiresAt > Date.now()) {
    return { config: memoryCache.config, storage: memoryCache.storage };
  }

  // 1) Vercel Blob（生产持久化存储）
  if (hasVercelBlob()) {
    try {
      const result = await blobGet(CONFIG_BLOB_PATH, { access: 'private', useCache: false });
      if (result && result.statusCode === 200 && result.stream) {
        const text = await new Response(result.stream).text();
        const config = sanitizeSiteConfig(JSON.parse(text));
        memoryCache = { config, storage: 'vercel-blob', expiresAt: Date.now() + MEMORY_TTL_MS };
        return { config, storage: 'vercel-blob' };
      }
    } catch (err) {
      // 首次尚未写入时 Blob 会返回 404 / BlobNotFoundError，回落环境变量默认即可
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes('not found') && !msg.includes('404')) {
        console.warn('[NolenTV] 读取 Vercel Blob 站点配置失败，回退默认配置：', msg);
      }
    }
    const config = buildDefaultSiteConfig();
    memoryCache = { config, storage: 'vercel-blob', expiresAt: Date.now() + MEMORY_TTL_MS };
    return { config, storage: 'vercel-blob' };
  }

  // 2) 本地开发/自建主机文件持久化（测试环境跳过磁盘读写避免用例间串扰）
  if (process.env.NODE_ENV !== 'test') {
    try {
      const text = await fs.readFile(LOCAL_CONFIG_PATH, 'utf8');
      const config = sanitizeSiteConfig(JSON.parse(text));
      memoryCache = { config, storage: 'local', expiresAt: Date.now() + MEMORY_TTL_MS };
      return { config, storage: 'local' };
    } catch {
      // 文件不存在则回退环境变量
    }
  }

  const config = buildDefaultSiteConfig();
  const storage = process.env.NODE_ENV === 'test' ? 'env' : 'local';
  memoryCache = { config, storage, expiresAt: Date.now() + MEMORY_TTL_MS };
  return { config, storage };
}

/** 持久化保存站点配置（管理员后台调用） */
export async function saveSiteConfig(input: unknown): Promise<{
  config: SiteConfig;
  storage: 'vercel-blob' | 'local' | 'env';
}> {
  const sanitized = sanitizeSiteConfig({
    ...(input && typeof input === 'object' ? (input as Record<string, unknown>) : {}),
    updatedAt: Date.now(),
  });
  const payload = JSON.stringify(sanitized, null, 2);

  if (hasVercelBlob()) {
    await blobPut(CONFIG_BLOB_PATH, payload, {
      access: 'private',
      allowOverwrite: true,
      addRandomSuffix: false,
      contentType: 'application/json',
    });
    memoryCache = { config: sanitized, storage: 'vercel-blob', expiresAt: Date.now() + MEMORY_TTL_MS };
    return { config: sanitized, storage: 'vercel-blob' };
  }

  if (process.env.NODE_ENV !== 'test') {
    await fs.mkdir(path.dirname(LOCAL_CONFIG_PATH), { recursive: true });
    await fs.writeFile(LOCAL_CONFIG_PATH, payload, 'utf8');
    memoryCache = { config: sanitized, storage: 'local', expiresAt: Date.now() + MEMORY_TTL_MS };
    return { config: sanitized, storage: 'local' };
  }

  memoryCache = { config: sanitized, storage: 'env', expiresAt: Date.now() + MEMORY_TTL_MS };
  return { config: sanitized, storage: 'env' };
}

/** 重置站点配置回环境变量默认值 */
export async function resetSiteConfig(): Promise<{
  config: SiteConfig;
  storage: 'vercel-blob' | 'local' | 'env';
}> {
  if (hasVercelBlob()) {
    try {
      await blobDel(CONFIG_BLOB_PATH);
    } catch {
      // 不存在时忽略
    }
  } else if (process.env.NODE_ENV !== 'test') {
    try {
      await fs.unlink(LOCAL_CONFIG_PATH);
    } catch {
      // 不存在时忽略
    }
  }
  const config = buildDefaultSiteConfig();
  const storage = hasVercelBlob() ? 'vercel-blob' : process.env.NODE_ENV === 'test' ? 'env' : 'local';
  memoryCache = { config, storage, expiresAt: Date.now() + MEMORY_TTL_MS };
  return { config, storage };
}
