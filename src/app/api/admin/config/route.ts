import { NextResponse } from 'next/server';
import { guardRequest, jsonError } from '@/lib/api-guard';
import { loadSiteConfig, resetSiteConfig, saveSiteConfig } from '@/lib/site-config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** 管理员后台读取完整片源与站点配置（严格需要 PASSWORD 登录） */
export async function GET(req: Request) {
  const guarded = guardRequest(req);
  if (guarded) return guarded;

  try {
    const { config, storage } = await loadSiteConfig();
    return NextResponse.json(
      { config, storage },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : '读取站点配置失败', 500);
  }
}

/** 管理员后台保存片源与全局策略（立即持久化并对全站前台观众生效） */
export async function PUT(req: Request) {
  const guarded = guardRequest(req);
  if (guarded) return guarded;

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError('请求体不是合法 JSON', 400);
  }

  try {
    const { config, storage } = await saveSiteConfig(body);
    return NextResponse.json(
      { config, storage },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : '保存站点配置失败', 500);
  }
}

/** 管理员重置配置为环境变量默认值 */
export async function DELETE(req: Request) {
  const guarded = guardRequest(req);
  if (guarded) return guarded;

  try {
    const { config, storage } = await resetSiteConfig();
    return NextResponse.json(
      { config, storage },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return jsonError(err instanceof Error ? err.message : '重置站点配置失败', 500);
  }
}
