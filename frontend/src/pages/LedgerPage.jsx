import React, { useMemo, useState } from 'react';
import {
  ArcElement, BarElement, CategoryScale, Chart as ChartJS, Legend, LinearScale, Tooltip
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import { Plus, Trash2 } from 'lucide-react';
import { resolveMediaUrl } from '../core/apiClient';
import { formatCnDate, parseNoteMeta } from '../utils/aquaculture';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

export default function LedgerPage({ scopeKey, dataset, onMutate, onOpenReceipt, notify }) {
  const [tab, setTab] = useState('stream'); // 'stream' | 'charts' | 'history'
  const [filterKind, setFilterKind] = useState('all');
  const [pondFilter, setPondFilter] = useState('all');
  const [previewImg, setPreviewImg] = useState('');
  const [showHistForm, setShowHistForm] = useState(false);
  const [histForm, setHistForm] = useState({ year: new Date().getFullYear() - 1, period: '', totalRevenue: '', totalCost: '', totalWeight: '', note: '' });

  const ponds = dataset.ponds || [];
  const pondMap = useMemo(() => new Map(ponds.map((p) => [p.id, p.name])), [ponds]);

  const costs = (dataset.costs || []).filter((c) => pondFilter === 'all' || c.pondId === pondFilter);
  const revs = (dataset.revenues || []).filter((r) => pondFilter === 'all' || r.pondId === pondFilter);

  const totalRev = revs.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const totalCost = costs.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const net = totalRev - totalCost;

  // Group stream by YYYY-MM
  const groupedMonths = useMemo(() => {
    const items = [
      ...revs.map((r) => ({
        kind: 'rev', entity: 'revenue', id: r.id, date: r.date || '', pondId: r.pondId,
        title: `${r.type || '成虾销售'} · ${r.weight || '--'}斤`,
        amount: Number(r.amount) || 0,
        note: parseNoteMeta(r.note).cleanNote || (r.buyer ? `买家：${r.buyer}` : ''),
        photoUrl: r.photoUrl,
        raw: r
      })),
      ...costs.map((c) => ({
        kind: 'cost', entity: 'cost', id: c.id, date: c.date || '', pondId: c.pondId,
        title: c.type,
        amount: Number(c.amount) || 0,
        note: c.note || '',
        photoUrl: c.photoUrl
      }))
    ]
      .filter((x) => {
        if (filterKind === 'rev') return x.kind === 'rev';
        if (filterKind === 'cost') return x.kind === 'cost';
        if (filterKind === 'photo') return Boolean(x.photoUrl);
        return true;
      })
      .sort((a, b) => new Date(b.date) - new Date(a.date));

    const groups = new Map();
    items.forEach((it) => {
      const ym = String(it.date).slice(0, 7) || '未知月份';
      if (!groups.has(ym)) groups.set(ym, { ym, rev: 0, cost: 0, items: [] });
      const g = groups.get(ym);
      if (it.kind === 'rev') g.rev += it.amount;
      else g.cost += it.amount;
      g.items.push(it);
    });
    return Array.from(groups.values());
  }, [revs, costs, filterKind]);

  const costByType = useMemo(() => {
    const map = {};
    costs.forEach((c) => { map[c.type] = (map[c.type] || 0) + (Number(c.amount) || 0); });
    return Object.entries(map).sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [costs]);

  const openPhoto = async (raw) => {
    const u = await resolveMediaUrl(scopeKey, raw);
    if (u) setPreviewImg(u);
  };

  const submitHist = async (e) => {
    e.preventDefault();
    const r = Number(histForm.totalRevenue) || 0;
    const c = Number(histForm.totalCost) || 0;
    await onMutate([{
      entity: 'historical',
      data: {
        id: `hist-${Date.now()}`,
        year: Number(histForm.year),
        dimension: 'annual',
        period: histForm.period || `${histForm.year}年汇总`,
        totalWeight: histForm.totalWeight ? Number(histForm.totalWeight) : null,
        totalRevenue: r,
        totalCost: c,
        netProfit: r - c,
        note: histForm.note
      }
    }]);
    setShowHistForm(false);
    notify('往年对比记录已保存！', 'success');
  };

  return (
    <div className="page">
      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
          <strong style={{ fontSize: 16 }}>📒 经营账本</strong>
          <select className="select" style={{ width: 'auto', minHeight: 34, padding: '4px 10px', fontSize: 12.5 }} value={pondFilter} onChange={(e) => setPondFilter(e.target.value)}>
            <option value="all">全部塘口</option>
            {ponds.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
        <div className="grid-3 num">
          <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
            <div className="muted">总收入</div>
            <strong style={{ color: 'var(--success)' }}>¥{Math.round(totalRev).toLocaleString()}</strong>
          </div>
          <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
            <div className="muted">总支出</div>
            <strong style={{ color: 'var(--expense)' }}>¥{Math.round(totalCost).toLocaleString()}</strong>
          </div>
          <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
            <div className="muted">净盈余</div>
            <strong style={{ color: net >= 0 ? 'var(--brand)' : 'var(--danger)' }}>
              {net >= 0 ? `+¥${Math.round(net).toLocaleString()}` : `-¥${Math.round(Math.abs(net)).toLocaleString()}`}
            </strong>
          </div>
        </div>
      </div>

      <div className="chip-row">
        {[['stream', '按月流水'], ['charts', '盈亏图表'], ['history', '往年对比']].map(([k, l]) => (
          <button key={k} type="button" className={`chip ${tab === k ? 'selected' : ''}`} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>

      {tab === 'stream' && (
        <>
          <div className="chip-row">
            {[['all', '全部'], ['rev', '只看卖虾'], ['cost', '只看支出'], ['photo', '有单据']].map(([k, l]) => (
              <button key={k} type="button" className={`chip ${filterKind === k ? 'selected' : ''}`} onClick={() => setFilterKind(k)}>{l}</button>
            ))}
          </div>

          {groupedMonths.length === 0 ? (
            <div className="card muted" style={{ textAlign: 'center', padding: 20 }}>暂无账目流水</div>
          ) : (
            groupedMonths.map((g) => (
              <div key={g.ym} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 4px 0', fontSize: 12.5, fontWeight: 700, color: 'var(--text-secondary)' }}>
                  <span>{g.ym}</span>
                  <span className="num">收 ¥{Math.round(g.rev).toLocaleString()} · 支 ¥{Math.round(g.cost).toLocaleString()}</span>
                </div>
                {g.items.map((it) => (
                  <div key={`${it.kind}-${it.id}`} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span className={`badge ${it.kind === 'rev' ? 'badge-ok' : 'badge-warn'}`}>{it.kind === 'rev' ? '收入' : '支出'}</span>
                        <strong style={{ fontSize: 14 }}>{it.title}</strong>
                      </div>
                      <div className="muted" style={{ marginTop: 2 }}>{formatCnDate(it.date)} · {pondMap.get(it.pondId) || '未知塘'}</div>
                      {it.note && <div className="muted">{it.note}</div>}
                      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                        {it.photoUrl && <button type="button" className="btn btn-sm" onClick={() => openPhoto(it.photoUrl)}>查看照片</button>}
                        {it.raw && <button type="button" className="btn btn-sm" onClick={() => onOpenReceipt(it.raw)}>对账单</button>}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right', flexShrink: 0 }}>
                      <strong className="num" style={{ display: 'block', color: it.kind === 'rev' ? 'var(--success)' : 'var(--expense)', marginBottom: 6 }}>
                        {it.kind === 'rev' ? '+' : '-'}¥{it.amount.toFixed(0)}
                      </strong>
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => window.confirm('删除该账目？') && onMutate([{ op: 'delete', entity: it.entity, data: { id: it.id } }])}>
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ))
          )}
        </>
      )}

      {tab === 'charts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="card">
            <strong style={{ display: 'block', marginBottom: 10 }}>各塘收支对比</strong>
            {ponds.length > 0 ? (
              <Bar data={{
                labels: ponds.map((p) => p.name),
                datasets: [
                  { label: '营收', data: ponds.map((p) => (dataset.revenues || []).filter((r) => r.pondId === p.id).reduce((s, r) => s + Number(r.amount || 0), 0)), backgroundColor: '#0D9488' },
                  { label: '支出', data: ponds.map((p) => (dataset.costs || []).filter((c) => c.pondId === p.id).reduce((s, c) => s + Number(c.amount || 0), 0)), backgroundColor: '#EA580C' }
                ]
              }} />
            ) : <div className="muted">暂无池塘数据</div>}
          </div>
          <div className="card">
            <strong style={{ display: 'block', marginBottom: 10 }}>成本结构前 6 项</strong>
            {costByType.length > 0 ? (
              <Doughnut data={{
                labels: costByType.map(([k]) => k),
                datasets: [{ data: costByType.map(([, v]) => v), backgroundColor: ['#0284C7', '#0D9488', '#D97706', '#EA580C', '#6366F1', '#EC4899'] }]
              }} />
            ) : <div className="muted">暂无成本数据</div>}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong>历年总结对比</strong>
            <button type="button" className="btn btn-sm btn-brand" onClick={() => setShowHistForm((v) => !v)}><Plus size={14} /> 补录往年</button>
          </div>
          {showHistForm && (
            <form className="card" onSubmit={submitHist} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div className="grid-2">
                <input className="input num" type="number" value={histForm.year} onChange={(e) => setHistForm((p) => ({ ...p, year: e.target.value }))} placeholder="年份" required />
                <input className="input" value={histForm.period} onChange={(e) => setHistForm((p) => ({ ...p, period: e.target.value }))} placeholder="标题如 2025年汇总" />
              </div>
              <div className="grid-2">
                <input className="input num" type="number" value={histForm.totalRevenue} onChange={(e) => setHistForm((p) => ({ ...p, totalRevenue: e.target.value }))} placeholder="总营收(元)" required />
                <input className="input num" type="number" value={histForm.totalCost} onChange={(e) => setHistForm((p) => ({ ...p, totalCost: e.target.value }))} placeholder="总成本(元)" required />
              </div>
              <input className="input" value={histForm.note} onChange={(e) => setHistForm((p) => ({ ...p, note: e.target.value }))} placeholder="年度总结" />
              <button type="submit" className="btn btn-brand">保存</button>
            </form>
          )}
          {(dataset.historicalRecords || []).map((h) => (
            <div key={h.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong>{h.year}年 · {h.period}</strong>
                <div className="muted num">收 ¥{Number(h.totalRevenue).toLocaleString()} · 支 ¥{Number(h.totalCost).toLocaleString()}</div>
                {h.note && <div className="muted">{h.note}</div>}
              </div>
              <div style={{ textAlign: 'right' }}>
                <strong className="num" style={{ display: 'block', color: h.netProfit >= 0 ? 'var(--success)' : 'var(--danger)' }}>
                  {h.netProfit >= 0 ? `+¥${Number(h.netProfit).toLocaleString()}` : `-¥${Math.abs(Number(h.netProfit)).toLocaleString()}`}
                </strong>
                <button type="button" className="btn btn-sm btn-danger" style={{ marginTop: 4 }} onClick={() => onMutate([{ op: 'delete', entity: 'historical', data: { id: h.id } }])}>
                  <Trash2 size={12} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {previewImg && (
        <div className="sheet-mask" style={{ alignItems: 'center', padding: 16 }} onClick={() => setPreviewImg('')}>
          <img src={previewImg} alt="单据" style={{ maxWidth: '100%', maxHeight: '85dvh', borderRadius: 12 }} />
        </div>
      )}
    </div>
  );
}
