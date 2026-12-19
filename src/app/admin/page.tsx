'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useQueryClient } from '@tanstack/react-query';
import { Header } from '@/components/header';
import { useAuth } from '@/components/auth';
import { useToast } from '@/components/toast';
import { Icon } from '@/components/icon';
import { Spinner } from '@/components/states';
import { api, STATUS_QUERY_KEY } from '@/lib/client-api';
import { applyEnvPresets } from '@/lib/subscription-sync';
import type { ManagedLiveSource, ManagedSource, SiteConfig } from '@/lib/types';
import { cn, validateSourceUrl } from '@/lib/utils';

type AdminTab = 'vod' | 'live' | 'policy';

interface ProbeStatus {
  loading?: boolean;
  ok?: boolean;
  ms?: number;
  count?: number;
  error?: string;
}

const EMPTY_CONFIG: SiteConfig = {
  sources: [],
  liveSources: [],
  recommendSource: 'douban',
  imageProxyMode: 'direct',
  yellowFilter: true,
  updatedAt: 0,
};

export default function AdminPage() {
  const { checked, verified, setupRequired, logout } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const passwordInputRef = useRef<HTMLInputElement>(null);

  const [tab, setTab] = useState<AdminTab>('vod');
  const [config, setConfig] = useState<SiteConfig>(EMPTY_CONFIG);
  const [storage, setStorage] = useState<'vercel-blob' | 'local' | 'env'>('env');
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  // 新增点播源表单
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [newDetail, setNewDetail] = useState('');
  const [newAdult, setNewAdult] = useState(false);
  const [searchText, setSearchText] = useState('');

  // 订阅导入
  const [subUrl, setSubUrl] = useState('');
  const [importingSub, setImportingSub] = useState(false);

  // 新增直播源表单
  const [newLiveName, setNewLiveName] = useState('');
  const [newLiveUrl, setNewLiveUrl] = useState('');
  const [newLiveEpg, setNewLiveEpg] = useState('');

  // 探活结果
  const [vodProbes, setVodProbes] = useState<Record<string, ProbeStatus>>({});
  const [liveProbes, setLiveProbes] = useState<Record<string, ProbeStatus>>({});
  const [testingAll, setTestingAll] = useState(false);

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await api.adminGetConfig();
      setConfig(res.config);
      setStorage(res.storage);
      setDirty(false);
    } catch (err) {
      toast(err instanceof Error ? err.message : '加载后台配置失败', 'error');
    } finally {
      setLoadingConfig(false);
    }
  }, [toast]);

  useEffect(() => {
    if (verified) {
      void loadConfig();
    } else if (checked) {
      passwordInputRef.current?.focus();
    }
  }, [verified, checked, loadConfig]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim() || loginLoading) return;
    setLoginLoading(true);
    setLoginError('');
    try {
      await api.login(password);
      setPassword('');
      // 刷新 /api/status 并同步 AuthProvider 状态
      const nextStatus = await api.status();
      queryClient.setQueryData(STATUS_QUERY_KEY, nextStatus);
      toast('欢迎回到放映室管理后台', 'success');
      window.location.reload();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '验证失败';
      setLoginError(msg === '需要登录' ? '管理密码错误，请重试' : msg);
      setPassword('');
      passwordInputRef.current?.focus();
    } finally {
      setLoginLoading(false);
    }
  };

  const patchConfig = (updater: (prev: SiteConfig) => SiteConfig) => {
    setConfig((prev) => updater(prev));
    setDirty(true);
  };

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await api.adminSaveConfig(config);
      setConfig(res.config);
      setStorage(res.storage);
      setDirty(false);
      // 立即刷新全站 /api/status 缓存，当前浏览器切回首页立刻生效
      const freshStatus = await api.status();
      queryClient.setQueryData(STATUS_QUERY_KEY, freshStatus);
      await applyEnvPresets(freshStatus);
      toast('片源配置已保存并同步至全站播放端', 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : '保存失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (!window.confirm('确定恢复为环境变量 DEFAULT_SOURCES 的默认片源配置吗？')) return;
    setSaving(true);
    try {
      const res = await api.adminResetConfig();
      setConfig(res.config);
      setStorage(res.storage);
      setDirty(false);
      const freshStatus = await api.status();
      queryClient.setQueryData(STATUS_QUERY_KEY, freshStatus);
      await applyEnvPresets(freshStatus);
      toast('已重置为默认片源配置', 'info');
    } catch (err) {
      toast(err instanceof Error ? err.message : '重置失败', 'error');
    } finally {
      setSaving(false);
    }
  };

  const addVodSource = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    const url = newUrl.trim().replace(/\/+$/, '');
    const detail = newDetail.trim().replace(/\/+$/, '');
    if (!name) {
      toast('请输入片源名称', 'warning');
      return;
    }
    if (!validateSourceUrl(url)) {
      toast('请输入合法的 http(s) 采集接口地址', 'warning');
      return;
    }
    if (config.sources.some((s) => s.url === url)) {
      toast('该采集地址已在列表中', 'warning');
      return;
    }
    const item: ManagedSource = {
      key: `adm_${Date.now().toString(36)}`,
      name,
      url,
      detail: detail && validateSourceUrl(detail) ? detail : undefined,
      isAdult: newAdult,
      enabled: true,
    };
    patchConfig((prev) => ({ ...prev, sources: [item, ...prev.sources] }));
    setNewName('');
    setNewUrl('');
    setNewDetail('');
    setNewAdult(false);
    toast(`已添加「${name}」，记得点击右上角保存生效`, 'success');
  };

  const importSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    const url = subUrl.trim();
    if (!validateSourceUrl(url)) {
      toast('请输入合法的订阅 JSON 链接', 'warning');
      return;
    }
    setImportingSub(true);
    try {
      const data = await api.fetchSourceList(url);
      let addedVod = 0;
      let addedLive = 0;
      patchConfig((prev) => {
        const existingVodUrls = new Set(prev.sources.map((s) => s.url));
        const nextVod = [...prev.sources];
        for (const s of data.sources) {
          const cleanUrl = s.url.replace(/\/+$/, '');
          if (existingVodUrls.has(cleanUrl)) continue;
          existingVodUrls.add(cleanUrl);
          addedVod++;
          nextVod.push({
            key: `sub_${Date.now().toString(36)}_${addedVod}`,
            name: s.name,
            url: cleanUrl,
            detail: s.detail,
            isAdult: s.isAdult,
            enabled: true,
          });
        }

        const existingLiveUrls = new Set(prev.liveSources.map((s) => s.url));
        const nextLive = [...prev.liveSources];
        for (const l of data.liveSources) {
          if (existingLiveUrls.has(l.url)) continue;
          existingLiveUrls.add(l.url);
          addedLive++;
          nextLive.push({
            key: `live_sub_${Date.now().toString(36)}_${addedLive}`,
            name: l.name,
            url: l.url,
            epg: l.epg,
            enabled: true,
          });
        }
        return { ...prev, sources: nextVod, liveSources: nextLive };
      });
      setSubUrl('');
      toast(`导入完成：新增 ${addedVod} 个点播源、${addedLive} 个直播源（请点击保存）`, 'success');
    } catch (err) {
      toast(err instanceof Error ? err.message : '导入订阅失败', 'error');
    } finally {
      setImportingSub(false);
    }
  };

  const testSingleVod = async (source: ManagedSource) => {
    setVodProbes((prev) => ({ ...prev, [source.key]: { loading: true } }));
    try {
      const r = await api.testSource(source.url);
      setVodProbes((prev) => ({
        ...prev,
        [source.key]: { loading: false, ok: r.ok, ms: r.ms, count: r.count, error: r.error },
      }));
    } catch (err) {
      setVodProbes((prev) => ({
        ...prev,
        [source.key]: { loading: false, ok: false, error: err instanceof Error ? err.message : '失败' },
      }));
    }
  };

  const testAllVod = async () => {
    if (testingAll || config.sources.length === 0) return;
    setTestingAll(true);
    try {
      const queue = [...config.sources];
      let idx = 0;
      const worker = async () => {
        while (idx < queue.length) {
          const src = queue[idx++];
          await testSingleVod(src);
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker));
      toast('全部点播源探活完成', 'info');
    } finally {
      setTestingAll(false);
    }
  };

  const addLiveSource = (e: React.FormEvent) => {
    e.preventDefault();
    const name = newLiveName.trim();
    const url = newLiveUrl.trim();
    const epg = newLiveEpg.trim();
    if (!name || !validateSourceUrl(url)) {
      toast('请输入合法的直播源名称与 M3U 地址', 'warning');
      return;
    }
    if (config.liveSources.some((l) => l.url === url)) {
      toast('该直播源地址已存在', 'warning');
      return;
    }
    const item: ManagedLiveSource = {
      key: `live_${Date.now().toString(36)}`,
      name,
      url,
      epg: epg && validateSourceUrl(epg) ? epg : undefined,
      enabled: true,
    };
    patchConfig((prev) => ({ ...prev, liveSources: [item, ...prev.liveSources] }));
    setNewLiveName('');
    setNewLiveUrl('');
    setNewLiveEpg('');
    toast(`已添加直播源「${name}」，请点击保存生效`, 'success');
  };

  const testSingleLive = async (live: ManagedLiveSource) => {
    setLiveProbes((prev) => ({ ...prev, [live.url]: { loading: true } }));
    const r = await api.liveTest(live.url);
    setLiveProbes((prev) => ({
      ...prev,
      [live.url]: { loading: false, ok: r.ok, ms: r.ms, count: r.count, error: r.error },
    }));
  };

  const filteredVod = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return config.sources;
    return config.sources.filter(
      (s) => s.name.toLowerCase().includes(q) || s.url.toLowerCase().includes(q)
    );
  }, [config.sources, searchText]);

  const enabledVodCount = config.sources.filter((s) => s.enabled).length;
  const enabledLiveCount = config.liveSources.filter((s) => s.enabled).length;

  return (
    <div className="min-h-screen flex flex-col cinema-page-enter">
      <Header />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 py-8">
        {!checked ? (
          <div className="py-24 flex justify-center">
            <Spinner size="lg" />
          </div>
        ) : !verified ? (
          /* 放映室后端管理员登录门禁 */
          <div className="max-w-md mx-auto mt-10">
            <div className={cn('admin-panel-card p-7 rounded-2xl', loginError && 'cinema-shake')}>
              <div className="flex items-center gap-2 text-[11px] font-mono uppercase tracking-[0.24em] text-amber-300/80 mb-3">
                <span className="cinema-screen-dot" />
                <span>PROJECTION BOOTH · ADMIN</span>
              </div>
              <h1 className="text-2xl font-bold brand-gradient mb-1.5">片源管理后台</h1>
              <p className="text-xs text-muted leading-relaxed mb-6">
                前台片库抽屉与视频放映已开放免授权访问；点播源、直播源与全局放映策略请在此登录后统一管理。
              </p>

              {setupRequired ? (
                <div className="rounded-xl border border-warning/30 bg-warning/10 p-4 text-xs text-content leading-relaxed">
                  当前服务器尚未配置 <code className="text-accent">PASSWORD</code> 环境变量，请先在部署平台配置管理密码后再进入后台。
                </div>
              ) : (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <label className="block text-xs text-muted mb-1.5" htmlFor="admin-password">
                      管理员密码
                    </label>
                    <input
                      id="admin-password"
                      ref={passwordInputRef}
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input w-full h-11"
                      placeholder="请输入管理密码"
                      autoComplete="current-password"
                    />
                  </div>
                  {loginError && <p className="text-xs text-danger">{loginError}</p>}
                  <button
                    type="submit"
                    disabled={loginLoading || !password.trim()}
                    className="btn-primary w-full h-11 font-medium"
                  >
                    {loginLoading ? '验证中...' : '解锁放映室控制台'}
                  </button>
                </form>
              )}

              <div className="mt-6 pt-4 border-t border-line flex items-center justify-between text-xs text-faint">
                <span>站长 QQ：2691004662</span>
                <Link href="/" className="text-accent hover:underline">
                  返回片库抽屉 →
                </Link>
              </div>
            </div>
          </div>
        ) : (
          /* 已授权：完整片源与放映策略后台 */
          <div className="space-y-6">
            {/* 顶部控制台总览条 */}
            <div className="admin-panel-card rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.24em] text-amber-300/80 mb-1">
                  <span className="cinema-screen-dot" />
                  <span>CONTROL DECK · {storage === 'vercel-blob' ? 'VERCEL BLOB SYNC' : 'LOCAL CONFIG'}</span>
                </div>
                <h1 className="text-xl sm:text-2xl font-bold text-content">NolenTV 放映室后端管理</h1>
                <p className="text-xs text-muted mt-1">
                  当前全站启用 <strong className="text-accent">{enabledVodCount}</strong>/{config.sources.length} 个点播源 ·{' '}
                  <strong className="text-accent">{enabledLiveCount}</strong>/{config.liveSources.length} 个直播源 · 前台观看免登录
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Link href="/" className="btn-ghost btn-sm">
                  返回放映厅
                </Link>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="btn-ghost btn-sm text-muted hover:text-danger"
                >
                  退出登录
                </button>
                <button
                  type="button"
                  onClick={() => void handleSave()}
                  disabled={saving}
                  className={cn(
                    'btn-primary btn-sm px-4 font-medium',
                    dirty && 'ring-2 ring-amber-400/50'
                  )}
                >
                  {saving ? '同步中...' : dirty ? '保存并同步全站 ●' : '已同步全站'}
                </button>
              </div>
            </div>

            {/* 选项卡 */}
            <div className="flex flex-wrap items-center gap-2">
              {([
                { id: 'vod', label: `点播片源 (${enabledVodCount}/${config.sources.length})` },
                { id: 'live', label: `直播源 (${enabledLiveCount}/${config.liveSources.length})` },
                { id: 'policy', label: '放映室全局策略' },
              ] as const).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'px-4 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all border',
                    tab === t.id
                      ? 'bg-accent text-on-accent border-accent shadow-lg shadow-accent/20'
                      : 'bg-surface-raised/70 text-muted border-line hover:text-content hover:border-accent/40'
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {loadingConfig ? (
              <div className="py-16 flex justify-center">
                <Spinner size="lg" />
              </div>
            ) : tab === 'vod' ? (
              <div className="space-y-5">
                {/* 添加新点播源 + 订阅导入 */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <form onSubmit={addVodSource} className="admin-panel-card rounded-2xl p-4 space-y-3">
                    <h2 className="text-sm font-semibold text-content">添加点播源（Apple CMS）</h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        className="input w-full"
                        placeholder="源名称（如：极速资源）"
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                      />
                      <input
                        className="input w-full"
                        placeholder="详情页域名（可选）"
                        value={newDetail}
                        onChange={(e) => setNewDetail(e.target.value)}
                      />
                    </div>
                    <input
                      className="input w-full"
                      placeholder="https://example.com/api.php/provide/vod"
                      value={newUrl}
                      onChange={(e) => setNewUrl(e.target.value)}
                    />
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-2 text-xs text-muted cursor-pointer">
                        <input
                          type="checkbox"
                          checked={newAdult}
                          onChange={(e) => setNewAdult(e.target.checked)}
                          className="rounded border-line"
                        />
                        标记为 18+ 源
                      </label>
                      <button type="submit" className="btn-primary btn-sm">
                        添加到列表
                      </button>
                    </div>
                  </form>

                  <form onSubmit={importSubscription} className="admin-panel-card rounded-2xl p-4 space-y-3">
                    <h2 className="text-sm font-semibold text-content">导入远程订阅（SourceList / TVBOX JSON）</h2>
                    <p className="text-xs text-faint">
                      自动解析远程 JSON 并将有效点播源与直播源合并至当前列表，已存在的地址自动去重。
                    </p>
                    <input
                      className="input w-full"
                      placeholder="https://.../sources.json"
                      value={subUrl}
                      onChange={(e) => setSubUrl(e.target.value)}
                    />
                    <div className="flex justify-end">
                      <button type="submit" disabled={importingSub} className="btn-ghost btn-sm">
                        {importingSub ? '解析导入中...' : '解析并合并源'}
                      </button>
                    </div>
                  </form>
                </div>

                {/* 批量操作条 */}
                <div className="admin-panel-card rounded-2xl p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      className="input h-9 w-full sm:w-64"
                      placeholder="筛选片源名称或域名..."
                      value={searchText}
                      onChange={(e) => setSearchText(e.target.value)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() =>
                          patchConfig((prev) => ({
                            ...prev,
                            sources: prev.sources.map((s) => ({ ...s, enabled: true })),
                          }))
                        }
                      >
                        全部启用
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() =>
                          patchConfig((prev) => ({
                            ...prev,
                            sources: prev.sources.map((s) => ({ ...s, enabled: false })),
                          }))
                        }
                      >
                        全部停用
                      </button>
                      <button
                        type="button"
                        disabled={testingAll}
                        className="btn-ghost btn-sm"
                        onClick={() => void testAllVod()}
                      >
                        {testingAll ? '探活测速中...' : '全部探活测速'}
                      </button>
                    </div>
                  </div>

                  {filteredVod.length === 0 ? (
                    <p className="text-center text-xs text-faint py-10">暂无匹配的点播片源</p>
                  ) : (
                    <div className="divide-y divide-line">
                      {filteredVod.map((src) => {
                        const probe = vodProbes[src.key];
                        return (
                          <div
                            key={src.key}
                            className="py-3 flex flex-wrap sm:flex-nowrap items-center gap-3"
                          >
                            <label className="inline-flex items-center gap-2.5 cursor-pointer shrink-0">
                              <input
                                type="checkbox"
                                checked={src.enabled}
                                onChange={(e) =>
                                  patchConfig((prev) => ({
                                    ...prev,
                                    sources: prev.sources.map((item) =>
                                      item.key === src.key ? { ...item, enabled: e.target.checked } : item
                                    ),
                                  }))
                                }
                                className="w-4 h-4 accent-cyan-400 cursor-pointer"
                              />
                              <span
                                className={cn(
                                  'text-xs font-mono px-1.5 py-0.5 rounded',
                                  src.enabled ? 'bg-success/15 text-success' : 'bg-chip text-faint'
                                )}
                              >
                                {src.enabled ? 'ON' : 'OFF'}
                              </span>
                            </label>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-content truncate">{src.name}</span>
                                {src.isAdult && (
                                  <span className="tag bg-pink-500/15 text-pink-400">18+</span>
                                )}
                                {probe && !probe.loading && (
                                  <span
                                    className={cn(
                                      'tag font-mono',
                                      probe.ok ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
                                    )}
                                  >
                                    {probe.ok ? `${probe.ms}ms` : probe.error || '不可达'}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-faint truncate">{src.url}</p>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                className="btn-ghost btn-sm"
                                disabled={probe?.loading}
                                onClick={() => void testSingleVod(src)}
                              >
                                {probe?.loading ? '测速...' : '测试'}
                              </button>
                              <button
                                type="button"
                                className="btn-ghost btn-sm text-muted hover:text-danger"
                                onClick={() =>
                                  patchConfig((prev) => ({
                                    ...prev,
                                    sources: prev.sources.filter((item) => item.key !== src.key),
                                  }))
                                }
                                aria-label={`删除 ${src.name}`}
                              >
                                <Icon name="close" className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : tab === 'live' ? (
              <div className="space-y-5">
                <form onSubmit={addLiveSource} className="admin-panel-card rounded-2xl p-4 space-y-3">
                  <h2 className="text-sm font-semibold text-content">添加直播源（M3U 订阅）</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      className="input w-full"
                      placeholder="直播源名称"
                      value={newLiveName}
                      onChange={(e) => setNewLiveName(e.target.value)}
                    />
                    <input
                      className="input w-full"
                      placeholder="XMLTV 节目单 EPG 地址（可选）"
                      value={newLiveEpg}
                      onChange={(e) => setNewLiveEpg(e.target.value)}
                    />
                  </div>
                  <input
                    className="input w-full"
                    placeholder="https://example.com/live.m3u"
                    value={newLiveUrl}
                    onChange={(e) => setNewLiveUrl(e.target.value)}
                  />
                  <div className="flex justify-end">
                    <button type="submit" className="btn-primary btn-sm">
                      添加直播源
                    </button>
                  </div>
                </form>

                <div className="admin-panel-card rounded-2xl p-4">
                  {config.liveSources.length === 0 ? (
                    <p className="text-center text-xs text-faint py-10">暂无配置直播源</p>
                  ) : (
                    <div className="divide-y divide-line">
                      {config.liveSources.map((live) => {
                        const probe = liveProbes[live.url];
                        return (
                          <div key={live.url} className="py-3 flex flex-wrap sm:flex-nowrap items-center gap-3">
                            <input
                              type="checkbox"
                              checked={live.enabled}
                              onChange={(e) =>
                                patchConfig((prev) => ({
                                  ...prev,
                                  liveSources: prev.liveSources.map((item) =>
                                    item.url === live.url ? { ...item, enabled: e.target.checked } : item
                                  ),
                                }))
                              }
                              className="w-4 h-4 accent-cyan-400 cursor-pointer shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="text-sm font-medium text-content truncate">{live.name}</span>
                                {probe && !probe.loading && (
                                  <span
                                    className={cn(
                                      'tag font-mono',
                                      probe.ok ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger'
                                    )}
                                  >
                                    {probe.ok ? `${probe.count} 频道 · ${probe.ms}ms` : probe.error || '失败'}
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-faint truncate">{live.url}</p>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                className="btn-ghost btn-sm"
                                disabled={probe?.loading}
                                onClick={() => void testSingleLive(live)}
                              >
                                {probe?.loading ? '检测...' : '检测'}
                              </button>
                              <button
                                type="button"
                                className="btn-ghost btn-sm text-muted hover:text-danger"
                                onClick={() =>
                                  patchConfig((prev) => ({
                                    ...prev,
                                    liveSources: prev.liveSources.filter((item) => item.url !== live.url),
                                  }))
                                }
                              >
                                <Icon name="close" className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* 全局放映室策略 */
              <div className="admin-panel-card rounded-2xl p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
                  <div>
                    <h3 className="text-sm font-semibold text-content">首页片库抽屉推荐源</h3>
                    <p className="text-xs text-faint mt-0.5">决定前台 3D 胶卷/碟片抽屉默认展示的影片片单。</p>
                  </div>
                  <div className="flex gap-1.5">
                    {([
                      { id: 'douban', label: '豆瓣热门' },
                      { id: 'bangumi', label: 'Bangumi 新番' },
                      { id: 'hot-list', label: '影视热榜' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchConfig((prev) => ({ ...prev, recommendSource: opt.id }))}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs border transition-colors',
                          config.recommendSource === opt.id
                            ? 'bg-accent text-on-accent border-accent font-medium'
                            : 'bg-chip text-muted border-line hover:text-content'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-line">
                  <div>
                    <h3 className="text-sm font-semibold text-content">封面图加载模式</h3>
                    <p className="text-xs text-faint mt-0.5">直连更快；如遇防盗链或地区封锁可改为服务端代理。</p>
                  </div>
                  <div className="flex gap-1.5">
                    {([
                      { id: 'direct', label: '直连（推荐）' },
                      { id: 'proxy', label: '服务端代理' },
                    ] as const).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => patchConfig((prev) => ({ ...prev, imageProxyMode: opt.id }))}
                        className={cn(
                          'px-3 py-1.5 rounded-lg text-xs border transition-colors',
                          config.imageProxyMode === opt.id
                            ? 'bg-accent text-on-accent border-accent font-medium'
                            : 'bg-chip text-muted border-line hover:text-content'
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 pb-4 border-b border-line">
                  <div>
                    <h3 className="text-sm font-semibold text-content">成人内容过滤</h3>
                    <p className="text-xs text-faint mt-0.5">开启后自动过滤检索结果中的成人分类条目。</p>
                  </div>
                  <label className="inline-flex items-center gap-2 cursor-pointer text-xs text-content">
                    <input
                      type="checkbox"
                      checked={config.yellowFilter}
                      onChange={(e) => patchConfig((prev) => ({ ...prev, yellowFilter: e.target.checked }))}
                      className="w-4 h-4 accent-cyan-400"
                    />
                    <span>{config.yellowFilter ? '已开启过滤' : '已关闭过滤'}</span>
                  </label>
                </div>

                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-content">重置为默认环境变量配置</h3>
                    <p className="text-xs text-faint mt-0.5">清除持久化覆盖，重新采用 Vercel 环境变量中的 DEFAULT_SOURCES。</p>
                  </div>
                  <button type="button" onClick={() => void handleReset()} className="btn-ghost btn-sm text-danger">
                    恢复默认
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
