import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, RefreshCw } from 'lucide-react';
import { triggerHaptic } from '../core/nativeBridge';
import {
  calculatePondStats,
  DEFAULT_FEED_PRODUCTS,
  getActiveWithdrawals,
  todayStr
} from '../utils/aquaculture';

export default function TodayPage({
  dataset,
  weather,
  weatherLocation,
  onRefreshWeather,
  onMutate,
  onQuickEntry,
  onOpenPond,
  onGoTab,
  notify
}) {
  const [weatherExpanded, setWeatherExpanded] = useState(false);
  const [customAmounts, setCustomAmounts] = useState({});

  const today = todayStr();
  const ponds = dataset.ponds || [];
  const activePonds = ponds.filter((p) => p.status === 'active');
  const feedLogs = dataset.feedLogs || [];
  const costs = dataset.costs || [];
  const revenues = dataset.revenues || [];
  const meds = dataset.medicationLogs || [];
  const settings = dataset.settings || {};
  const feedProducts = Array.isArray(settings.shrimp_feed_products) && settings.shrimp_feed_products.length > 0
    ? settings.shrimp_feed_products : DEFAULT_FEED_PRODUCTS;

  const withdrawals = getActiveWithdrawals(ponds, meds);
  const fedTodayByPond = new Map();
  feedLogs.filter((f) => f.date === today).forEach((f) => {
    fedTodayByPond.set(f.pondId, (fedTodayByPond.get(f.pondId) || 0) + (Number(f.amount) || 0));
  });

  const residueWarnings = activePonds
    .map((p) => {
      const last = feedLogs.filter((f) => f.pondId === p.id).sort((a, b) => new Date(b.date) - new Date(a.date))[0];
      const txt = String(last?.residueLevel || last?.trayCheck || '');
      if (txt.includes('剩') || Number(last?.residueWeightKg) > 0) return { pond: p, last };
      return null;
    })
    .filter(Boolean);

  const getLastFeed = (pondId) =>
    feedLogs.filter((f) => f.pondId === pondId).sort((a, b) => new Date(b.date) - new Date(a.date))[0];

  const handleOneTapCheckin = async (pond) => {
    const last = getLastFeed(pond.id);
    const amount = Number(customAmounts[pond.id] ?? last?.amount ?? 20);
    if (!amount || amount <= 0) return notify('请先设置有效公斤数', 'warn');
    const brand = last?.feedBrand || feedProducts[0]?.name || '成长料';
    const prod = feedProducts.find((x) => x.name === brand);
    const bagKg = prod ? (Number(prod.bagWeightJin) || 100) * 0.5 : 50;
    const costAmt = prod && bagKg > 0 ? Number(((amount / bagKg) * (Number(prod.pricePerBag) || 0)).toFixed(2)) : 0;
    const cycleId = (dataset.cropCycles || []).find((c) => c.pondId === pond.id && c.status === 'active')?.id || null;
    const feedId = `feed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

    const mutations = [{
      entity: 'feed',
      data: {
        id: feedId,
        pondId: pond.id,
        cycleId,
        date: today,
        feedBrand: brand,
        feedType: prod?.feedType || last?.feedType || '成长料',
        amount,
        meals: last?.meals || 3,
        residueLevel: '基本吃完',
        trayCheck: '3h基本吃完(合适)',
        nextFeedAdjustPct: 0,
        note: '今日一键打卡'
      }
    }];
    if (costAmt > 0) {
      mutations.push({
        entity: 'cost',
        data: {
          id: `feed-cost-${feedId}`,
          pondId: pond.id,
          cycleId,
          type: '饲料',
          amount: costAmt,
          date: today,
          note: `【投料联动】${brand} ${amount}kg`
        }
      });
    }
    await onMutate(mutations);
    triggerHaptic('LIGHT');
    notify(`${pond.name} 今日 ${amount}kg 已打卡！`, 'success');
  };

  const totalRev = revenues.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const totalCost = costs.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const netProfit = totalRev - totalCost;
  const fedPondCount = activePonds.filter((p) => fedTodayByPond.has(p.id)).length;

  const riskBadgeClass = weather?.riskLevel === 'high' ? 'badge-danger' : weather?.riskLevel === 'medium' ? 'badge-warn' : 'badge-ok';

  return (
    <div className="page">
      {/* 1. 服务端代理气象风险卡 */}
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, cursor: 'pointer' }} onClick={() => setWeatherExpanded((v) => !v)}>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 14.5 }}>{weatherLocation || '浙江湖州南浔'}</strong>
              <span className={`badge ${riskBadgeClass}`}>
                {weather ? `气象${weather.riskLabel}` : '气象同步中'}
              </span>
              {weather?.temp != null && <span className="muted num">{weather.temp}°C · {Math.round(weather.pressure)}hPa</span>}
            </div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 4, color: weather?.riskLevel === 'high' ? 'var(--danger)' : 'var(--text-secondary)' }}>
              {weather?.headline || '正在从云服务器拉取最新气压与天气预报...'}
            </div>
          </div>
          {weatherExpanded ? <ChevronUp size={18} color="var(--text-muted)" /> : <ChevronDown size={18} color="var(--text-muted)" />}
        </div>

        {weatherExpanded && weather && (
          <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px dashed var(--border-subtle)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {(weather.advices || []).map((a, i) => <li key={i}>{a}</li>)}
            </ul>
            <button type="button" className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={onRefreshWeather}>
              <RefreshCw size={13} /> 刷新云端气象
            </button>
          </div>
        )}
      </div>

      {/* 2. 仅高危才出现的红线提醒 */}
      {(withdrawals.length > 0 || residueWarnings.length > 0) && (
        <div className="card" style={{ borderColor: 'rgba(220,38,38,0.35)', background: 'var(--danger-soft)', display: 'flex', flexDirection: 'column', gap: 6 }}>
          <strong style={{ fontSize: 13.5, color: 'var(--danger)', display: 'flex', alignItems: 'center', gap: 6 }}>
            <AlertTriangle size={15} /> 重点生产提醒
          </strong>
          {withdrawals.map((w) => (
            <div key={w.id} style={{ fontSize: 13 }} onClick={() => onOpenPond(w.pondId)}>
              🔴 <strong>{w.pondName}</strong> 休药期剩 <strong>{w.daysLeft} 天</strong>（{w.endDate} 前禁捕）
            </div>
          ))}
          {residueWarnings.map(({ pond, last }) => (
            <div key={pond.id} style={{ fontSize: 13 }} onClick={() => onQuickEntry('feed', pond.id)}>
              🟠 <strong>{pond.name}</strong> 上次料台：{last.residueLevel || last.trayCheck}，注意减料
            </div>
          ))}
        </div>
      )}

      {/* 3. 核心创新：今日投料 5 秒打卡清单 */}
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: 15 }}>今日投料打卡 ({fedPondCount}/{activePonds.length})</strong>
          <button type="button" className="btn btn-sm" onClick={() => onQuickEntry('feed')}>自定义投料</button>
        </div>

        {activePonds.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 12 }}>
            <div className="muted" style={{ marginBottom: 8 }}>暂无在养池塘</div>
            <button type="button" className="btn btn-sm btn-brand" onClick={() => onQuickEntry('pond')}>+ 新建池塘</button>
          </div>
        ) : (
          activePonds.map((pond) => {
            const fedKg = fedTodayByPond.get(pond.id) || 0;
            const last = getLastFeed(pond.id);
            const draftAmt = customAmounts[pond.id] ?? (last?.amount ?? 20);
            const stats = calculatePondStats(pond, dataset);

            if (fedKg > 0) {
              return (
                <div key={pond.id} style={{ padding: '10px 12px', borderRadius: 12, background: 'var(--success-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div onClick={() => onOpenPond(pond.id)} style={{ cursor: 'pointer' }}>
                    <strong style={{ fontSize: 14, color: 'var(--success)' }}>
                      <CheckCircle2 size={15} style={{ verticalAlign: -2, marginRight: 4 }} />
                      {pond.name}
                    </strong>
                    <div className="muted num">今日已喂 {fedKg} kg {stats.breakEvenPrice ? `· 保本价 ¥${stats.breakEvenPrice}/斤` : ''}</div>
                  </div>
                  <button type="button" className="btn btn-sm" onClick={() => onQuickEntry('feed', pond.id)}>加喂</button>
                </div>
              );
            }

            return (
              <div key={pond.id} style={{ padding: 12, borderRadius: 12, background: 'var(--bg-muted)', display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong onClick={() => onOpenPond(pond.id)} style={{ cursor: 'pointer', fontSize: 14.5 }}>{pond.name}</strong>
                  <span className="muted">昨日：{last ? `${last.feedBrand || '饲料'} ${last.amount}kg` : '暂无记录'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setCustomAmounts((m) => ({ ...m, [pond.id]: Math.max(1, Number(draftAmt) - 5) }))}>-5</button>
                    <strong className="num" style={{ minWidth: 64, textAlign: 'center', fontSize: 16 }}>{draftAmt} kg</strong>
                    <button type="button" className="btn btn-sm" onClick={() => setCustomAmounts((m) => ({ ...m, [pond.id]: Number(draftAmt) + 5 }))}>+5</button>
                  </div>
                  <button type="button" className="btn btn-sm btn-brand" onClick={() => handleOneTapCheckin(pond)}>
                    {last ? '同昨日打卡 ✓' : '一键打卡 ✓'}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* 4. 本季经营速览 */}
      <div className="card" onClick={() => onGoTab('ledger')} style={{ cursor: 'pointer' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <strong style={{ fontSize: 15 }}>本季经营总览</strong>
          <span className="muted">点此查明细 ›</span>
        </div>
        <div className="grid-3 num">
          <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
            <div className="muted">卖虾营收</div>
            <strong style={{ color: 'var(--success)' }}>¥{Math.round(totalRev).toLocaleString()}</strong>
          </div>
          <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
            <div className="muted">累计投入</div>
            <strong style={{ color: 'var(--expense)' }}>¥{Math.round(totalCost).toLocaleString()}</strong>
          </div>
          <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
            <div className="muted">当前盈余</div>
            <strong style={{ color: netProfit >= 0 ? 'var(--brand)' : 'var(--danger)' }}>
              {netProfit >= 0 ? `+¥${Math.round(netProfit).toLocaleString()}` : `-¥${Math.round(Math.abs(netProfit)).toLocaleString()}`}
            </strong>
          </div>
        </div>
      </div>
    </div>
  );
}
