import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DELETE, GET, PUT } from './route';
import { SESSION_COOKIE, signSession } from '@/lib/auth';
import { clearSiteConfigCache } from '@/lib/site-config';

function authCookie(): string {
  return `${SESSION_COOKIE}=${signSession().token}`;
}

beforeAll(() => {
  process.env.PASSWORD = 'test-admin-password';
  process.env.DEFAULT_SOURCES = JSON.stringify([
    { name: '测试源A', url: 'https://cms-a.example.com/api.php/provide/vod' },
  ]);
});

beforeEach(() => {
  clearSiteConfigCache();
});

describe('/api/admin/config', () => {
  it('未登录返回 401，未配置 PASSWORD 返回 503', async () => {
    const unauth = await GET(new Request('https://local.test/api/admin/config'));
    expect(unauth.status).toBe(401);

    const saved = process.env.PASSWORD;
    delete process.env.PASSWORD;
    try {
      const noPwd = await GET(new Request('https://local.test/api/admin/config'));
      expect(noPwd.status).toBe(503);
    } finally {
      process.env.PASSWORD = saved;
    }
  });

  it('登录后可读取、保存并清洗片源配置，并支持重置回默认值', async () => {
    const getRes = await GET(
      new Request('https://local.test/api/admin/config', {
        headers: { cookie: authCookie() },
      })
    );
    expect(getRes.status).toBe(200);
    const initial = (await getRes.json()) as { config: { sources: Array<{ name: string; enabled: boolean }> } };
    expect(initial.config.sources).toHaveLength(1);
    expect(initial.config.sources[0]).toMatchObject({ name: '测试源A', enabled: true });

    const putRes = await PUT(
      new Request('https://local.test/api/admin/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', cookie: authCookie() },
        body: JSON.stringify({
          sources: [
            { key: 's1', name: '启用源', url: 'https://good.example.com/api.php/provide/vod/', enabled: true },
            { key: 's2', name: '停用源', url: 'https://off.example.com/api.php/provide/vod', enabled: false },
            { key: 'bad', name: '非法协议', url: 'file:///etc/passwd', enabled: true },
          ],
          liveSources: [
            { key: 'l1', name: '央视', url: 'https://live.example.com/tv.m3u', enabled: true },
          ],
          recommendSource: 'bangumi',
          imageProxyMode: 'proxy',
          yellowFilter: false,
        }),
      })
    );
    expect(putRes.status).toBe(200);
    const updated = (await putRes.json()) as {
      config: {
        sources: Array<{ key: string; url: string; enabled: boolean }>;
        liveSources: Array<{ name: string }>;
        recommendSource: string;
        imageProxyMode: string;
        yellowFilter: boolean;
      };
    };
    expect(updated.config.sources).toHaveLength(2);
    expect(updated.config.sources[0].url).toBe('https://good.example.com/api.php/provide/vod');
    expect(updated.config.sources[1].enabled).toBe(false);
    expect(updated.config.liveSources).toHaveLength(1);
    expect(updated.config.recommendSource).toBe('bangumi');
    expect(updated.config.imageProxyMode).toBe('proxy');
    expect(updated.config.yellowFilter).toBe(false);

    const delRes = await DELETE(
      new Request('https://local.test/api/admin/config', {
        method: 'DELETE',
        headers: { cookie: authCookie() },
      })
    );
    expect(delRes.status).toBe(200);
    const reset = (await delRes.json()) as { config: { sources: Array<{ name: string }> } };
    expect(reset.config.sources.map((s) => s.name)).toEqual(['测试源A']);
  });
});
