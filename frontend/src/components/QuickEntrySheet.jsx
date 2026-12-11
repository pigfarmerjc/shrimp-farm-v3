import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, Check, Coins, Pill, Plus, Scale, Trash2, TrendingUp, Utensils, Waves, X
} from 'lucide-react';
import { triggerHaptic } from '../core/nativeBridge';
import {
  buildNoteWithMeta,
  DEFAULT_COST_TYPES,
  DEFAULT_FEED_PRODUCTS,
  DEFAULT_MED_CATEGORIES,
  MED_PRODUCT_MAP,
  todayStr
} from '../utils/aquaculture';
import PhotoPicker from './PhotoPicker';

const TRAY_OPTIONS = [
  { level: '吃光', label: '吃光 (+5%)', trayCheck: '2h内吃光(可加量)', adjust: 5 },
  { level: '基本吃完', label: '基本吃完', trayCheck: '3h基本吃完(合适)', adjust: 0 },
  { level: '少量剩余', label: '少量剩余 (-5%)', trayCheck: '有剩余(需减量)', adjust: -5 },
  { level: '明显剩余', label: '明显剩余 (-15%)', trayCheck: '大量剩余(立即减量)', adjust: -15 }
];

function PondChips({ ponds, selectedId, onSelect }) {
  const active = ponds.filter((p) => p.status === 'active');
  if (active.length === 0) {
    return <div className="card badge-warn">暂无活跃池塘，请先新建池塘。</div>;
  }
  return (
    <div className="field">
      <div className="field-label">选择虾塘 *</div>
      <div className="chip-row">
        {active.map((p) => (
          <button key={p.id} type="button" className={`chip ${selectedId === p.id ? 'selected' : ''}`} onClick={() => onSelect(p.id)}>
            {selectedId === p.id && <Check size={13} />} {p.name}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function QuickEntrySheet({
  open,
  initialMode,
  initialPondId,
  initialRecord,
  scopeKey,
  dataset,
  onClose,
  onMutate,
  onReceiptGenerated,
  notify
}) {
  const [mode, setMode] = useState('launcher');

  const ponds = dataset.ponds || [];
  const activePonds = ponds.filter((p) => p.status === 'active');
  const settings = dataset.settings || {};

  const feedProducts = Array.isArray(settings.shrimp_feed_products) && settings.shrimp_feed_products.length > 0
    ? settings.shrimp_feed_products : DEFAULT_FEED_PRODUCTS;
  const costTypes = Array.isArray(settings.shrimp_cost_types) && settings.shrimp_cost_types.length > 0
    ? settings.shrimp_cost_types : DEFAULT_COST_TYPES;
  const medCategories = Array.isArray(settings.shrimp_medication_categories) && settings.shrimp_medication_categories.length > 0
    ? settings.shrimp_medication_categories : DEFAULT_MED_CATEGORIES;

  const [feedForm, setFeedForm] = useState({
    pondId: '', date: todayStr(), feedBrand: feedProducts[0]?.name || '', amount: '', meals: 3, residueLevel: '基本吃完', trayCheck: '3h基本吃完(合适)', nextFeedAdjustPct: 0, autoCost: true, note: ''
  });
  const [costForm, setCostForm] = useState({
    pondId: '', type: costTypes[0] || '饲料', amount: '', date: todayStr(), note: '', photoUrl: ''
  });
  const [medForm, setMedForm] = useState({
    pondId: '', date: todayStr(), category: medCategories[0] || '消毒杀菌', productName: '', dosage: '', withdrawalDays: 5, costAmount: '', note: '', photoUrl: ''
  });
  const [revForm, setRevForm] = useState({
    pondId: '', date: todayStr(), buyer: '', paymentMethod: '微信/支付宝', note: '', photoUrl: ''
  });
  const [revRows, setRevRows] = useState([
    { id: 1, name: '大规格公虾', weight: '', spec: '', unitPrice: '' },
    { id: 2, name: '中规格母虾', weight: '', spec: '', unitPrice: '' }
  ]);
  const [showCatchCosts, setShowCatchCosts] = useState(false);
  const [catchCosts, setCatchCosts] = useState({ nettingLabor: '', loadingLabor: '', ice: '', dining: '' });
  const [sampleForm, setSampleForm] = useState({
    pondId: '', date: todayStr(), avgWeight: '', bodyLength: '', mortality: '', note: ''
  });
  const [pondForm, setPondForm] = useState({
    id: '', name: '', area: '', depth: '1.8', type: '露天大塘', status: 'active', stockedDate: todayStr(), species: '罗氏沼虾', density: ''
  });

  useEffect(() => {
    if (!open) return;
    setMode(initialMode || 'launcher');
    const pid = initialPondId || activePonds[0]?.id || '';
    setFeedForm({
      pondId: pid, date: todayStr(), feedBrand: feedProducts[0]?.name || '', amount: '', meals: 3, residueLevel: '基本吃完', trayCheck: '3h基本吃完(合适)', nextFeedAdjustPct: 0, autoCost: true, note: ''
    });
    setCostForm({ pondId: pid, type: costTypes[0] || '饲料', amount: '', date: todayStr(), note: '', photoUrl: '' });
    setMedForm({ pondId: pid, date: todayStr(), category: medCategories[0] || '消毒杀菌', productName: '', dosage: '', withdrawalDays: 5, costAmount: '', note: '', photoUrl: '' });
    setRevForm({ pondId: pid, date: todayStr(), buyer: '', paymentMethod: '微信/支付宝', note: '', photoUrl: '' });
    setRevRows([
      { id: 1, name: '大规格公虾', weight: '', spec: '', unitPrice: '' },
      { id: 2, name: '中规格母虾', weight: '', spec: '', unitPrice: '' }
    ]);
    setCatchCosts({ nettingLabor: '', loadingLabor: '', ice: '', dining: '' });
    setShowCatchCosts(false);
    setSampleForm({ pondId: pid, date: todayStr(), avgWeight: '', bodyLength: '', mortality: '', note: '' });
    if (initialMode === 'pond' && initialRecord) {
      setPondForm({
        id: initialRecord.id || '',
        name: initialRecord.name || '',
        area: initialRecord.area ?? '',
        depth: initialRecord.depth ?? '1.8',
        type: initialRecord.type || '露天大塘',
        status: initialRecord.status || 'active',
        stockedDate: initialRecord.stockedDate || todayStr(),
        species: initialRecord.species || '罗氏沼虾',
        density: initialRecord.density ?? ''
      });
    } else {
      setPondForm({ id: '', name: '', area: '', depth: '1.8', type: '露天大塘', status: 'active', stockedDate: todayStr(), species: '罗氏沼虾', density: '' });
    }
  }, [open, initialMode, initialPondId, initialRecord]);

  if (!open) return null;

  const activeCycleId = (pid) => (dataset.cropCycles || []).find((c) => c.pondId === pid && c.status === 'active')?.id || null;
  const selectedFeedProd = feedProducts.find((p) => p.name === feedForm.feedBrand);
  const feedBagKg = selectedFeedProd ? (Number(selectedFeedProd.bagWeightJin) || 100) * 0.5 : 50;
  const estFeedCost = selectedFeedProd && Number(feedForm.amount) > 0 && feedBagKg > 0
    ? Number(((Number(feedForm.amount) / feedBagKg) * (Number(selectedFeedProd.pricePerBag) || 0)).toFixed(2))
    : 0;

  const submitFeed = async (nextPond) => {
    if (!feedForm.pondId || Number(feedForm.amount) <= 0) return notify('请选择池塘并输入投喂公斤数。', 'warn');
    const id = `feed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cycleId = activeCycleId(feedForm.pondId);
    const mutations = [{
      entity: 'feed',
      data: {
        id,
        pondId: feedForm.pondId,
        cycleId,
        date: feedForm.date,
        feedBrand: feedForm.feedBrand,
        feedType: selectedFeedProd?.feedType || '成长料',
        amount: Number(feedForm.amount),
        meals: Number(feedForm.meals) || 3,
        residueLevel: feedForm.residueLevel,
        trayCheck: feedForm.trayCheck,
        nextFeedAdjustPct: Number(feedForm.nextFeedAdjustPct) || 0,
        note: feedForm.note
      }
    }];
    if (feedForm.autoCost && estFeedCost > 0) {
      mutations.push({
        entity: 'cost',
        data: {
          id: `feed-cost-${id}`,
          pondId: feedForm.pondId,
          cycleId,
          type: '饲料',
          amount: estFeedCost,
          date: feedForm.date,
          note: `【投料联动】${feedForm.feedBrand} ${feedForm.amount}kg`
        }
      });
    }
    await onMutate(mutations);
    triggerHaptic('LIGHT');
    notify('投料已秒记！', 'success');

    if (nextPond && activePonds.length > 1) {
      const idx = activePonds.findIndex((p) => p.id === feedForm.pondId);
      const next = activePonds[(idx + 1) % activePonds.length];
      setFeedForm((p) => ({ ...p, pondId: next.id, amount: '', note: '' }));
    } else {
      onClose();
    }
  };

  const submitCost = async (e) => {
    e.preventDefault();
    if (!costForm.pondId || Number(costForm.amount) <= 0) return notify('请选择池塘并填写有效金额。', 'warn');
    await onMutate([{
      entity: 'cost',
      photoCategory: 'costs',
      data: {
        id: `cost-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pondId: costForm.pondId,
        cycleId: activeCycleId(costForm.pondId),
        type: costForm.type,
        amount: Number(costForm.amount),
        date: costForm.date,
        note: costForm.note,
        photoUrl: costForm.photoUrl
      }
    }]);
    triggerHaptic('LIGHT');
    notify('支出已记账！', 'success');
    onClose();
  };

  const submitMed = async (e) => {
    e.preventDefault();
    if (!medForm.pondId) return notify('请选择池塘。', 'warn');
    const id = `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cycleId = activeCycleId(medForm.pondId);
    const mutations = [{
      entity: 'medication',
      photoCategory: 'medications',
      data: {
        id,
        pondId: medForm.pondId,
        cycleId,
        date: medForm.date,
        category: medForm.category,
        productName: medForm.productName,
        dosage: medForm.dosage,
        withdrawalDays: Number(medForm.withdrawalDays) || 0,
        note: medForm.note,
        photoUrl: medForm.photoUrl
      }
    }];
    if (Number(medForm.costAmount) > 0) {
      mutations.push({
        entity: 'cost',
        data: {
          id: `med-cost-${id}`,
          pondId: medForm.pondId,
          cycleId,
          type: '水处理与动保',
          amount: Number(medForm.costAmount),
          date: medForm.date,
          note: `【动保用药】${medForm.category} ${medForm.productName || ''}`.trim()
        }
      });
    }
    await onMutate(mutations);
    triggerHaptic('LIGHT');
    notify('用药台账已记录！', 'success');
    onClose();
  };

  const totalRevWt = revRows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
  const totalRevAmt = revRows.reduce((s, r) => s + (Number(r.weight) || 0) * (Number(r.unitPrice) || 0), 0);
  const avgSpec = totalRevWt > 0 ? Math.round(revRows.reduce((s, r) => s + (Number(r.weight) || 0) * (Number(r.spec) || 0), 0) / totalRevWt) : 0;
  const avgPrice = totalRevWt > 0 ? Number((totalRevAmt / totalRevWt).toFixed(2)) : 0;

  const submitRevenue = async (e) => {
    e.preventDefault();
    if (!revForm.pondId || totalRevWt <= 0 || totalRevAmt <= 0) return notify('请至少填写一档重量和单价。', 'warn');
    const revId = `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const cycleId = activeCycleId(revForm.pondId);
    const revRecord = {
      id: revId,
      pondId: revForm.pondId,
      cycleId,
      type: '成虾销售',
      amount: Number(totalRevAmt.toFixed(2)),
      date: revForm.date,
      weight: Number(totalRevWt.toFixed(1)),
      spec: avgSpec || null,
      unitPrice: avgPrice || null,
      buyer: revForm.buyer,
      note: buildNoteWithMeta(revForm.note, {
        calcRows: revRows.filter((r) => Number(r.weight) > 0),
        expenses: catchCosts,
        paymentMethod: revForm.paymentMethod
      }),
      photoUrl: revForm.photoUrl
    };
    const mutations = [{ entity: 'revenue', photoCategory: 'revenues', data: revRecord }];
    [
      ['nettingLabor', '拉网人工'],
      ['loadingLabor', '出虾装车人工'],
      ['ice', '冰块保鲜'],
      ['dining', '餐饮招待']
    ].forEach(([k, label]) => {
      const amt = Number(catchCosts[k]);
      if (amt > 0) {
        mutations.push({
          entity: 'cost',
          data: {
            id: `rev-exp-${revId}-${k}`,
            pondId: revForm.pondId,
            cycleId,
            type: label,
            amount: amt,
            date: revForm.date,
            note: `卖虾关联开销(${revForm.buyer || '成虾销售'})`
          }
        });
      }
    });

    await onMutate(mutations);
    triggerHaptic('MEDIUM');
    notify('卖虾收入已入账！', 'success');
    onClose();
    if (onReceiptGenerated) onReceiptGenerated(revRecord);
  };

  const submitSampling = async (e) => {
    e.preventDefault();
    if (!sampleForm.pondId || (!sampleForm.avgWeight && !sampleForm.mortality)) {
      return notify('请填写单尾均重或损耗尾数。', 'warn');
    }
    await onMutate([{
      entity: 'sampling',
      data: {
        id: `sample-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        pondId: sampleForm.pondId,
        cycleId: activeCycleId(sampleForm.pondId),
        date: sampleForm.date,
        avgWeight: sampleForm.avgWeight !== '' ? Number(sampleForm.avgWeight) : null,
        bodyLength: sampleForm.bodyLength !== '' ? Number(sampleForm.bodyLength) : null,
        mortality: sampleForm.mortality !== '' ? Number(sampleForm.mortality) : null,
        note: sampleForm.note
      }
    }]);
    triggerHaptic('LIGHT');
    notify('抽样估重已保存！', 'success');
    onClose();
  };

  const submitPond = async (e) => {
    e.preventDefault();
    if (!pondForm.name.trim() || Number(pondForm.area) <= 0) return notify('请填写池塘名称与亩数。', 'warn');
    const isNew = !pondForm.id;
    const id = pondForm.id || `pond-${Date.now()}`;
    const mutations = [{
      entity: 'pond',
      data: {
        id,
        name: pondForm.name.trim(),
        area: Number(pondForm.area),
        depth: pondForm.depth !== '' ? Number(pondForm.depth) : null,
        type: pondForm.type,
        status: pondForm.status,
        stockedDate: pondForm.stockedDate,
        species: pondForm.species,
        density: pondForm.density !== '' ? Number(pondForm.density) : null,
        stage: pondForm.type.includes('棚') ? '大棚养殖' : '露天大水'
      }
    }];
    if (isNew && pondForm.status === 'active') {
      const year = Number((pondForm.stockedDate || todayStr()).slice(0, 4));
      mutations.push({
        entity: 'cropCycle',
        data: {
          id: `cycle-${Date.now()}`,
          pondId: id,
          cycleName: `${year}年${pondForm.name.trim()}`,
          species: pondForm.species,
          year,
          stockedDate: pondForm.stockedDate,
          initialStockCount: pondForm.density !== '' ? Number(pondForm.density) : null,
          status: 'active'
        }
      });
    }
    await onMutate(mutations);
    notify(isNew ? '新池塘已建档！' : '池塘资料已更新！', 'success');
    onClose();
  };

  const titles = {
    launcher: '速记一笔',
    feed: '记投料',
    cost: '记支出',
    medication: '记用药调水',
    revenue: '卖虾分规格结算',
    sampling: '抽样估重',
    pond: pondForm.id ? '编辑池塘' : '新建池塘'
  };

  return (
    <div className="sheet-mask" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <div className="sheet-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {mode !== 'launcher' && (
              <button type="button" className="btn btn-sm" onClick={() => setMode('launcher')}>
                <ArrowLeft size={15} />
              </button>
            )}
            <strong style={{ fontSize: 16 }}>{titles[mode]}</strong>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}><X size={16} /></button>
        </div>

        <div className="sheet-body">
          {mode === 'launcher' && (
            <div className="grid-2" style={{ gap: 10 }}>
              {[
                { id: 'feed', label: '记投料', desc: '连记多塘 · 自动算料费', icon: <Utensils size={22} color="var(--brand)" /> },
                { id: 'cost', label: '记支出', desc: '虾苗/水电/拍照单据', icon: <Coins size={22} color="var(--warning)" /> },
                { id: 'revenue', label: '卖虾算账', desc: '分规格过磅 + 出对账单', icon: <TrendingUp size={22} color="var(--success)" /> },
                { id: 'medication', label: '记用药', desc: '休药期红线自动倒计时', icon: <Pill size={22} color="var(--danger)" /> },
                { id: 'sampling', label: '抽样估重', desc: '只记均重/头数估算保本价', icon: <Scale size={22} color="var(--brand)" /> },
                { id: 'pond', label: '新建池塘', desc: '开塘建档与放苗尾数', icon: <Waves size={22} color="var(--success)" /> }
              ].map((it) => (
                <button key={it.id} type="button" className="card" style={{ textAlign: 'left', cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 5 }} onClick={() => setMode(it.id)}>
                  {it.icon}
                  <strong style={{ fontSize: 15 }}>{it.label}</strong>
                  <span className="muted">{it.desc}</span>
                </button>
              ))}
            </div>
          )}

          {mode === 'feed' && (
            <>
              <PondChips ponds={ponds} selectedId={feedForm.pondId} onSelect={(id) => setFeedForm((p) => ({ ...p, pondId: id }))} />
              <div className="grid-2">
                <div className="field">
                  <label className="field-label">日期</label>
                  <input className="input" type="date" value={feedForm.date} onChange={(e) => setFeedForm((p) => ({ ...p, date: e.target.value }))} />
                </div>
                <div className="field">
                  <label className="field-label">饲料品种</label>
                  <select className="select" value={feedForm.feedBrand} onChange={(e) => setFeedForm((p) => ({ ...p, feedBrand: e.target.value }))}>
                    {feedProducts.map((fp) => <option key={fp.name} value={fp.name}>{fp.name} (¥{fp.pricePerBag})</option>)}
                  </select>
                </div>
              </div>
              <div className="field">
                <label className="field-label">
                  <span>投喂重量 (kg) *</span>
                  {estFeedCost > 0 && <span className="num" style={{ color: 'var(--brand)' }}>折合 ¥{estFeedCost}</span>}
                </label>
                <input className="input num" type="number" step="0.5" placeholder="例如 25" value={feedForm.amount} onChange={(e) => setFeedForm((p) => ({ ...p, amount: e.target.value }))} />
                <div className="chip-row">
                  {[5, 10, 20, 30].map((v) => (
                    <button key={v} type="button" className="chip" onClick={() => setFeedForm((p) => ({ ...p, amount: String((Number(p.amount) || 0) + v) }))}>+{v} kg</button>
                  ))}
                </div>
              </div>
              <div className="field">
                <label className="field-label">料台反馈</label>
                <div className="chip-row">
                  {TRAY_OPTIONS.map((opt) => (
                    <button key={opt.level} type="button" className={`chip ${feedForm.residueLevel === opt.level ? 'selected' : ''}`} onClick={() => setFeedForm((p) => ({ ...p, residueLevel: opt.level, trayCheck: opt.trayCheck, nextFeedAdjustPct: opt.adjust }))}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input type="checkbox" checked={feedForm.autoCost} onChange={(e) => setFeedForm((p) => ({ ...p, autoCost: e.target.checked }))} />
                同步记一笔「饲料成本支出」
              </label>
              <div className="grid-2">
                <button type="button" className="btn" onClick={() => submitFeed(false)}>保存返回</button>
                <button type="button" className="btn btn-brand" onClick={() => submitFeed(true)}>保存并记下一塘 →</button>
              </div>
            </>
          )}

          {mode === 'cost' && (
            <form onSubmit={submitCost} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <PondChips ponds={ponds} selectedId={costForm.pondId} onSelect={(id) => setCostForm((p) => ({ ...p, pondId: id }))} />
              <div className="field">
                <label className="field-label">支出分类</label>
                <div className="chip-row">
                  {costTypes.map((ct) => (
                    <button key={ct} type="button" className={`chip ${costForm.type === ct ? 'selected' : ''}`} onClick={() => setCostForm((p) => ({ ...p, type: ct }))}>{ct}</button>
                  ))}
                </div>
              </div>
              <div className="grid-2">
                <div className="field">
                  <label className="field-label">金额 (元) *</label>
                  <input className="input num" type="number" step="0.01" required value={costForm.amount} onChange={(e) => setCostForm((p) => ({ ...p, amount: e.target.value }))} />
                </div>
                <div className="field">
                  <label className="field-label">日期</label>
                  <input className="input" type="date" value={costForm.date} onChange={(e) => setCostForm((p) => ({ ...p, date: e.target.value }))} />
                </div>
              </div>
              <input className="input" value={costForm.note} onChange={(e) => setCostForm((p) => ({ ...p, note: e.target.value }))} placeholder="备注（品牌/数量/用途）" />
              <PhotoPicker scopeKey={scopeKey} value={costForm.photoUrl} onChange={(url) => setCostForm((p) => ({ ...p, photoUrl: url }))} />
              <button type="submit" className="btn btn-brand">确认记支出</button>
            </form>
          )}

          {mode === 'medication' && (
            <form onSubmit={submitMed} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <PondChips ponds={ponds} selectedId={medForm.pondId} onSelect={(id) => setMedForm((p) => ({ ...p, pondId: id }))} />
              <div className="chip-row">
                {medCategories.map((c) => (
                  <button key={c} type="button" className={`chip ${medForm.category === c ? 'selected' : ''}`} onClick={() => setMedForm((p) => ({ ...p, category: c, productName: '' }))}>{c}</button>
                ))}
              </div>
              {(MED_PRODUCT_MAP[medForm.category] || []).length > 0 && (
                <div className="chip-row">
                  {MED_PRODUCT_MAP[medForm.category].map((prod) => (
                    <button key={prod} type="button" className={`chip ${medForm.productName === prod ? 'selected' : ''}`} onClick={() => setMedForm((p) => ({ ...p, productName: prod }))}>{prod}</button>
                  ))}
                </div>
              )}
              <div className="grid-2">
                <input className="input" value={medForm.productName} onChange={(e) => setMedForm((p) => ({ ...p, productName: e.target.value }))} placeholder="产品名称" />
                <input className="input" value={medForm.dosage} onChange={(e) => setMedForm((p) => ({ ...p, dosage: e.target.value }))} placeholder="用量（如 每亩200g）" />
              </div>
              <div className="field">
                <label className="field-label">休药期</label>
                <div className="chip-row">
                  {[0, 3, 5, 7, 10].map((d) => (
                    <button key={d} type="button" className={`chip ${Number(medForm.withdrawalDays) === d ? 'selected' : ''}`} onClick={() => setMedForm((p) => ({ ...p, withdrawalDays: d }))}>
                      {d === 0 ? '无休药期' : `${d} 天`}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid-2">
                <input className="input" type="date" value={medForm.date} onChange={(e) => setMedForm((p) => ({ ...p, date: e.target.value }))} />
                <input className="input num" type="number" step="0.01" value={medForm.costAmount} onChange={(e) => setMedForm((p) => ({ ...p, costAmount: e.target.value }))} placeholder="药费(元，选填)" />
              </div>
              <PhotoPicker scopeKey={scopeKey} value={medForm.photoUrl} onChange={(url) => setMedForm((p) => ({ ...p, photoUrl: url }))} />
              <button type="submit" className="btn btn-brand">确认保存用药</button>
            </form>
          )}

          {mode === 'revenue' && (
            <form onSubmit={submitRevenue} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <PondChips ponds={ponds} selectedId={revForm.pondId} onSelect={(id) => setRevForm((p) => ({ ...p, pondId: id }))} />
              <div className="grid-2">
                <input className="input" type="date" value={revForm.date} onChange={(e) => setRevForm((p) => ({ ...p, date: e.target.value }))} />
                <input className="input" value={revForm.buyer} onChange={(e) => setRevForm((p) => ({ ...p, buyer: e.target.value }))} placeholder="买家 / 虾贩" />
              </div>
              <div className="field-label">
                <span>分规格称重</span>
                <button type="button" className="btn btn-sm" onClick={() => setRevRows((r) => [...r, { id: Date.now(), name: `规格 ${r.length + 1}`, weight: '', spec: '', unitPrice: '' }])}>
                  <Plus size={13} /> 加一档
                </button>
              </div>
              {revRows.map((row) => (
                <div key={row.id} className="card" style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <input className="input" style={{ minHeight: 34, padding: '4px 8px', fontWeight: 700 }} value={row.name} onChange={(e) => setRevRows((p) => p.map((x) => x.id === row.id ? { ...x, name: e.target.value } : x))} />
                    <strong className="num" style={{ color: 'var(--success)' }}>¥{((Number(row.weight) || 0) * (Number(row.unitPrice) || 0)).toFixed(0)}</strong>
                    {revRows.length > 1 && (
                      <button type="button" className="btn btn-sm btn-danger" onClick={() => setRevRows((p) => p.filter((x) => x.id !== row.id))}><Trash2 size={13} /></button>
                    )}
                  </div>
                  <div className="grid-3">
                    <input className="input num" type="number" step="0.1" placeholder="斤数" value={row.weight} onChange={(e) => setRevRows((p) => p.map((x) => x.id === row.id ? { ...x, weight: e.target.value } : x))} />
                    <input className="input num" type="number" placeholder="头/斤" value={row.spec} onChange={(e) => setRevRows((p) => p.map((x) => x.id === row.id ? { ...x, spec: e.target.value } : x))} />
                    <input className="input num" type="number" step="0.1" placeholder="单价" value={row.unitPrice} onChange={(e) => setRevRows((p) => p.map((x) => x.id === row.id ? { ...x, unitPrice: e.target.value } : x))} />
                  </div>
                </div>
              ))}
              <button type="button" className="btn btn-sm" onClick={() => setShowCatchCosts((v) => !v)}>
                {showCatchCosts ? '收起抓虾杂支' : '+ 顺便记一笔抓虾开销（拉网/装车/冰块）'}
              </button>
              {showCatchCosts && (
                <div className="grid-2">
                  <input className="input num" type="number" placeholder="拉网人工(元)" value={catchCosts.nettingLabor} onChange={(e) => setCatchCosts((p) => ({ ...p, nettingLabor: e.target.value }))} />
                  <input className="input num" type="number" placeholder="装车人工(元)" value={catchCosts.loadingLabor} onChange={(e) => setCatchCosts((p) => ({ ...p, loadingLabor: e.target.value }))} />
                  <input className="input num" type="number" placeholder="冰块保鲜(元)" value={catchCosts.ice} onChange={(e) => setCatchCosts((p) => ({ ...p, ice: e.target.value }))} />
                  <input className="input num" type="number" placeholder="餐饮招待(元)" value={catchCosts.dining} onChange={(e) => setCatchCosts((p) => ({ ...p, dining: e.target.value }))} />
                </div>
              )}
              <PhotoPicker scopeKey={scopeKey} value={revForm.photoUrl} onChange={(url) => setRevForm((p) => ({ ...p, photoUrl: url }))} label="过磅单/收款截图（可选）" />
              <div className="card" style={{ background: 'var(--success-soft)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <div className="muted num">总重 {totalRevWt.toFixed(1)} 斤 · 均 {avgSpec || '--'} 头/斤</div>
                  <strong className="num" style={{ fontSize: 18, color: 'var(--success)' }}>¥{totalRevAmt.toFixed(2)}</strong>
                </div>
                <button type="submit" className="btn btn-success">入账并出对账单</button>
              </div>
            </form>
          )}

          {mode === 'sampling' && (
            <form onSubmit={submitSampling} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <PondChips ponds={ponds} selectedId={sampleForm.pondId} onSelect={(id) => setSampleForm((p) => ({ ...p, pondId: id }))} />
              <div className="grid-2">
                <input className="input" type="date" value={sampleForm.date} onChange={(e) => setSampleForm((p) => ({ ...p, date: e.target.value }))} />
                <input className="input num" type="number" step="0.1" value={sampleForm.avgWeight} onChange={(e) => setSampleForm((p) => ({ ...p, avgWeight: e.target.value }))} placeholder="单尾均重(克)" />
              </div>
              <div className="grid-2">
                <input className="input num" type="number" step="0.1" value={sampleForm.bodyLength} onChange={(e) => setSampleForm((p) => ({ ...p, bodyLength: e.target.value }))} placeholder="体长(cm, 选填)" />
                <input className="input num" type="number" value={sampleForm.mortality} onChange={(e) => setSampleForm((p) => ({ ...p, mortality: e.target.value }))} placeholder="损耗尾数(选填)" />
              </div>
              <input className="input" value={sampleForm.note} onChange={(e) => setSampleForm((p) => ({ ...p, note: e.target.value }))} placeholder="长势/脱壳备注" />
              <button type="submit" className="btn btn-brand">保存抽样估重</button>
            </form>
          )}

          {mode === 'pond' && (
            <form onSubmit={submitPond} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <input className="input" required value={pondForm.name} onChange={(e) => setPondForm((p) => ({ ...p, name: e.target.value }))} placeholder="池塘名称 *" />
              <div className="grid-2">
                <input className="input num" type="number" step="0.1" required value={pondForm.area} onChange={(e) => setPondForm((p) => ({ ...p, area: e.target.value }))} placeholder="面积(亩) *" />
                <input className="input num" type="number" step="0.1" value={pondForm.depth} onChange={(e) => setPondForm((p) => ({ ...p, depth: e.target.value }))} placeholder="水深(米)" />
              </div>
              <div className="grid-2">
                <select className="select" value={pondForm.type} onChange={(e) => setPondForm((p) => ({ ...p, type: e.target.value }))}>
                  <option value="露天大塘">露天大塘</option>
                  <option value="大棚温棚">大棚温棚</option>
                  <option value="土塘">土塘</option>
                  <option value="标粗池">标粗池</option>
                </select>
                <select className="select" value={pondForm.status} onChange={(e) => setPondForm((p) => ({ ...p, status: e.target.value }))}>
                  <option value="active">在养中</option>
                  <option value="empty">已清塘</option>
                </select>
              </div>
              <div className="grid-2">
                <input className="input" type="date" value={pondForm.stockedDate} onChange={(e) => setPondForm((p) => ({ ...p, stockedDate: e.target.value }))} />
                <input className="input num" type="number" value={pondForm.density} onChange={(e) => setPondForm((p) => ({ ...p, density: e.target.value }))} placeholder="放苗尾数" />
              </div>
              <button type="submit" className="btn btn-brand">{pondForm.id ? '保存修改' : '建档开塘'}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
