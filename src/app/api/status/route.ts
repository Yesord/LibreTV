import { NextResponse } from 'next/server';
import { isPasswordConfigured, sessionFromCookieHeader } from '@/lib/auth';
import { getEnvSubscriptions } from '@/lib/env-subscriptions';
import { loadSiteConfig } from '@/lib/site-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * 站点状态：
 * - 前台浏览与播放无需授权，直接下发后台已启用的点播源、直播源与全局策略；
 * - verified / passwordRequired 仅用于 /admin 后端管理页登录态判定。
 */
export async function GET(req: Request) {
  const passwordRequired = isPasswordConfigured();
  const verified = passwordRequired && sessionFromCookieHeader(req.headers.get('cookie'));
  const { config } = await loadSiteConfig();

  const enabledSources = config.sources
    .filter((s) => s.enabled)
    .map((s) => ({ key: s.key, name: s.name, url: s.url, detail: s.detail, isAdult: s.isAdult }));
  const enabledLiveSources = config.liveSources
    .filter((s) => s.enabled)
    .map((s) => ({ key: s.key, name: s.name, url: s.url, epg: s.epg }));

  return NextResponse.json(
    {
      passwordRequired,
      verified,
      version: process.env.APP_VERSION || 'dev',
      defaultSources: enabledSources,
      defaultLiveSources: enabledLiveSources,
      defaultSubscriptions: getEnvSubscriptions(),
      defaultRecommendSource: config.recommendSource,
      defaultImageMode: config.imageProxyMode,
      defaultYellowFilter: config.yellowFilter,
      adminManaged: true,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}
