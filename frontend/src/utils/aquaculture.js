export const DEFAULT_FEED_PRODUCTS = [
  { name: '海大开口料1号', feedType: '开口料', bagWeightJin: 100, pricePerBag: 180 },
  { name: '海大成长料2号', feedType: '成长料', bagWeightJin: 100, pricePerBag: 185 },
  { name: '通威虾料', feedType: '成长料', bagWeightJin: 100, pricePerBag: 180 },
  { name: '正大成虾料', feedType: '育肥料', bagWeightJin: 100, pricePerBag: 195 },
  { name: '恒兴成长料', feedType: '成长料', bagWeightJin: 100, pricePerBag: 185 }
];

export const DEFAULT_COST_TYPES = [
  '虾苗', '饲料', '水处理与动保', '水电能源', '人工工资', '地租租金',
  '设备修缮', '物流运输', '拉网人工', '出虾装车人工', '冰块保鲜', '餐饮招待', '其他杂支'
];

export const DEFAULT_MED_CATEGORIES = [
  '消毒杀菌', '调水培藻', '改底除臭', '补钙增硬', '抗应激', '杀虫灭纤', '内服拌料', '其他'
];

export const MED_PRODUCT_MAP = {
  '消毒杀菌': ['聚维酮碘', '二氧化氯', '溴氯海因', '漂白粉', '其他'],
  '调水培藻': ['芽孢杆菌', '光合细菌', 'EM菌原液', '乳酸菌', '小球藻种', '其他'],
  '改底除臭': ['过硫酸氢钾', '生石灰', '沸石粉', '腐植酸钠', '其他'],
  '补钙增硬': ['葡萄糖酸钙', '超能钙增硬片', '磷酸氢钙', '贝壳粉', '其他'],
  '抗应激': ['维生素C泡腾片', '多维电解质', '有机酸解毒', '其他'],
  '杀虫灭纤': ['硫酸铜+硫酸亚铁', '阿维菌素', '其他'],
  '内服拌料': ['免疫多糖', '大蒜素', '保肝护肝散', '其他'],
  '其他': []
};

export const PRESET_LOCATIONS = [
  { name: '浙江湖州南浔', lat: 30.86, lon: 120.09 },
  { name: '江苏高邮', lat: 32.78, lon: 119.44 },
  { name: '广东湛江', lat: 21.27, lon: 110.35 },
  { name: '广东珠海斗门', lat: 22.21, lon: 113.29 },
  { name: '广西北海', lat: 21.48, lon: 109.12 },
  { name: '湖北潜江', lat: 30.40, lon: 112.90 }
];

export function todayStr(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return new Date().toISOString().slice(0, 10);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const day = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatCnDate(dateStr) {
  if (!dateStr) return '未知日期';
  const [y, m, d] = String(dateStr).slice(0, 10).split('-');
  if (!d) return dateStr;
  return `${y}年${Number(m)}月${Number(d)}日`;
}

export function daysSince(dateStr) {
  if (!dateStr) return null;
  const t = new Date(dateStr).getTime();
  if (!Number.isFinite(t)) return null;
  return Math.max(0, Math.floor((Date.now() - t) / 86400000));
}

export function calculatePondStats(pond, dataset) {
  const feeds = (dataset.feedLogs || []).filter((f) => f.pondId === pond.id);
  const costs = (dataset.costs || []).filter((c) => c.pondId === pond.id);
  const revs = (dataset.revenues || []).filter((r) => r.pondId === pond.id);
  const samples = (dataset.samplings || []).filter((s) => s.pondId === pond.id);

  const totalCost = costs.reduce((s, c) => s + (Number(c.amount) || 0), 0);
  const totalRevenue = revs.reduce((s, r) => s + (Number(r.amount) || 0), 0);
  const netProfit = totalRevenue - totalCost;
  const totalFeedKg = feeds.reduce((s, f) => s + (Number(f.amount) || 0), 0);
  const totalHarvestJin = revs.reduce((s, r) => s + (Number(r.weight) || 0), 0);

  const estLoss = samples.reduce((s, x) => s + (Number(x.mortality) || 0), 0);
  const estHarvestHeads = revs.reduce((s, r) => s + ((Number(r.weight) || 0) * (Number(r.spec) || 0)), 0);
  const initialStock = Number(pond.density) || 0;
  const estStock = pond.status === 'active' && initialStock > 0
    ? Math.max(0, initialStock - estLoss - estHarvestHeads)
    : 0;

  const latestSample = [...samples]
    .filter((s) => Number(s.avgWeight) > 0)
    .sort((a, b) => new Date(b.date) - new Date(a.date))[0];
  const avgWeightG = latestSample ? Number(latestSample.avgWeight) : null;
  const estSpecPerJin = avgWeightG && avgWeightG > 0 ? Math.round(500 / avgWeightG) : null;

  const estStockJin = avgWeightG && estStock > 0 ? (estStock * avgWeightG) / 500 : 0;
  const totalBioJin = totalHarvestJin + estStockJin;
  const fcr = totalFeedKg > 0 && totalBioJin > 0 ? Number((totalFeedKg / (totalBioJin * 0.5)).toFixed(2)) : null;

  // Break-even selling price for remaining stock: remainingCost / estStockJin
  const unrecoveredCost = Math.max(0, totalCost - totalRevenue);
  const breakEvenPrice = estStockJin > 10 ? Number((unrecoveredCost / estStockJin).toFixed(1)) : null;

  const daysInPond = pond.stockedDate ? daysSince(pond.stockedDate) : null;

  return {
    totalCost,
    totalRevenue,
    netProfit,
    totalFeedKg,
    totalHarvestJin,
    estStock,
    estStockJin,
    avgWeightG,
    estSpecPerJin,
    fcr,
    breakEvenPrice,
    daysInPond
  };
}

export function getActiveWithdrawals(ponds, medicationLogs) {
  const now = Date.now();
  const list = [];
  (ponds || [])
    .filter((p) => p.status === 'active')
    .forEach((pond) => {
      const hit = (medicationLogs || [])
        .filter((m) => m.pondId === pond.id && Number(m.withdrawalDays) > 0 && m.date)
        .map((m) => {
          const end = new Date(m.date);
          end.setDate(end.getDate() + Number(m.withdrawalDays));
          const daysLeft = Math.ceil((end.getTime() - now) / 86400000);
          return { ...m, daysLeft, endDate: todayStr(end), pondName: pond.name };
        })
        .filter((m) => m.daysLeft > 0)
        .sort((a, b) => b.daysLeft - a.daysLeft);
      if (hit.length > 0) list.push(hit[0]);
    });
  return list;
}

const META_MARKER = '--- TRANSACTION_METADATA ---';

export function parseNoteMeta(note) {
  if (!note) return { cleanNote: '', meta: null };
  const idx = String(note).indexOf(META_MARKER);
  if (idx === -1) return { cleanNote: String(note), meta: null };
  const cleanNote = String(note).slice(0, idx).trim();
  try {
    return { cleanNote, meta: JSON.parse(String(note).slice(idx + META_MARKER.length).trim()) };
  } catch {
    return { cleanNote: String(note), meta: null };
  }
}

export function buildNoteWithMeta(cleanNote, meta) {
  const base = String(cleanNote || '').trim();
  if (!meta) return base;
  return `${base}${base ? '\n\n' : ''}${META_MARKER}\n${JSON.stringify(meta)}`;
}
