import React, { useMemo, useState } from 'react';
import { Archive, ArrowLeft, Edit2, Plus, Scale, Trash2 } from 'lucide-react';
import { resolveMediaUrl } from '../core/apiClient';
import { calculatePondStats, formatCnDate, getActiveWithdrawals, parseNoteMeta, todayStr } from '../utils/aquaculture';

export default function PondsPage({
  scopeKey,
  dataset,
  selectedPondId,
  onSelectPond,
  onQuickEntry,
  onMutate,
  onOpenReceipt,
  notify
}) {
  const [filterType, setFilterType] = useState('all'); // 'all' | 'feed' | 'cost' | 'medication' | 'revenue' | 'sampling'
  const [previewUrl, setPreviewUrl] = useState('');

  const ponds = dataset.ponds || [];
  const selectedPond = ponds.find((p) => p.id === selectedPondId) || null;
  const withdrawalMap = new Map(getActiveWithdrawals(ponds, dataset.medicationLogs).map((w) => [w.pondId, w]));

  const timeline = useMemo(() => {
    if (!selectedPond) return [];
    const pid = selectedPond.id;
    const rows = [
      ...(dataset.feedLogs || []).filter((f) => f.pondId === pid).map((f) => ({
        kind: 'feed', entity: 'feed', id: f.id, date: f.date, tag: '投料',
        title: `${f.amount} kg · ${f.feedBrand || f.feedType || '饲料'}`,
        sub: `${f.meals || 3}餐 · ${f.residueLevel || f.trayCheck || '正常'}`,
        badgeClass: 'badge-brand'
      })),
      ...(dataset.costs || []).filter((c) => c.pondId === pid).map((c) => ({
        kind: 'cost', entity: 'cost', id: c.id, date: c.date, tag: '支出',
        title: `${c.type} · -¥${Number(c.amount).toFixed(0)}`,
        sub: c.note || '',
        photoUrl: c.photoUrl,
        badgeClass: 'badge-warn'
      })),
      ...(dataset.medicationLogs || []).filter((m) => m.pondId === pid).map((m) => ({
        kind: 'medication', entity: 'medication', id: m.id, date: m.date, tag: '用药',
        title: `${m.category} · ${m.productName || '动保'}`,
        sub: `用量 ${m.dosage || '常规'} · 休药 ${m.withdrawalDays || 0}天`,
        photoUrl: m.photoUrl,
        badgeClass: 'badge-danger'
      })),
      ...(dataset.revenues || []).filter((r) => r.pondId === pid).map((r) => ({
        kind: 'revenue', entity: 'revenue', id: r.id, date: r.date, tag: '卖虾',
        title: `+¥${Number(r.amount).toFixed(0)} · ${r.weight || '--'}斤 (${r.spec || '--'}头/斤)`,
        sub: parseNoteMeta(r.note).cleanNote || (r.buyer ? `买家：${r.buyer}` : ''),
        photoUrl: r.photoUrl,
        raw: r,
        badgeClass: 'badge-ok'
      })),
      ...(dataset.samplings || []).filter((s) => s.pondId === pid).map((s) => ({
        kind: 'sampling', entity: 'sampling', id: s.id, date: s.date, tag: '抽样',
        title: `均重 ${s.avgWeight || '--'}g · 损耗 ${s.mortality || 0} 尾`,
        sub: s.note || '',
        badgeClass: 'badge-brand'
      }))
    ];
    return rows
      .filter((r) => filterType === 'all' || r.kind === filterType)
      .sort((a, b) => new Date(b.date) - new Date(a.date));
  }, [selectedPond, dataset, filterType]);

  const openPhoto = async (raw) => {
    const u = await resolveMediaUrl(scopeKey, raw);
    if (u) setPreviewUrl(u);
  };

  const handleArchive = async (pond) => {
    const activeCycle = (dataset.cropCycles || []).find((c) => c.pondId === pond.id && c.status === 'active');
    const st = calculatePondStats(pond, dataset);
    if (!window.confirm(`确认对「${pond.name}」执行清塘归档？\n投料 ${st.totalFeedKg.toFixed(1)}kg · 支出 ¥${st.totalCost.toFixed(0)} · 营收 ¥${st.totalRevenue.toFixed(0)}`)) return;
    await onMutate([{
      op: 'archive_cycle',
      entity: 'cropCycle',
      data: { pondId: pond.id, cycleId: activeCycle?.id || null, closedDate: todayStr() }
    }]);
    notify('已完成清塘归档！', 'success');
  };

  const handleDeletePond = async (pond) => {
    if (!window.confirm(`确定删除「${pond.name}」及其所有台账记录吗？`)) return;
    await onMutate([{ op: 'delete', entity: 'pond', data: { id: pond.id } }]);
    onSelectPond(null);
    notify('池塘已删除', 'info');
  };

  if (selectedPond) {
    const st = calculatePondStats(selectedPond, dataset);
    const wd = withdrawalMap.get(selectedPond.id);
    return (
      <div className="page">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button type="button" className="btn btn-sm" onClick={() => onSelectPond(null)}>
            <ArrowLeft size={15} /> 返回池塘
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="btn btn-sm" onClick={() => onQuickEntry('pond', selectedPond.id, selectedPond)}>
              <Edit2 size={13} /> 编辑
            </button>
            {selectedPond.status === 'active' && (
              <button type="button" className="btn btn-sm btn-brand" onClick={() => handleArchive(selectedPond)}>
                <Archive size={13} /> 清塘归档
              </button>
            )}
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ fontSize: 18 }}>{selectedPond.name}</strong>
              <div className="muted">
                {selectedPond.area}亩 · {selectedPond.type} · {st.daysInPond !== null ? `已养 ${st.daysInPond}天` : '未设放苗日'}
              </div>
            </div>
            <span className={`badge ${selectedPond.status === 'active' ? 'badge-ok' : 'badge-brand'}`}>
              {selectedPond.status === 'active' ? '在养中' : '已清塘'}
            </span>
          </div>

          {wd && (
            <div className="badge badge-danger" style={{ borderRadius: 10, padding: '8px 10px' }}>
              ⚠ 休药期未满：{wd.productName || wd.category}，剩 {wd.daysLeft} 天（{wd.endDate} 解禁）
            </div>
          )}

          <div className="grid-2 num">
            <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
              <div className="muted">营收 / 支出</div>
              <strong>¥{st.totalRevenue.toFixed(0)} / ¥{st.totalCost.toFixed(0)}</strong>
            </div>
            <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
              <div className="muted">净盈余 / 保本出虾价</div>
              <strong style={{ color: st.netProfit >= 0 ? 'var(--success)' : 'var(--expense)' }}>
                {st.netProfit >= 0 ? `+¥${st.netProfit.toFixed(0)}` : `-¥${Math.abs(st.netProfit).toFixed(0)}`}
                {st.breakEvenPrice ? ` · 保本 ¥${st.breakEvenPrice}/斤` : ''}
              </strong>
            </div>
            <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
              <div className="muted">累计投料 / FCR</div>
              <strong>{st.totalFeedKg.toFixed(1)}kg · {st.fcr || '--'}</strong>
            </div>
            <div style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 10 }}>
              <div className="muted">估算存塘 / 均重</div>
              <strong>{st.estStock.toLocaleString()}尾 · {st.avgWeightG ? `${st.avgWeightG}g` : '待抽样'}</strong>
            </div>
          </div>

          <div className="grid-3">
            <button type="button" className="btn btn-sm btn-brand" onClick={() => onQuickEntry('feed', selectedPond.id)}>+ 投料</button>
            <button type="button" className="btn btn-sm" onClick={() => onQuickEntry('cost', selectedPond.id)}>+ 支出</button>
            <button type="button" className="btn btn-sm" onClick={() => onQuickEntry('sampling', selectedPond.id)}><Scale size={13} /> 估重</button>
          </div>
        </div>

        <div className="chip-row">
          {[
            ['all', '全部时间轴'],
            ['feed', '投料'],
            ['cost', '支出'],
            ['medication', '用药'],
            ['revenue', '卖虾'],
            ['sampling', '抽样']
          ].map(([k, label]) => (
            <button key={k} type="button" className={`chip ${filterType === k ? 'selected' : ''}`} onClick={() => setFilterType(k)}>
              {label}
            </button>
          ))}
        </div>

        {timeline.length === 0 ? (
          <div className="card muted" style={{ textAlign: 'center', padding: 20 }}>暂无相关日记记录</div>
        ) : (
          timeline.map((item) => (
            <div key={`${item.kind}-${item.id}`} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  <span className={`badge ${item.badgeClass}`}>{item.tag}</span>
                  <strong className="num" style={{ fontSize: 14 }}>{item.title}</strong>
                </div>
                <div className="muted" style={{ marginTop: 3 }}>
                  {formatCnDate(item.date)}{item.sub ? ` · ${item.sub}` : ''}
                </div>
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  {item.photoUrl && <button type="button" className="btn btn-sm" onClick={() => openPhoto(item.photoUrl)}>查看照片</button>}
                  {item.raw && <button type="button" className="btn btn-sm" onClick={() => onOpenReceipt(item.raw)}>生成对账单</button>}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                onClick={() => window.confirm('确定删除这条记录？') && onMutate([{ op: 'delete', entity: item.entity, data: { id: item.id } }])}
              >
                <Trash2 size={12} />
              </button>
            </div>
          ))
        )}

        <button type="button" className="btn btn-danger" onClick={() => handleDeletePond(selectedPond)}>
          <Trash2 size={15} /> 删除池塘档案
        </button>

        {previewUrl && (
          <div className="sheet-mask" style={{ alignItems: 'center', padding: 16 }} onClick={() => setPreviewUrl('')}>
            <img src={previewUrl} alt="照片" style={{ maxWidth: '100%', maxHeight: '85dvh', borderRadius: 12 }} />
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="page">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <strong style={{ fontSize: 16 }}>全部塘口 ({ponds.length})</strong>
        <button type="button" className="btn btn-sm btn-brand" onClick={() => onQuickEntry('pond')}>
          <Plus size={14} /> 新建池塘
        </button>
      </div>

      {ponds.map((pond) => {
        const st = calculatePondStats(pond, dataset);
        const wd = withdrawalMap.get(pond.id);
        return (
          <div key={pond.id} className="card" onClick={() => onSelectPond(pond.id)} style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <strong style={{ fontSize: 15.5 }}>{pond.name}</strong>
                <div className="muted">{pond.area}亩 · {pond.type} · {st.daysInPond !== null ? `已养 ${st.daysInPond}天` : '未放苗'}</div>
              </div>
              <span className={`badge ${pond.status === 'active' ? 'badge-ok' : 'badge-brand'}`}>
                {pond.status === 'active' ? '在养' : '已清塘'}
              </span>
            </div>
            {wd && <div className="badge badge-danger">⚠ 休药期剩 {wd.daysLeft} 天</div>}
            <div className="grid-3 num" style={{ background: 'var(--bg-muted)', padding: '8px 10px', borderRadius: 10, fontSize: 12.5 }}>
              <div><div className="muted">支出</div><strong>¥{st.totalCost.toFixed(0)}</strong></div>
              <div><div className="muted">营收</div><strong style={{ color: 'var(--success)' }}>¥{st.totalRevenue.toFixed(0)}</strong></div>
              <div>
                <div className="muted">{st.breakEvenPrice ? '保本出虾价' : '净盈余'}</div>
                <strong style={{ color: st.breakEvenPrice ? 'var(--brand)' : (st.netProfit >= 0 ? 'var(--success)' : 'var(--expense)') }}>
                  {st.breakEvenPrice ? `¥${st.breakEvenPrice}/斤` : `${st.netProfit >= 0 ? '+' : ''}¥${st.netProfit.toFixed(0)}`}
                </strong>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
