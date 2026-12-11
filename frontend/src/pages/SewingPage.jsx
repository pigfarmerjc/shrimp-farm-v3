import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BarChart3, Camera, Check, CheckCircle2, ClipboardList, Copy, Edit2, FileText, Plus, Scissors, Settings, Trash2, Users
} from 'lucide-react';
import WageSlipModal from '../components/WageSlipModal';
import { resolveMediaUrl, sewingApi, uploadPhotoBinary } from '../core/apiClient';
import { capturePhotoDataUrl, compressImageToWebpBlob, isNativeApp, triggerHaptic } from '../core/nativeBridge';
import { todayStr } from '../utils/aquaculture';

const fmt = (n) => Number(n || 0).toFixed(2);
const uid = () => `sw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

function safeParseArray(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const p = JSON.parse(raw || '[]');
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

function PhotoThumb({ scopeKey, rawUrl, index, onOpen, onRemove }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    resolveMediaUrl(scopeKey, rawUrl).then((u) => { if (alive) setSrc(u); });
    return () => { alive = false; };
  }, [scopeKey, rawUrl]);

  return (
    <div style={{ position: 'relative', width: 58, height: 58, borderRadius: 8, overflow: 'hidden', border: '1px solid var(--border-subtle)', background: 'var(--bg-muted)' }}>
      <button type="button" onClick={() => onOpen(rawUrl)} style={{ width: '100%', height: '100%', padding: 0, border: 'none', background: 'none', cursor: 'pointer' }}>
        {src ? <img src={src} alt={`照片${index + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : <span className="muted">照片{index + 1}</span>}
      </button>
      {onRemove && (
        <button type="button" onClick={onRemove} style={{ position: 'absolute', top: 1, right: 1, width: 17, height: 17, borderRadius: '50%', border: 'none', background: '#E11D48', color: '#fff', fontSize: 10, lineHeight: 1, cursor: 'pointer' }}>×</button>
      )}
    </div>
  );
}

export default function SewingPage({ scopeKey, notify, onBackToShrimp }) {
  const [subTab, setSubTab] = useState('record'); // 'record' | 'history' | 'workers' | 'stats' | 'config'
  const [loading, setLoading] = useState(true);

  const [workers, setWorkers] = useState([]);
  const [parts, setParts] = useState([]);
  const [addons, setAddons] = useState([]);
  const [batches, setBatches] = useState([]);
  const [records, setRecords] = useState([]);

  // Record tab state (supports both create & edit)
  const [editingId, setEditingId] = useState('');
  const [workerId, setWorkerId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [date, setDate] = useState(() => todayStr());
  const [lines, setLines] = useState([{ id: uid(), partId: '', quantity: '', addonIds: [] }]);
  const [photos, setPhotos] = useState([]);
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);

  // History & Stats filters
  const [filterWorker, setFilterWorker] = useState('all');
  const [filterBatch, setFilterBatch] = useState('all');
  const [filterSettle, setFilterSettle] = useState('all');
  const [statsDim, setStatsDim] = useState('worker'); // 'worker' | 'day' | 'month' | 'year'
  const [previewImg, setPreviewImg] = useState('');
  const [slipModal, setSlipModal] = useState(null);

  // Worker modal
  const [workerModal, setWorkerModal] = useState(null);
  // Config form
  const [cfgSection, setCfgSection] = useState('parts');
  const [cfgForm, setCfgForm] = useState({ id: '', name: '', unitPrice: '', status: 'active' });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [w, p, a, b, r] = await Promise.all([
        sewingApi.getWorkers(),
        sewingApi.getParts(),
        sewingApi.getAddons(),
        sewingApi.getBatches(),
        sewingApi.getRecords()
      ]);
      setWorkers(w || []);
      setParts(p || []);
      setAddons(a || []);
      setBatches(b || []);
      setRecords(r || []);
      setWorkerId((prev) => prev || (w?.length === 1 ? w[0].id : ''));
      const activeBatches = (b || []).filter((x) => x.status !== 'completed');
      setBatchId((prev) => prev || (activeBatches.length === 1 ? activeBatches[0].id : ''));
    } catch (err) {
      notify(`加载缝纫数据失败：${err.message}`, 'danger');
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const partMap = useMemo(() => new Map(parts.map((p) => [p.id, p])), [parts]);
  const addonMap = useMemo(() => new Map(addons.map((a) => [a.id, a])), [addons]);
  const workerMap = useMemo(() => new Map(workers.map((w) => [w.id, w])), [workers]);
  const batchMap = useMemo(() => new Map(batches.map((b) => [b.id, b])), [batches]);

  const calcLineTotal = (line) => {
    const part = partMap.get(line.partId);
    if (!part) return 0;
    const addonSum = (line.addonIds || []).reduce((s, aid) => s + Number(addonMap.get(aid)?.unitPrice || 0), 0);
    return (Number(part.unitPrice || 0) + addonSum) * (Number(line.quantity) || 0);
  };

  const recordTotal = lines.reduce((s, l) => s + calcLineTotal(l), 0);

  const handleReuseLast = () => {
    const last = records.find((r) => !workerId || r.workerId === workerId) || records[0];
    if (!last || !last.lines?.length) return notify('暂无可复用的历史计件记录', 'warn');
    if (last.workerId && !workerId) setWorkerId(last.workerId);
    if (last.batchId) setBatchId(last.batchId);
    setLines(last.lines.map((l) => ({
      id: uid(),
      partId: l.partId,
      quantity: String(l.quantity || ''),
      addonIds: safeParseArray(l.addonIds)
    })));
    notify('已载入最近一次的工序与附加项模板', 'success');
  };

  const handleAddPhoto = async (src) => {
    try {
      const blob = await compressImageToWebpBlob(src);
      const url = await uploadPhotoBinary(blob, 'sewing');
      setPhotos((p) => [...p, url]);
    } catch (err) {
      notify(`照片上传失败：${err.message}`, 'danger');
    }
  };

  const resetRecordForm = (keepTemplate = false, nextWorkerId = '') => {
    setEditingId('');
    setPhotos([]);
    setNote('');
    if (keepTemplate) {
      setWorkerId(nextWorkerId);
      setLines((prev) => prev.map((l) => ({ ...l, id: uid(), quantity: '' })));
    } else {
      setLines([{ id: uid(), partId: '', quantity: '', addonIds: [] }]);
    }
  };

  const saveRecord = async (nextWorkerAfter = false) => {
    if (!workerId) return notify('请先选择工人', 'warn');
    if (lines.length === 0 || lines.some((l) => !l.partId || Number(l.quantity) <= 0)) {
      return notify('请为每条明细选择工序部位并输入有效件数', 'warn');
    }
    setSaving(true);
    try {
      await sewingApi.saveRecord({
        id: editingId || undefined,
        workerId,
        batchId: batchId || null,
        date,
        photos: JSON.stringify(photos),
        totalAmount: Number(recordTotal.toFixed(2)),
        note,
        lines: lines.map((l) => {
          const part = partMap.get(l.partId);
          const addonTotal = (l.addonIds || []).reduce((s, aid) => s + Number(addonMap.get(aid)?.unitPrice || 0), 0);
          return {
            partId: l.partId,
            quantity: Number(l.quantity),
            partUnitPrice: Number(part?.unitPrice || 0),
            addonIds: l.addonIds || [],
            addonTotalPrice: addonTotal,
            lineTotal: Number(calcLineTotal(l).toFixed(2))
          };
        })
      });
      triggerHaptic('LIGHT');
      notify(editingId ? `修改已保存！¥${fmt(recordTotal)}` : `计件已保存！¥${fmt(recordTotal)}`, 'success');
      await loadAll();

      if (nextWorkerAfter && workers.length > 1 && !editingId) {
        const idx = workers.findIndex((w) => w.id === workerId);
        const nextW = workers[(idx + 1) % workers.length];
        resetRecordForm(true, nextW.id);
      } else {
        resetRecordForm(false, workerId);
        if (editingId) setSubTab('history');
      }
    } catch (err) {
      notify(err.message, 'danger');
    } finally {
      setSaving(false);
    }
  };

  const startEditRecord = (r) => {
    setEditingId(r.id);
    setWorkerId(r.workerId);
    setBatchId(r.batchId || '');
    setDate(r.date);
    setPhotos(safeParseArray(r.photos));
    setNote(r.note || '');
    setLines((r.lines || []).map((l) => ({
      id: uid(),
      partId: l.partId,
      quantity: String(l.quantity || ''),
      addonIds: safeParseArray(l.addonIds)
    })));
    setSubTab('record');
  };

  const handleSettleIds = async (ids) => {
    if (!ids.length) return;
    try {
      await sewingApi.settleRecords(ids);
      triggerHaptic('MEDIUM');
      notify(`已结清 ${ids.length} 笔工钱！`, 'success');
      await loadAll();
    } catch (err) {
      notify(err.message, 'danger');
    }
  };

  const openWageSlip = (targetWorkerId) => {
    const w = workerMap.get(targetWorkerId);
    const list = records.filter((r) => r.workerId === targetWorkerId);
    const totalAmount = list.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
    const pendingAmount = list.filter((r) => r.settleStatus !== 'settled').reduce((s, r) => s + Number(r.totalAmount || 0), 0);
    const settledAmount = totalAmount - pendingAmount;
    const totalPieces = list.reduce((s, r) => s + (r.lines || []).reduce((ls, l) => ls + Number(l.quantity || 0), 0), 0);
    setSlipModal({
      workerName: w?.name || '工人',
      totalAmount,
      pendingAmount,
      settledAmount,
      totalPieces,
      items: list.map((r) => ({
        date: r.date,
        settled: r.settleStatus === 'settled',
        amount: r.totalAmount,
        summary: (r.lines || []).map((l) => `${partMap.get(l.partId)?.name || '工序'}×${l.quantity}`).join(' ')
      }))
    });
  };

  const filteredRecords = useMemo(() => {
    return records.filter((r) => {
      if (filterWorker !== 'all' && r.workerId !== filterWorker) return false;
      if (filterBatch !== 'all' && (r.batchId || '') !== filterBatch) return false;
      if (filterSettle === 'pending' && r.settleStatus === 'settled') return false;
      if (filterSettle === 'settled' && r.settleStatus !== 'settled') return false;
      return true;
    });
  }, [records, filterWorker, filterBatch, filterSettle]);

  const statsRows = useMemo(() => {
    const scoped = filterWorker === 'all' ? records : records.filter((r) => r.workerId === filterWorker);
    const map = new Map();
    scoped.forEach((r) => {
      const key = statsDim === 'worker'
        ? (workerMap.get(r.workerId)?.name || '未知工人')
        : statsDim === 'year'
          ? String(r.date).slice(0, 4)
          : statsDim === 'month'
            ? String(r.date).slice(0, 7)
            : String(r.date).slice(0, 10);
      if (!map.has(key)) map.set(key, { period: key, total: 0, pending: 0, count: 0, pieces: 0 });
      const row = map.get(key);
      row.total += Number(r.totalAmount || 0);
      if (r.settleStatus !== 'settled') row.pending += Number(r.totalAmount || 0);
      row.count += 1;
      row.pieces += (r.lines || []).reduce((s, l) => s + Number(l.quantity || 0), 0);
    });
    const arr = Array.from(map.values());
    return statsDim === 'worker'
      ? arr.sort((a, b) => b.total - a.total)
      : arr.sort((a, b) => b.period.localeCompare(a.period));
  }, [records, filterWorker, statsDim, workerMap]);

  const openPhoto = async (raw) => {
    const url = await resolveMediaUrl(scopeKey, raw);
    if (url) setPreviewImg(url);
  };

  const totalPendingAll = records
    .filter((r) => r.settleStatus !== 'settled')
    .reduce((s, r) => s + Number(r.totalAmount || 0), 0);

  return (
    <div className="page">
      <div className="card" style={{ borderColor: 'rgba(225, 29, 72, 0.25)', background: 'linear-gradient(135deg, rgba(225,29,72,0.08), var(--bg-card))' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <div>
            <strong style={{ fontSize: 16, color: '#E11D48', display: 'flex', alignItems: 'center', gap: 6 }}>
              <Scissors size={18} /> 缝纫计件工作台
            </strong>
            <div className="muted num" style={{ marginTop: 3 }}>
              待结工钱：<strong style={{ color: '#E11D48' }}>¥{fmt(totalPendingAll)}</strong> · 工人 {workers.length} 人
            </div>
          </div>
          <button type="button" className="btn btn-sm" onClick={onBackToShrimp}>
            返回 🦐 虾塘
          </button>
        </div>

        <div className="chip-row" style={{ marginTop: 10 }}>
          {[
            ['record', editingId ? '编辑计件' : '记件', <Plus size={13} />],
            ['history', '流水结算', <ClipboardList size={13} />],
            ['workers', '工人', <Users size={13} />],
            ['stats', '统计', <BarChart3 size={13} />],
            ['config', '工价配置', <Settings size={13} />]
          ].map(([id, label, icon]) => (
            <button
              key={id}
              type="button"
              className={`chip ${subTab === id ? 'selected' : ''}`}
              style={subTab === id ? { borderColor: '#E11D48', color: '#E11D48', background: 'rgba(225,29,72,0.1)' } : {}}
              onClick={() => setSubTab(id)}
            >
              {icon} {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="card muted" style={{ textAlign: 'center', padding: 24 }}>正在加载云端缝纫账本...</div>
      ) : (
        <>
          {/* 1. 极速记件 */}
          {subTab === 'record' && (
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong style={{ fontSize: 14 }}>{editingId ? '正在修改历史计件单' : '快速记一笔'}</strong>
                <div style={{ display: 'flex', gap: 6 }}>
                  {editingId && (
                    <button type="button" className="btn btn-sm" onClick={() => resetRecordForm(false, workerId)}>取消编辑</button>
                  )}
                  <button type="button" className="btn btn-sm" onClick={handleReuseLast}>
                    <Copy size={12} /> 复用上次
                  </button>
                </div>
              </div>

              <div className="field">
                <div className="field-label">
                  <span>选择工人 *</span>
                  {workers.length === 0 && (
                    <button type="button" className="btn btn-sm" onClick={() => setSubTab('workers')}>+ 去添加工人</button>
                  )}
                </div>
                <div className="chip-row">
                  {workers.map((w) => (
                    <button key={w.id} type="button" className={`chip ${workerId === w.id ? 'selected' : ''}`} onClick={() => setWorkerId(w.id)}>
                      {workerId === w.id && <Check size={12} />} {w.name}
                    </button>
                  ))}
                </div>
              </div>

              {batches.filter((b) => b.status !== 'completed').length > 0 && (
                <div className="field">
                  <div className="field-label">款式批次（可选）</div>
                  <div className="chip-row">
                    {batches.filter((b) => b.status !== 'completed').map((b) => (
                      <button key={b.id} type="button" className={`chip ${batchId === b.id ? 'selected' : ''}`} onClick={() => setBatchId(batchId === b.id ? '' : b.id)}>
                        {b.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="field">
                <label className="field-label">日期</label>
                <input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
              </div>

              <div className="field-label">
                <span>做工明细</span>
                <button type="button" className="btn btn-sm" onClick={() => setLines((l) => [...l, { id: uid(), partId: '', quantity: '', addonIds: [] }])}>
                  <Plus size={13} /> 加一条工序
                </button>
              </div>

              {lines.map((line, idx) => (
                <div key={line.id} style={{ background: 'var(--bg-muted)', padding: 10, borderRadius: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>明细 #{idx + 1}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong className="num" style={{ color: '#E11D48' }}>¥{fmt(calcLineTotal(line))}</strong>
                      {lines.length > 1 && (
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => setLines((p) => p.filter((x) => x.id !== line.id))}>
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>

                  {parts.length <= 12 && parts.length > 0 ? (
                    <div className="chip-row">
                      {parts.map((pt) => (
                        <button
                          key={pt.id}
                          type="button"
                          className={`chip ${line.partId === pt.id ? 'selected' : ''}`}
                          style={{ minHeight: 30, fontSize: 12.5 }}
                          onClick={() => setLines((p) => p.map((x) => x.id === line.id ? { ...x, partId: pt.id } : x))}
                        >
                          {pt.name} ¥{fmt(pt.unitPrice)}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <select className="select" value={line.partId} onChange={(e) => setLines((p) => p.map((x) => x.id === line.id ? { ...x, partId: e.target.value } : x))}>
                      <option value="">选择部位/工序 *</option>
                      {parts.map((pt) => <option key={pt.id} value={pt.id}>{pt.name} (¥{fmt(pt.unitPrice)})</option>)}
                    </select>
                  )}

                  <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                    <input
                      className="input num"
                      style={{ flex: 1, minWidth: 110 }}
                      type="number"
                      min="1"
                      placeholder="件数 *"
                      value={line.quantity}
                      onChange={(e) => setLines((p) => p.map((x) => x.id === line.id ? { ...x, quantity: e.target.value } : x))}
                    />
                    {[10, 20, 50].map((step) => (
                      <button
                        key={step}
                        type="button"
                        className="chip"
                        onClick={() => setLines((p) => p.map((x) => x.id === line.id ? { ...x, quantity: String((Number(x.quantity) || 0) + step) } : x))}
                      >
                        +{step}
                      </button>
                    ))}
                  </div>

                  {addons.length > 0 && (
                    <div className="chip-row">
                      {addons.map((ad) => {
                        const checked = (line.addonIds || []).includes(ad.id);
                        return (
                          <button
                            key={ad.id}
                            type="button"
                            className={`chip ${checked ? 'selected' : ''}`}
                            style={{ minHeight: 28, fontSize: 12 }}
                            onClick={() => setLines((p) => p.map((x) => {
                              if (x.id !== line.id) return x;
                              const nextIds = checked ? x.addonIds.filter((id) => id !== ad.id) : [...x.addonIds, ad.id];
                              return { ...x, addonIds: nextIds };
                            }))}
                          >
                            {ad.name} +¥{fmt(ad.unitPrice)}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))}

              <div className="field">
                <label className="field-label">现场照片凭证（{photos.length}张）</label>
                <div className="chip-row">
                  {photos.map((u, i) => (
                    <PhotoThumb
                      key={`${u}-${i}`}
                      scopeKey={scopeKey}
                      rawUrl={u}
                      index={i}
                      onOpen={openPhoto}
                      onRemove={() => setPhotos((p) => p.filter((_, idx) => idx !== i))}
                    />
                  ))}
                  {isNativeApp() ? (
                    <button type="button" className="btn btn-sm" onClick={() => capturePhotoDataUrl('CAMERA').then((d) => d && handleAddPhoto(d))}>
                      <Camera size={14} /> 拍照
                    </button>
                  ) : (
                    <label className="btn btn-sm" style={{ margin: 0 }}>
                      <Camera size={14} /> 上传照片
                      <input type="file" accept="image/*" capture="environment" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleAddPhoto(f); }} />
                    </label>
                  )}
                </div>
              </div>

              <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="备注（选填）" />

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong className="num" style={{ fontSize: 18, color: '#E11D48' }}>合计：¥{fmt(recordTotal)}</strong>
              </div>

              <div className={editingId ? '' : 'grid-2'}>
                <button type="button" className="btn" style={editingId ? { width: '100%', background: '#E11D48', color: '#fff', border: 'none' } : {}} disabled={saving} onClick={() => saveRecord(false)}>
                  {editingId ? '保存修改' : '保存当前'}
                </button>
                {!editingId && (
                  <button type="button" className="btn" style={{ background: '#E11D48', color: '#fff', border: 'none' }} disabled={saving} onClick={() => saveRecord(true)}>
                    保存并记下一位 →
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 2. 流水与结算 */}
          {subTab === 'history' && (
            <>
              <div className="grid-3">
                <select className="select" value={filterWorker} onChange={(e) => setFilterWorker(e.target.value)}>
                  <option value="all">全部工人</option>
                  {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
                <select className="select" value={filterBatch} onChange={(e) => setFilterBatch(e.target.value)}>
                  <option value="all">全部批次</option>
                  {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
                </select>
                <select className="select" value={filterSettle} onChange={(e) => setFilterSettle(e.target.value)}>
                  <option value="all">全部状态</option>
                  <option value="pending">待结算</option>
                  <option value="settled">已结算</option>
                </select>
              </div>

              {filteredRecords.some((r) => r.settleStatus !== 'settled') && (
                <button
                  type="button"
                  className="btn btn-sm btn-success"
                  onClick={() => {
                    const ids = filteredRecords.filter((r) => r.settleStatus !== 'settled').map((r) => r.id);
                    if (window.confirm(`确认一键结算当前筛选出的 ${ids.length} 条未结算记录吗？`)) handleSettleIds(ids);
                  }}
                >
                  <CheckCircle2 size={14} /> 一键结清当前筛选未付工钱
                </button>
              )}

              {filteredRecords.length === 0 ? (
                <div className="card muted" style={{ textAlign: 'center', padding: 20 }}>暂无计件流水</div>
              ) : (
                filteredRecords.map((r) => {
                  const wName = workerMap.get(r.workerId)?.name || '未知工人';
                  const bName = batchMap.get(r.batchId)?.name;
                  const rPhotos = safeParseArray(r.photos);
                  return (
                    <div key={r.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <strong>{wName}</strong> {bName && <span className="badge badge-brand">{bName}</span>}
                          <div className="muted">{r.date} · {r.settleStatus === 'settled' ? `✅ 已结算 (${r.settleDate || ''})` : '⏳ 待结算'}</div>
                        </div>
                        <strong className="num" style={{ fontSize: 16, color: '#E11D48' }}>¥{fmt(r.totalAmount)}</strong>
                      </div>
                      <div className="muted">
                        {(r.lines || []).map((l) => {
                          const adNames = safeParseArray(l.addonIds).map((aid) => addonMap.get(aid)?.name).filter(Boolean);
                          return `${partMap.get(l.partId)?.name || '工序'}×${l.quantity}${adNames.length ? `(+${adNames.join('/')})` : ''}`;
                        }).join('，')}
                      </div>
                      {r.note && <div className="muted">备注：{r.note}</div>}
                      {rPhotos.length > 0 && (
                        <div className="chip-row" style={{ marginTop: 4 }}>
                          {rPhotos.map((p, idx) => <PhotoThumb key={`${p}-${idx}`} scopeKey={scopeKey} rawUrl={p} index={idx} onOpen={openPhoto} />)}
                        </div>
                      )}
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                        <button type="button" className="btn btn-sm" onClick={() => startEditRecord(r)}><Edit2 size={12} /> 编辑</button>
                        {r.settleStatus !== 'settled' && (
                          <button type="button" className="btn btn-sm btn-success" onClick={() => handleSettleIds([r.id])}>结清</button>
                        )}
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => window.confirm('删除这条计件记录？') && sewingApi.deleteRecord(r.id).then(loadAll)}>
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </>
          )}

          {/* 3. 工人管理与工资单 */}
          {subTab === 'workers' && (
            <>
              <button type="button" className="btn btn-sm" style={{ background: '#E11D48', color: '#fff', border: 'none' }} onClick={() => setWorkerModal({ id: '', name: '', phone: '', note: '' })}>
                <Plus size={14} /> 添加工人
              </button>

              {workerModal && (
                <form className="card" onSubmit={async (e) => {
                  e.preventDefault();
                  await sewingApi.saveWorker(workerModal);
                  setWorkerModal(null);
                  await loadAll();
                  notify('工人信息已保存', 'success');
                }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <input className="input" required placeholder="工人姓名 *" value={workerModal.name} onChange={(e) => setWorkerModal((p) => ({ ...p, name: e.target.value }))} />
                  <input className="input" placeholder="手机号（选填）" value={workerModal.phone} onChange={(e) => setWorkerModal((p) => ({ ...p, phone: e.target.value }))} />
                  <input className="input" placeholder="备注" value={workerModal.note} onChange={(e) => setWorkerModal((p) => ({ ...p, note: e.target.value }))} />
                  <div className="grid-2">
                    <button type="button" className="btn btn-sm" onClick={() => setWorkerModal(null)}>取消</button>
                    <button type="submit" className="btn btn-sm btn-brand">保存</button>
                  </div>
                </form>
              )}

              {workers.map((w) => {
                const wRecs = records.filter((r) => r.workerId === w.id);
                const pendingIds = wRecs.filter((r) => r.settleStatus !== 'settled').map((r) => r.id);
                const pendingAmt = wRecs.filter((r) => r.settleStatus !== 'settled').reduce((s, r) => s + Number(r.totalAmount || 0), 0);
                const totalAmt = wRecs.reduce((s, r) => s + Number(r.totalAmount || 0), 0);
                return (
                  <div key={w.id} className="card" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <strong style={{ fontSize: 15.5 }}>{w.name}</strong>
                        <div className="muted">{w.phone || '未留电话'} · 累计 {wRecs.length} 笔</div>
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button type="button" className="btn btn-sm" onClick={() => setWorkerModal({ id: w.id, name: w.name, phone: w.phone || '', note: w.note || '' })}><Edit2 size={12} /></button>
                        <button type="button" className="btn btn-sm btn-danger" onClick={() => window.confirm(`删除工人「${w.name}」？`) && sewingApi.deleteWorker(w.id).then(loadAll)}><Trash2 size={12} /></button>
                      </div>
                    </div>
                    <div className="grid-2 num" style={{ background: 'var(--bg-muted)', padding: 8, borderRadius: 10 }}>
                      <div><div className="muted">待结工钱</div><strong style={{ color: '#E11D48' }}>¥{fmt(pendingAmt)}</strong></div>
                      <div><div className="muted">历史累计</div><strong>¥{fmt(totalAmt)}</strong></div>
                    </div>
                    <div className="grid-2">
                      <button type="button" className="btn btn-sm" onClick={() => openWageSlip(w.id)}>
                        <FileText size={13} /> 生成工资对账单
                      </button>
                      {pendingIds.length > 0 && (
                        <button type="button" className="btn btn-sm btn-success" onClick={() => window.confirm(`确认结清 ${w.name} 全部待付工钱 ¥${fmt(pendingAmt)}？`) && handleSettleIds(pendingIds)}>
                          结清 ¥{fmt(pendingAmt)}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          )}

          {/* 4. 统计汇总 */}
          {subTab === 'stats' && (
            <>
              <div className="chip-row">
                {[['worker', '按工人'], ['day', '按日'], ['month', '按月'], ['year', '按年']].map(([d, l]) => (
                  <button key={d} type="button" className={`chip ${statsDim === d ? 'selected' : ''}`} onClick={() => setStatsDim(d)}>{l}</button>
                ))}
              </div>
              {statsDim !== 'worker' && (
                <select className="select" value={filterWorker} onChange={(e) => setFilterWorker(e.target.value)}>
                  <option value="all">全部工人</option>
                  {workers.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </select>
              )}
              {statsRows.map((s) => (
                <div key={s.period} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{s.period}</strong>
                    <div className="muted num">{s.count} 笔 · {s.pieces} 件</div>
                  </div>
                  <div className="num" style={{ textAlign: 'right' }}>
                    <strong style={{ color: '#E11D48', display: 'block' }}>¥{fmt(s.total)}</strong>
                    {s.pending > 0 && <span className="muted">待结 ¥{fmt(s.pending)}</span>}
                  </div>
                </div>
              ))}
            </>
          )}

          {/* 5. 工价与批次配置 */}
          {subTab === 'config' && (
            <>
              <div className="chip-row">
                {[['parts', '做工部位'], ['addons', '附加工艺'], ['batches', '款式批次']].map(([k, l]) => (
                  <button key={k} type="button" className={`chip ${cfgSection === k ? 'selected' : ''}`} onClick={() => { setCfgSection(k); setCfgForm({ id: '', name: '', unitPrice: '', status: 'active' }); }}>{l}</button>
                ))}
              </div>

              <form className="card" onSubmit={async (e) => {
                e.preventDefault();
                if (!cfgForm.name.trim()) return;
                if (cfgSection === 'parts') await sewingApi.savePart({ id: cfgForm.id || undefined, name: cfgForm.name, unitPrice: Number(cfgForm.unitPrice) || 0 });
                else if (cfgSection === 'addons') await sewingApi.saveAddon({ id: cfgForm.id || undefined, name: cfgForm.name, unitPrice: Number(cfgForm.unitPrice) || 0 });
                else await sewingApi.saveBatch({ id: cfgForm.id || undefined, name: cfgForm.name, status: cfgForm.status });
                setCfgForm({ id: '', name: '', unitPrice: '', status: 'active' });
                await loadAll();
                notify('配置已保存', 'success');
              }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div className="grid-2">
                  <input className="input" required placeholder={cfgSection === 'batches' ? '款式批次名称' : '名称'} value={cfgForm.name} onChange={(e) => setCfgForm((p) => ({ ...p, name: e.target.value }))} />
                  {cfgSection !== 'batches' ? (
                    <input className="input num" type="number" step="0.01" required placeholder="单价(元/件)" value={cfgForm.unitPrice} onChange={(e) => setCfgForm((p) => ({ ...p, unitPrice: e.target.value }))} />
                  ) : (
                    <select className="select" value={cfgForm.status} onChange={(e) => setCfgForm((p) => ({ ...p, status: e.target.value }))}>
                      <option value="active">进行中</option>
                      <option value="completed">已完成</option>
                    </select>
                  )}
                </div>
                <button type="submit" className="btn btn-sm btn-brand">保存{cfgSection === 'parts' ? '部位' : cfgSection === 'addons' ? '附加项' : '批次'}</button>
              </form>

              {(cfgSection === 'parts' ? parts : cfgSection === 'addons' ? addons : batches).map((item) => (
                <div key={item.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <strong>{item.name}</strong>
                    <div className="muted num">
                      {cfgSection === 'batches' ? (item.status === 'completed' ? '已完成' : '进行中') : `¥${fmt(item.unitPrice)} / 件`}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button type="button" className="btn btn-sm" onClick={() => setCfgForm({ id: item.id, name: item.name, unitPrice: item.unitPrice ?? '', status: item.status || 'active' })}><Edit2 size={12} /></button>
                    <button type="button" className="btn btn-sm btn-danger" onClick={async () => {
                      if (cfgSection === 'parts') await sewingApi.deletePart(item.id);
                      else if (cfgSection === 'addons') await sewingApi.deleteAddon(item.id);
                      else await sewingApi.deleteBatch(item.id);
                      await loadAll();
                    }}><Trash2 size={12} /></button>
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}

      {slipModal && <WageSlipModal slip={slipModal} onClose={() => setSlipModal(null)} />}

      {previewImg && (
        <div className="sheet-mask" style={{ alignItems: 'center', padding: 16 }} onClick={() => setPreviewImg('')}>
          <img src={previewImg} alt="凭证" style={{ maxWidth: '100%', maxHeight: '85dvh', borderRadius: 12 }} />
        </div>
      )}
    </div>
  );
}
