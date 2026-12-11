import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MoonStar, Scissors, Sun, Type, X } from 'lucide-react';
import BottomNav from './components/BottomNav';
import LoginScreen from './components/LoginScreen';
import QuickEntrySheet from './components/QuickEntrySheet';
import ReceiptModal from './components/ReceiptModal';
import { authApi, getAuthSession } from './core/apiClient';
import { EMPTY_DATASET, getScopeKey } from './core/localDb';
import { isNativeApp, setupNativeShell, syncStatusBarTheme, watchNetwork } from './core/nativeBridge';
import { applyWebOtaUpdate, checkRemoteUpdate, markAppBundleReady } from './core/otaUpdater';
import { getServerUrl } from './core/serverDiscovery';
import { loadInitialLocal, mutateOptimistic, syncWithServer } from './core/syncEngine';
import LedgerPage from './pages/LedgerPage';
import MinePage from './pages/MinePage';
import PondsPage from './pages/PondsPage';
import SewingPage from './pages/SewingPage';
import TodayPage from './pages/TodayPage';
import { PRESET_LOCATIONS } from './utils/aquaculture';

export default function App() {
  const [session, setSession] = useState(() => getAuthSession());
  const [activeTab, setActiveTab] = useState('today');
  const [selectedPondId, setSelectedPondId] = useState(null);
  const [systemYear, setSystemYear] = useState(() => Number(localStorage.getItem('shrimp_v3_year')) || new Date().getFullYear());
  const [theme, setTheme] = useState(() => localStorage.getItem('shrimp_v3_theme') || 'day');
  const [largeFont, setLargeFont] = useState(() => localStorage.getItem('shrimp_v3_large_font') === 'true');

  const [dataset, setDataset] = useState(EMPTY_DATASET);
  const [pendingCount, setPendingCount] = useState(0);
  const [isOnline, setIsOnline] = useState(true);
  const [weather, setWeather] = useState(null);
  const [otaUpdate, setOtaUpdate] = useState(null);
  const [entryState, setEntryState] = useState({ open: false, mode: 'launcher', pondId: null, record: null });
  const [receiptRev, setReceiptRev] = useState(null);
  const [toasts, setToasts] = useState([]);
  const lastBackAt = useRef(0);

  const scopeKey = useMemo(
    () => (session?.user ? getScopeKey(getServerUrl(), session.user.id) : 'anon'),
    [session]
  );

  const weatherLoc = useMemo(() => {
    const saved = dataset.settings?.shrimp_weather_loc;
    if (saved?.lat && saved?.lon) return saved;
    try {
      const local = JSON.parse(localStorage.getItem('shrimp_v3_weather_loc') || 'null');
      if (local?.lat) return local;
    } catch {}
    return PRESET_LOCATIONS[0];
  }, [dataset.settings]);

  const notify = useCallback((message, type = 'info') => {
    const id = Date.now() + Math.random();
    setToasts((p) => [...p, { id, message, type }]);
    setTimeout(() => setToasts((p) => p.filter((x) => x.id !== id)), 3200);
  }, []);

  useEffect(() => {
    markAppBundleReady();
  }, []);

  useEffect(() => {
    document.body.dataset.theme = theme;
    localStorage.setItem('shrimp_v3_theme', theme);
    syncStatusBarTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (largeFont) document.body.classList.add('large-font');
    else document.body.classList.remove('large-font');
    localStorage.setItem('shrimp_v3_large_font', String(largeFont));
  }, [largeFont]);

  useEffect(() => {
    localStorage.setItem('shrimp_v3_year', String(systemYear));
  }, [systemYear]);

  const runSync = useCallback(async () => {
    if (!session?.user) return;
    try {
      const res = await syncWithServer(scopeKey);
      setDataset(res.dataset);
      setPendingCount(res.pendingCount);
      if (res.pushed > 0) {
        notify(`已同步 ${res.pushed} 条离线变更到云端`, 'success');
      }
    } catch (err) {
      if (err.authExpired) {
        setSession(null);
        notify('会话已失效，请重新登录', 'warn');
      }
    }
  }, [session, scopeKey, notify]);

  // 1. Instant local snapshot load -> background delta sync
  useEffect(() => {
    if (!session?.user) {
      setDataset(EMPTY_DATASET);
      setPendingCount(0);
      return;
    }
    loadInitialLocal(scopeKey).then(({ dataset: localDs, pendingCount: pc }) => {
      setDataset(localDs);
      setPendingCount(pc);
      runSync();
    });
  }, [session, scopeKey, runSync]);

  // 2. Network listener triggers immediate sync when back online
  useEffect(() => {
    let cleanup = () => {};
    watchNetwork((connected) => {
      setIsOnline(connected);
      if (connected && session?.user) runSync();
    }).then((fn) => { cleanup = fn; });
    return () => cleanup();
  }, [session, runSync]);

  // 3. Server-proxied weather fetch
  const refreshWeather = useCallback(async () => {
    if (!session?.user) return;
    try {
      const data = await authApi.fetchWeather(weatherLoc.lat, weatherLoc.lon);
      setWeather(data);
    } catch {}
  }, [session, weatherLoc]);

  useEffect(() => {
    if (!session?.user) return;
    refreshWeather();
    checkRemoteUpdate().then((info) => {
      if (info.hasWebOta || info.needsNativeApk) setOtaUpdate(info);
    }).catch(() => {});
  }, [session, refreshWeather]);

  // 4. Native Android back button
  useEffect(() => {
    let cleanup = () => {};
    setupNativeShell(async () => {
      if (entryState.open) return setEntryState((s) => ({ ...s, open: false }));
      if (receiptRev) return setReceiptRev(null);
      if (activeTab === 'ponds' && selectedPondId) return setSelectedPondId(null);
      if (activeTab !== 'today') return setActiveTab('today');
      const now = Date.now();
      if (now - lastBackAt.current < 2000) {
        try {
          const { App: CapApp } = await import('@capacitor/app');
          await CapApp.exitApp();
        } catch {}
      } else {
        lastBackAt.current = now;
        notify('再按一次退出智慧虾塘', 'info');
      }
    }).then((fn) => { cleanup = fn; });
    return () => cleanup();
  }, [entryState.open, receiptRev, activeTab, selectedPondId, notify]);

  const handleMutate = useCallback(async (mutations) => {
    const res = await mutateOptimistic(scopeKey, dataset, mutations);
    setDataset(res.dataset);
    setPendingCount(res.pendingCount);
    if (isOnline) {
      runSync();
    }
  }, [scopeKey, dataset, isOnline, runSync]);

  const handleChangeWeatherLoc = async (loc) => {
    localStorage.setItem('shrimp_v3_weather_loc', JSON.stringify(loc));
    await handleMutate([{ entity: 'setting', data: { key: 'shrimp_weather_loc', value: loc } }]);
    notify(`气象基地已切换为：${loc.name}`, 'success');
  };

  // Year scoped data slice
  const scopedDataset = useMemo(() => {
    const matchYr = (dateStr) => !dateStr || Number(String(dateStr).slice(0, 4)) === systemYear;
    return {
      ...dataset,
      ponds: (dataset.ponds || []).filter((p) => !p.stockedDate || Number(String(p.stockedDate).slice(0, 4)) === systemYear),
      feedLogs: (dataset.feedLogs || []).filter((x) => matchYr(x.date)),
      costs: (dataset.costs || []).filter((x) => matchYr(x.date)),
      revenues: (dataset.revenues || []).filter((x) => matchYr(x.date)),
      medicationLogs: (dataset.medicationLogs || []).filter((x) => matchYr(x.date)),
      samplings: (dataset.samplings || []).filter((x) => matchYr(x.date))
    };
  }, [dataset, systemYear]);

  if (!session?.user) {
    return (
      <>
        <LoginScreen onSuccess={() => setSession(getAuthSession())} notify={notify} />
        <div className="toast-wrap">
          {toasts.map((t) => (
            <div key={t.id} className="toast">
              <span>{t.message}</span>
              <X size={14} onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))} />
            </div>
          ))}
        </div>
      </>
    );
  }

  const pondNameMap = new Map((dataset.ponds || []).map((p) => [p.id, p.name]));
  const yearList = Array.from(new Set([new Date().getFullYear(), new Date().getFullYear() - 1, 2026, 2025, 2024])).sort((a, b) => b - a);

  return (
    <div className="shell">
      <header className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 19 }}>{activeTab === 'sewing' ? '✂️' : '🦐'}</span>
          <strong style={{ fontSize: 16 }}>
            {activeTab === 'today' ? '今天' : activeTab === 'ponds' ? (selectedPondId ? '塘口日记' : '塘口') : activeTab === 'ledger' ? '账本' : activeTab === 'sewing' ? '女工计件' : '我的'}
          </strong>
          <span
            style={{ width: 8, height: 8, borderRadius: '50%', background: isOnline ? 'var(--success)' : 'var(--warning)' }}
            title={isOnline ? '云端在线' : '离线模式'}
          />
          {pendingCount > 0 && <span className="badge badge-warn">待传 {pendingCount}</span>}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="pill-btn"
            style={activeTab === 'sewing' ? { borderColor: '#E11D48', color: '#E11D48', background: 'rgba(225,29,72,0.1)' } : {}}
            onClick={() => setActiveTab((t) => (t === 'sewing' ? 'today' : 'sewing'))}
            title="切换女工缝纫计件"
          >
            <Scissors size={13} /> {activeTab === 'sewing' ? '虾塘' : '女工'}
          </button>
          <select className="pill-btn" value={systemYear} onChange={(e) => setSystemYear(Number(e.target.value))}>
            {yearList.map((y) => <option key={y} value={y}>{y}年</option>)}
          </select>
          <button type="button" className="pill-btn" onClick={() => setLargeFont((v) => !v)} title="大字模式">
            <Type size={13} /> {largeFont ? '大' : '字'}
          </button>
          <button type="button" className="pill-btn" onClick={() => setTheme((t) => (t === 'day' ? 'night' : 'day'))} title="日夜切换">
            {theme === 'day' ? <MoonStar size={14} /> : <Sun size={14} />}
          </button>
        </div>
      </header>

      {otaUpdate?.hasWebOta && (
        <div style={{ margin: '10px 14px 0', padding: '10px 12px', borderRadius: 12, background: 'var(--brand-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--brand)' }}>
            发现新版本 v{otaUpdate.manifest.webVersion}
          </span>
          <button
            type="button"
            className="btn btn-sm btn-brand"
            onClick={() => applyWebOtaUpdate(otaUpdate.manifest, otaUpdate.fullBundleUrl).catch((e) => notify(e.message, 'danger'))}
          >
            {isNativeApp() ? '热更新' : '刷新'}
          </button>
        </div>
      )}

      <main>
        {activeTab === 'today' && (
          <TodayPage
            dataset={scopedDataset}
            weather={weather}
            weatherLocation={weatherLoc.name}
            onRefreshWeather={refreshWeather}
            onMutate={handleMutate}
            onQuickEntry={(mode, pondId) => setEntryState({ open: true, mode, pondId: pondId || null, record: null })}
            onOpenPond={(pid) => { setSelectedPondId(pid); setActiveTab('ponds'); }}
            onGoTab={setActiveTab}
            notify={notify}
          />
        )}

        {activeTab === 'ponds' && (
          <PondsPage
            scopeKey={scopeKey}
            dataset={scopedDataset}
            selectedPondId={selectedPondId}
            onSelectPond={setSelectedPondId}
            onQuickEntry={(mode, pondId, record) => setEntryState({ open: true, mode, pondId: pondId || null, record: record || null })}
            onMutate={handleMutate}
            onOpenReceipt={setReceiptRev}
            notify={notify}
          />
        )}

        {activeTab === 'ledger' && (
          <LedgerPage
            scopeKey={scopeKey}
            dataset={scopedDataset}
            onMutate={handleMutate}
            onOpenReceipt={setReceiptRev}
            notify={notify}
          />
        )}

        {activeTab === 'mine' && (
          <MinePage
            currentUser={session.user}
            isOnline={isOnline}
            pendingCount={pendingCount}
            dataset={dataset}
            weatherLoc={weatherLoc}
            onChangeWeatherLoc={handleChangeWeatherLoc}
            onSyncNow={runSync}
            onMutate={handleMutate}
            onOpenSewing={() => setActiveTab('sewing')}
            onLogout={async () => { await authApi.logout(); setSession(null); }}
            notify={notify}
          />
        )}

        {activeTab === 'sewing' && (
          <SewingPage
            scopeKey={scopeKey}
            notify={notify}
            onBackToShrimp={() => setActiveTab('today')}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onChangeTab={(t) => { if (t !== 'ponds') setSelectedPondId(null); setActiveTab(t); }}
        onQuickEntry={() => setEntryState({ open: true, mode: 'launcher', pondId: selectedPondId, record: null })}
      />

      <QuickEntrySheet
        open={entryState.open}
        initialMode={entryState.mode}
        initialPondId={entryState.pondId}
        initialRecord={entryState.record}
        scopeKey={scopeKey}
        dataset={dataset}
        onClose={() => setEntryState((s) => ({ ...s, open: false }))}
        onMutate={handleMutate}
        onReceiptGenerated={setReceiptRev}
        notify={notify}
      />

      {receiptRev && (
        <ReceiptModal
          revenue={receiptRev}
          pondName={pondNameMap.get(receiptRev.pondId)}
          onClose={() => setReceiptRev(null)}
        />
      )}

      <div className="toast-wrap">
        {toasts.map((t) => (
          <div key={t.id} className="toast" style={{ borderLeftColor: t.type === 'success' ? 'var(--success)' : t.type === 'danger' ? 'var(--danger)' : t.type === 'warn' ? 'var(--warning)' : 'var(--brand)' }}>
            <span>{t.message}</span>
            <X size={14} style={{ cursor: 'pointer' }} onClick={() => setToasts((p) => p.filter((x) => x.id !== t.id))} />
          </div>
        ))}
      </div>
    </div>
  );
}
