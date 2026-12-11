import React, { useEffect, useState } from 'react';
import {
  ArrowDownCircle, BookOpen, Check, Cloud, Copy, Download, LogOut, RefreshCw, Scissors, Server, Settings, Smartphone, Sun, Trash2, X
} from 'lucide-react';
import { authApi } from '../core/apiClient';
import { applyWebOtaUpdate, checkRemoteUpdate, CURRENT_NATIVE_VERSION, CURRENT_WEB_VERSION } from '../core/otaUpdater';
import { exportServerProfileToken, getBootstrapUrl, getServerUrl, importServerProfileToken, setBootstrapUrl } from '../core/serverDiscovery';
import { DEFAULT_COST_TYPES, DEFAULT_FEED_PRODUCTS, PRESET_LOCATIONS } from '../utils/aquaculture';

export default function MinePage({
  currentUser,
  isOnline,
  pendingCount,
  dataset,
  weatherLoc,
  onChangeWeatherLoc,
  onSyncNow,
  onMutate,
  onLogout,
  notify
}) {
  const [sessions, setSessions] = useState([]);
  const [showDevices, setShowDevices] = useState(false);
  const [showServer, setShowServer] = useState(false);
  const [showCatalog, setShowCatalog] = useState(false);
  const [showWeatherCfg, setShowWeatherCfg] = useState(false);
  const [showKnowledge, setShowKnowledge] = useState(false);
  const [showSewing, setShowSewing] = useState(false);

  const [serverInput, setServerInput] = useState(() => getServerUrl());
  const [bootstrapInput, setBootstrapInput] = useState(() => getBootstrapUrl());
  const [otaInfo, setOtaInfo] = useState(null);

  const [newFeedName, setNewFeedName] = useState('');
  const [newFeedPrice, setNewFeedPrice] = useState('185');
  const [newCostType, setNewCostType] = useState('');

  // Sewing local view state (loaded on demand)
  const [sewingEnabled, setSewingEnabled] = useState(() => localStorage.getItem('shrimp_v3_sewing_enabled') === 'true');

  const settings = dataset.settings || {};
  const feedProducts = Array.isArray(settings.shrimp_feed_products) && settings.shrimp_feed_products.length > 0
    ? settings.shrimp_feed_products : DEFAULT_FEED_PRODUCTS;
  const costTypes = Array.isArray(settings.shrimp_cost_types) && settings.shrimp_cost_types.length > 0
    ? settings.shrimp_cost_types : DEFAULT_COST_TYPES;

  const loadDevices = async () => {
    try {
      setSessions(await authApi.listSessions());
    } catch {}
  };

  useEffect(() => {
    if (showDevices) loadDevices();
  }, [showDevices]);

  const handleCheckOta = async () => {
    try {
      const info = await checkRemoteUpdate();
      setOtaInfo(info);
      if (!info.hasWebOta && !info.needsNativeApk) {
        notify(`当前已是最新版本 (v${CURRENT_WEB_VERSION})`, 'success');
      }
    } catch (err) {
      notify(`检查更新失败：${err.message}`, 'warn');
    }
  };

  const handleApplyOta = async () => {
    if (!otaInfo) return;
    try {
      const res = await applyWebOtaUpdate(otaInfo.manifest, otaInfo.fullBundleUrl);
      notify(`已更新至 v${res.version || otaInfo.manifest.webVersion}，正在生效...`, 'success');
    } catch (err) {
      notify(`热更新失败：${err.message}`, 'danger');
    }
  };

  const handleSaveServer = async () => {
    try {
      importServerProfileToken(serverInput);
      setBootstrapUrl(bootstrapInput);
      setServerInput(getServerUrl());
      await authApi.testHealth(getServerUrl());
      notify('服务器配置已更新并测试连通！', 'success');
      onSyncNow();
    } catch (err) {
      notify(`配置已保存，但连通测试失败：${err.message}`, 'warn');
    }
  };

  const handleCopyProfile = async () => {
    const code = exportServerProfileToken();
    try {
      await navigator.clipboard.writeText(code);
      notify('已复制服务器配置码（发给新手机粘贴即可切服）', 'success');
    } catch {
      prompt('请复制以下服务器配置码：', code);
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...dataset }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `shrimp-v3-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    notify('全量 JSON 备份已导出', 'success');
  };

  return (
    <div className="page">
      {/* 用户与同步状态 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 42, height: 42, borderRadius: 12, background: 'var(--brand-soft)', color: 'var(--brand)', display: 'grid', placeItems: 'center', fontWeight: 900, fontSize: 18 }}>
              {(currentUser?.displayName || currentUser?.username || '虾')[0]}
            </div>
            <div>
              <strong style={{ fontSize: 16 }}>{currentUser?.displayName || currentUser?.username}</strong>
              <div className="muted">账号：{currentUser?.username}</div>
            </div>
          </div>
          <span className={`badge ${isOnline ? 'badge-ok' : 'badge-warn'}`}>
            <Cloud size={12} /> {isOnline ? '云端在线' : '离线模式'}
          </span>
        </div>

        <div style={{ background: 'var(--bg-muted)', padding: '10px 12px', borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="muted num">
            待同步：<strong>{pendingCount}</strong> 条
            {dataset.lastSyncAt ? ` · 最近同步 ${new Date(dataset.lastSyncAt).toLocaleTimeString()}` : ''}
          </span>
          <button type="button" className="btn btn-sm btn-brand" onClick={onSyncNow}>
            <RefreshCw size={13} /> 同步
          </button>
        </div>
      </div>

      {/* 多设备管理 */}
      <div className="card">
        <button type="button" style={{ width: '100%', background: 'none', border: 'none', color: 'inherit', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: 0 }} onClick={() => setShowDevices((v) => !v)}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Smartphone size={17} color="var(--brand)" /> 登录设备管理（单账号多端）</strong>
          <span className="muted">查看/踢下线</span>
        </button>
        {showDevices && (
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {sessions.map((s) => (
              <div key={s.id} style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: 13.5 }}>{s.deviceName} {s.isCurrent && <span className="badge badge-ok">本机</span>}</strong>
                  <div className="muted">活跃：{new Date(s.lastActiveAt).toLocaleString()}</div>
                </div>
                {!s.isCurrent && (
                  <button type="button" className="btn btn-sm btn-danger" onClick={() => authApi.revokeSession(s.id).then(() => { loadDevices(); notify('已将该设备踢下线', 'info'); })}>
                    <Trash2 size={12} /> 踢出
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 线上热更新 OTA */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}><ArrowDownCircle size={17} color="var(--success)" /> 线上热更新 (OTA)</strong>
            <div className="muted">页面 v{CURRENT_WEB_VERSION} · 原生壳 v{CURRENT_NATIVE_VERSION}</div>
          </div>
          <button type="button" className="btn btn-sm" onClick={handleCheckOta}>检查更新</button>
        </div>
        {otaInfo?.hasWebOta && (
          <div style={{ background: 'var(--success-soft)', padding: 10, borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span style={{ fontSize: 13 }}>发现新版本 v{otaInfo.manifest.webVersion}：{otaInfo.manifest.releaseNotes}</span>
            <button type="button" className="btn btn-sm btn-success" onClick={handleApplyOta}>立即更新</button>
          </div>
        )}
        {otaInfo?.needsNativeApk && (
          <a href={otaInfo.fullApkUrl} target="_blank" rel="noreferrer" className="btn btn-sm btn-brand">
            下载新版安卓安装包的 APK (v{otaInfo.manifest.minNativeVersion})
          </a>
        )}
      </div>

      {/* 切换服务器（无感迁移） */}
      <div className="card">
        <button type="button" style={{ width: '100%', background: 'none', border: 'none', color: 'inherit', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: 0 }} onClick={() => setShowServer((v) => !v)}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Server size={17} color="var(--brand)" /> 服务器连接与快速迁移</strong>
          <span className="muted">配置</span>
        </button>
        {showServer && (
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="field">
              <label className="field-label">当前服务器地址（或粘贴 shrimp-server:// 配置码）</label>
              <input className="input" value={serverInput} onChange={(e) => setServerInput(e.target.value)} />
            </div>
            <div className="field">
              <label className="field-label">GitHub 引导路由兜底 URL（选填）</label>
              <input className="input" value={bootstrapInput} onChange={(e) => setBootstrapInput(e.target.value)} placeholder="https://raw.githubusercontent.com/.../server.json" />
            </div>
            <div className="grid-2">
              <button type="button" className="btn btn-sm" onClick={handleCopyProfile}><Copy size={13} /> 复制配置码</button>
              <button type="button" className="btn btn-sm btn-brand" onClick={handleSaveServer}><Check size={13} /> 保存并测试</button>
            </div>
          </div>
        )}
      </div>

      {/* 气象基地与常用料号 */}
      <div className="card">
        <button type="button" style={{ width: '100%', background: 'none', border: 'none', color: 'inherit', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: 0 }} onClick={() => setShowWeatherCfg((v) => !v)}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Sun size={17} color="var(--warning)" /> 气象基地位置</strong>
          <span className="muted">{weatherLoc?.name || '浙江湖州南浔'}</span>
        </button>
        {showWeatherCfg && (
          <div className="chip-row" style={{ marginTop: 10 }}>
            {PRESET_LOCATIONS.map((loc) => (
              <button key={loc.name} type="button" className={`chip ${weatherLoc?.name === loc.name ? 'selected' : ''}`} onClick={() => onChangeWeatherLoc(loc)}>
                {loc.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <button type="button" style={{ width: '100%', background: 'none', border: 'none', color: 'inherit', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: 0 }} onClick={() => setShowCatalog((v) => !v)}>
          <strong style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Settings size={17} color="var(--brand)" /> 常用料号与支出分类（云同步）</strong>
          <span className="muted">设置</span>
        </button>
        {showCatalog && (
          <div style={{ marginTop: 10, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div className="grid-2">
              <input className="input" value={newFeedName} onChange={(e) => setNewFeedName(e.target.value)} placeholder="新增料号名称" />
              <input className="input num" type="number" value={newFeedPrice} onChange={(e) => setNewFeedPrice(e.target.value)} placeholder="元/袋" />
            </div>
            <button type="button" className="btn btn-sm btn-brand" onClick={() => {
              if (!newFeedName.trim()) return;
              onMutate([{ entity: 'setting', data: { key: 'shrimp_feed_products', value: [...feedProducts, { name: newFeedName.trim(), feedType: '成长料', bagWeightJin: 100, pricePerBag: Number(newFeedPrice) || 180 }] } }]);
              setNewFeedName('');
              notify('已添加到云端', 'success');
            }}>添加料号</button>
            <div style={{ display: 'flex', gap: 8 }}>
              <input className="input" value={newCostType} onChange={(e) => setNewCostType(e.target.value)} placeholder="新增支出分类" />
              <button type="button" className="btn btn-sm btn-brand" onClick={() => {
                if (!newCostType.trim()) return;
                onMutate([{ entity: 'setting', data: { key: 'shrimp_cost_types', value: Array.from(new Set([...costTypes, newCostType.trim()])) } }]);
                setNewCostType('');
                notify('支出分类已保存', 'success');
              }}>添加</button>
            </div>
          </div>
        )}
      </div>

      {/* 实用工具与拓展模块 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <button type="button" className="btn" style={{ justifyContent: 'flex-start' }} onClick={() => setShowKnowledge(true)}>
          <BookOpen size={17} color="var(--brand)" /> 沼虾病害与养殖速查手册
        </button>
        <button type="button" className="btn" style={{ justifyContent: 'flex-start' }} onClick={handleExportJson}>
          <Download size={17} color="var(--success)" /> 导出本地全量 JSON 备份
        </button>
        <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 4px', fontSize: 14 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Scissors size={16} color="var(--expense)" /> 启用拓展工具：缝纫计件记账</span>
          <input type="checkbox" checked={sewingEnabled} onChange={(e) => { setSewingEnabled(e.target.checked); localStorage.setItem('shrimp_v3_sewing_enabled', String(e.target.checked)); }} />
        </label>
        {sewingEnabled && (
          <button type="button" className="btn btn-sm" onClick={() => setShowSewing(true)}>打开缝纫计件账本</button>
        )}
      </div>

      <button type="button" className="btn btn-danger" onClick={onLogout}>
        <LogOut size={16} /> 退出当前账号
      </button>

      {showKnowledge && (
        <div className="sheet-mask" onClick={(e) => { if (e.target === e.currentTarget) setShowKnowledge(false); }}>
          <div className="sheet">
            <div className="sheet-head"><strong>常见沼虾病害急救速查</strong><button type="button" className="btn btn-sm" onClick={() => setShowKnowledge(false)}><X size={16} /></button></div>
            <div className="sheet-body">
              {[
                ['低氧爬边挂草', '立即停喂上午料；全开增氧机；撒播过碳酸钠增氧片。'],
                ['倒藻与肝胰脏发白', '过硫酸氢钾改底吸附藻毒；聚维酮碘温和消毒；24h后补芽孢杆菌+小球藻。'],
                ['蜕壳软壳不硬', '连泼可溶性钙盐/超能钙与镁肥，搭配小苏打稳碱度。'],
                ['DIV1 虹彩病毒(白头病)', '严禁强刺激消毒药！专塘专网隔离，泼多维抗应激。']
              ].map(([t, desc]) => (
                <div key={t} className="card">
                  <strong>{t}</strong>
                  <div className="muted" style={{ marginTop: 4 }}>{desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showSewing && (
        <div className="sheet-mask" onClick={(e) => { if (e.target === e.currentTarget) setShowSewing(false); }}>
          <div className="sheet">
            <div className="sheet-head"><strong>缝纫计件拓展接口已保留</strong><button type="button" className="btn btn-sm" onClick={() => setShowSewing(false)}><X size={16} /></button></div>
            <div className="sheet-body muted">
              后端 `/api/sewing/*` 接口及迁移表结构均已完整保留在 v3 云端数据库中，如需使用完整缝纫录入界面，可在原 v2 组件无缝接入。
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
