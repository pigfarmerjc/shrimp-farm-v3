import express from 'express';
import { randomUUID } from 'crypto';
import { dbAll, dbGet, dbRun } from '../db.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();

const mapPond = (r) => ({
  id: r.id,
  name: r.name,
  area: r.area,
  depth: r.depth,
  type: r.type,
  status: r.status,
  stockedDate: r.stocked_date,
  species: r.species,
  density: r.density,
  currentStage: r.current_stage,
  parentId: r.parent_id,
  stage: r.stage,
  stockingSpec: r.stocking_spec,
  plantCoverage: r.plant_coverage,
  plantType: r.plant_type,
  photoUrl: r.photo_url,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

const mapCycle = (r) => ({
  id: r.id,
  pondId: r.pond_id,
  cycleName: r.cycle_name,
  species: r.species,
  year: r.year,
  stockedDate: r.stocked_date,
  initialStockCount: r.initial_stock_count,
  initialSpec: r.initial_spec,
  source: r.source,
  status: r.status,
  closedDate: r.closed_date,
  parentCycleId: r.parent_cycle_id,
  summaryTotalFeedKg: r.summary_total_feed_kg,
  summaryTotalCostYuan: r.summary_total_cost_yuan,
  summaryTotalRevenueYuan: r.summary_total_revenue_yuan,
  summaryHarvestWeightJin: r.summary_harvest_weight_jin,
  note: r.note,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

const mapFeed = (r) => ({
  id: r.id,
  pondId: r.pond_id,
  cycleId: r.cycle_id,
  date: r.date,
  feedBrand: r.feed_brand,
  feedType: r.feed_type,
  amount: r.amount,
  meals: r.meals,
  trayCheck: r.tray_check,
  residueLevel: r.residue_level,
  residueWeightKg: r.residue_weight_kg,
  nextFeedAdjustPct: r.next_feed_adjust_pct,
  note: r.note,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

const mapCost = (r) => ({
  id: r.id,
  pondId: r.pond_id,
  cycleId: r.cycle_id,
  type: r.type,
  amount: r.amount,
  date: r.date,
  note: r.note,
  photoUrl: r.photo_url,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

const mapRevenue = (r) => ({
  id: r.id,
  pondId: r.pond_id,
  cycleId: r.cycle_id,
  type: r.type,
  amount: r.amount,
  date: r.date,
  weight: r.weight,
  spec: r.spec,
  unitPrice: r.unit_price,
  buyer: r.buyer,
  note: r.note,
  photoUrl: r.photo_url,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

const mapMed = (r) => ({
  id: r.id,
  pondId: r.pond_id,
  cycleId: r.cycle_id,
  date: r.date,
  category: r.category,
  productName: r.product_name,
  brand: r.brand,
  dosage: r.dosage,
  withdrawalDays: r.withdrawal_days,
  note: r.note,
  photoUrl: r.photo_url,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

const mapSampling = (r) => ({
  id: r.id,
  pondId: r.pond_id,
  cycleId: r.cycle_id,
  date: r.date,
  avgWeight: r.avg_weight,
  bodyLength: r.body_length,
  mortality: r.mortality,
  sampleSize: r.sample_size,
  shellHardness: r.shell_hardness,
  note: r.note,
  photoUrl: r.photo_url,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

const mapHistory = (r) => ({
  id: r.id,
  year: r.year,
  dimension: r.dimension,
  period: r.period,
  totalWeight: r.total_weight,
  avgSpec: r.avg_spec,
  avgUnitPrice: r.avg_unit_price,
  totalRevenue: r.total_revenue,
  totalCost: r.total_cost,
  netProfit: r.net_profit,
  note: r.note,
  updatedAt: r.updated_at,
  deletedAt: r.deleted_at
});

// Single-request full or incremental delta pull
router.get('/sync', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.id;
    const since = String(req.query.since || '').trim();
    const isIncremental = Boolean(since);
    const serverTime = new Date().toISOString();

    const queryTable = (table, mapper) => {
      if (isIncremental) {
        return dbAll(`SELECT * FROM ${table} WHERE user_id = ? AND updated_at > ?`, [userId, since]).then((rows) => rows.map(mapper));
      }
      return dbAll(`SELECT * FROM ${table} WHERE user_id = ? AND deleted_at IS NULL`, [userId]).then((rows) => rows.map(mapper));
    };

    const settingsPromise = isIncremental
      ? dbAll('SELECT key, value, updated_at FROM settings WHERE user_id = ? AND updated_at > ?', [userId, since])
      : dbAll('SELECT key, value, updated_at FROM settings WHERE user_id = ?', [userId]);

    const [
      ponds,
      cropCycles,
      feedLogs,
      costs,
      revenues,
      medicationLogs,
      samplings,
      historicalRecords,
      settingRows
    ] = await Promise.all([
      queryTable('ponds', mapPond),
      queryTable('crop_cycles', mapCycle),
      queryTable('daily_feed', mapFeed),
      queryTable('costs', mapCost),
      queryTable('revenues', mapRevenue),
      queryTable('medication_log', mapMed),
      queryTable('samplings', mapSampling),
      queryTable('historical_records', mapHistory),
      settingsPromise
    ]);

    const settings = {};
    settingRows.forEach((row) => {
      try { settings[row.key] = JSON.parse(row.value); } catch { settings[row.key] = row.value; }
    });

    res.json({
      incremental: isIncremental,
      serverTime,
      ponds,
      cropCycles,
      feedLogs,
      costs,
      revenues,
      medicationLogs,
      samplings,
      historicalRecords,
      settings
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Idempotent batch mutation endpoint
router.post('/sync/batch', authenticateToken, async (req, res) => {
  const userId = req.user.id;
  const mutations = Array.isArray(req.body?.mutations) ? req.body.mutations : [];
  if (mutations.length === 0) {
    return res.json({ applied: 0, skipped: 0, serverTime: new Date().toISOString() });
  }

  const nowIso = new Date().toISOString();
  let applied = 0;
  let skipped = 0;

  try {
    await dbRun('BEGIN IMMEDIATE TRANSACTION');

    for (const m of mutations) {
      const mutationId = String(m.mutationId || '').trim();
      if (mutationId) {
        const dup = await dbGet('SELECT 1 FROM sync_mutations WHERE user_id = ? AND mutation_id = ?', [userId, mutationId]);
        if (dup) {
          skipped += 1;
          continue;
        }
      }

      const op = m.op || 'upsert';
      const entity = m.entity;
      const d = m.data || {};
      const id = String(d.id || `${entity}-${randomUUID()}`);

      if (op === 'delete') {
        const softTables = {
          pond: 'ponds',
          cropCycle: 'crop_cycles',
          feed: 'daily_feed',
          cost: 'costs',
          revenue: 'revenues',
          medication: 'medication_log',
          sampling: 'samplings',
          historical: 'historical_records'
        };
        const table = softTables[entity];
        if (table) {
          await dbRun(`UPDATE ${table} SET deleted_at = ?, updated_at = ? WHERE id = ? AND user_id = ?`, [nowIso, nowIso, id, userId]);
          if (entity === 'pond') {
            for (const sub of ['crop_cycles', 'daily_feed', 'costs', 'revenues', 'medication_log', 'samplings']) {
              await dbRun(`UPDATE ${sub} SET deleted_at = ?, updated_at = ? WHERE pond_id = ? AND user_id = ? AND deleted_at IS NULL`, [nowIso, nowIso, id, userId]);
            }
          }
        }
      } else if (op === 'archive_cycle') {
        const pondId = d.pondId;
        const cycleId = d.cycleId;
        const closedDate = d.closedDate || nowIso.slice(0, 10);
        const feedRow = await dbGet('SELECT COALESCE(SUM(amount),0) as total FROM daily_feed WHERE pond_id=? AND user_id=? AND deleted_at IS NULL', [pondId, userId]);
        const costRow = await dbGet('SELECT COALESCE(SUM(amount),0) as total FROM costs WHERE pond_id=? AND user_id=? AND deleted_at IS NULL', [pondId, userId]);
        const revRow = await dbGet('SELECT COALESCE(SUM(amount),0) as rev, COALESCE(SUM(weight),0) as wt FROM revenues WHERE pond_id=? AND user_id=? AND deleted_at IS NULL', [pondId, userId]);

        if (cycleId) {
          await dbRun(
            `UPDATE crop_cycles SET status='archived', closed_date=?,
             summary_total_feed_kg=?, summary_total_cost_yuan=?, summary_total_revenue_yuan=?, summary_harvest_weight_jin=?,
             updated_at=? WHERE id=? AND user_id=?`,
            [closedDate, feedRow?.total || 0, costRow?.total || 0, revRow?.rev || 0, revRow?.wt || 0, nowIso, cycleId, userId]
          );
        }
        await dbRun(
          `UPDATE ponds SET status='empty', current_stage='已清塘归档', updated_at=? WHERE id=? AND user_id=?`,
          [nowIso, pondId, userId]
        );
      } else if (entity === 'pond') {
        await dbRun(
          `INSERT INTO ponds (
             id, user_id, name, area, depth, type, status, stocked_date, species, density,
             current_stage, parent_id, stage, stocking_spec, plant_coverage, plant_type, photo_url, updated_at, deleted_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             name=excluded.name, area=excluded.area, depth=excluded.depth, type=excluded.type,
             status=excluded.status, stocked_date=excluded.stocked_date, species=excluded.species,
             density=excluded.density, current_stage=excluded.current_stage, parent_id=excluded.parent_id,
             stage=excluded.stage, stocking_spec=excluded.stocking_spec, plant_coverage=excluded.plant_coverage,
             plant_type=excluded.plant_type, photo_url=excluded.photo_url, updated_at=excluded.updated_at, deleted_at=NULL
           WHERE ponds.user_id = excluded.user_id`,
          [
            id, userId, d.name || '未命名池塘', Number(d.area) || 1, d.depth ?? null, d.type || '露天大塘',
            d.status || 'active', d.stockedDate || null, d.species || '罗氏沼虾', d.density ?? null,
            d.currentStage || '前期', d.parentId || null, d.stage || '露天大水', d.stockingSpec ?? null,
            d.plantCoverage ?? null, d.plantType || null, d.photoUrl || null, nowIso
          ]
        );
      } else if (entity === 'cropCycle') {
        await dbRun(
          `INSERT INTO crop_cycles (
             id, user_id, pond_id, cycle_name, species, year, stocked_date, initial_stock_count,
             initial_spec, source, status, closed_date, parent_cycle_id, note, created_at, updated_at, deleted_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             cycle_name=excluded.cycle_name, species=excluded.species, stocked_date=excluded.stocked_date,
             initial_stock_count=excluded.initial_stock_count, status=excluded.status, closed_date=excluded.closed_date,
             note=excluded.note, updated_at=excluded.updated_at, deleted_at=NULL
           WHERE crop_cycles.user_id = excluded.user_id`,
          [
            id, userId, d.pondId, d.cycleName || null, d.species || '罗氏沼虾', Number(d.year) || new Date().getFullYear(),
            d.stockedDate || null, d.initialStockCount ?? null, d.initialSpec ?? null, d.source || null,
            d.status || 'active', d.closedDate || null, d.parentCycleId || null, d.note || null, d.createdAt || nowIso.slice(0, 10), nowIso
          ]
        );
      } else if (entity === 'feed') {
        await dbRun(
          `INSERT INTO daily_feed (
             id, user_id, pond_id, cycle_id, date, feed_brand, feed_type, amount, meals, tray_check,
             residue_level, residue_weight_kg, next_feed_adjust_pct, note, updated_at, deleted_at
           )
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             pond_id=excluded.pond_id, cycle_id=excluded.cycle_id, date=excluded.date,
             feed_brand=excluded.feed_brand, feed_type=excluded.feed_type, amount=excluded.amount,
             meals=excluded.meals, tray_check=excluded.tray_check, residue_level=excluded.residue_level,
             residue_weight_kg=excluded.residue_weight_kg, next_feed_adjust_pct=excluded.next_feed_adjust_pct,
             note=excluded.note, updated_at=excluded.updated_at, deleted_at=NULL
           WHERE daily_feed.user_id = excluded.user_id`,
          [
            id, userId, d.pondId, d.cycleId || null, d.date, d.feedBrand || null, d.feedType || null,
            Number(d.amount) || 0, Number(d.meals) || 3, d.trayCheck || null, d.residueLevel || null,
            d.residueWeightKg ?? null, d.nextFeedAdjustPct ?? 0, d.note || null, nowIso
          ]
        );
      } else if (entity === 'cost') {
        await dbRun(
          `INSERT INTO costs (id, user_id, pond_id, cycle_id, type, amount, date, note, photo_url, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             pond_id=excluded.pond_id, cycle_id=excluded.cycle_id, type=excluded.type,
             amount=excluded.amount, date=excluded.date, note=excluded.note, photo_url=excluded.photo_url,
             updated_at=excluded.updated_at, deleted_at=NULL
           WHERE costs.user_id = excluded.user_id`,
          [id, userId, d.pondId, d.cycleId || null, d.type, Number(d.amount) || 0, d.date, d.note || null, d.photoUrl || null, nowIso]
        );
      } else if (entity === 'revenue') {
        await dbRun(
          `INSERT INTO revenues (id, user_id, pond_id, cycle_id, type, amount, date, weight, spec, unit_price, buyer, note, photo_url, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             pond_id=excluded.pond_id, cycle_id=excluded.cycle_id, type=excluded.type, amount=excluded.amount,
             date=excluded.date, weight=excluded.weight, spec=excluded.spec, unit_price=excluded.unit_price,
             buyer=excluded.buyer, note=excluded.note, photo_url=excluded.photo_url, updated_at=excluded.updated_at, deleted_at=NULL
           WHERE revenues.user_id = excluded.user_id`,
          [
            id, userId, d.pondId, d.cycleId || null, d.type || '成虾销售', Number(d.amount) || 0, d.date,
            d.weight ?? null, d.spec ?? null, d.unitPrice ?? null, d.buyer || null, d.note || null, d.photoUrl || null, nowIso
          ]
        );
      } else if (entity === 'medication') {
        await dbRun(
          `INSERT INTO medication_log (id, user_id, pond_id, cycle_id, date, category, product_name, brand, dosage, withdrawal_days, note, photo_url, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             pond_id=excluded.pond_id, cycle_id=excluded.cycle_id, date=excluded.date, category=excluded.category,
             product_name=excluded.product_name, brand=excluded.brand, dosage=excluded.dosage,
             withdrawal_days=excluded.withdrawal_days, note=excluded.note, photo_url=excluded.photo_url,
             updated_at=excluded.updated_at, deleted_at=NULL
           WHERE medication_log.user_id = excluded.user_id`,
          [
            id, userId, d.pondId, d.cycleId || null, d.date, d.category, d.productName || null,
            d.brand || null, d.dosage || null, Number(d.withdrawalDays) || 0, d.note || null, d.photoUrl || null, nowIso
          ]
        );
      } else if (entity === 'sampling') {
        await dbRun(
          `INSERT INTO samplings (id, user_id, pond_id, cycle_id, date, avg_weight, body_length, mortality, sample_size, shell_hardness, note, photo_url, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             pond_id=excluded.pond_id, cycle_id=excluded.cycle_id, date=excluded.date, avg_weight=excluded.avg_weight,
             body_length=excluded.body_length, mortality=excluded.mortality, sample_size=excluded.sample_size,
             shell_hardness=excluded.shell_hardness, note=excluded.note, photo_url=excluded.photo_url,
             updated_at=excluded.updated_at, deleted_at=NULL
           WHERE samplings.user_id = excluded.user_id`,
          [
            id, userId, d.pondId, d.cycleId || null, d.date, d.avgWeight ?? null, d.bodyLength ?? null,
            d.mortality ?? null, d.sampleSize ?? null, d.shellHardness || null, d.note || null, d.photoUrl || null, nowIso
          ]
        );
      } else if (entity === 'historical') {
        await dbRun(
          `INSERT INTO historical_records (id, user_id, year, dimension, period, total_weight, avg_spec, avg_unit_price, total_revenue, total_cost, net_profit, note, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
           ON CONFLICT(id) DO UPDATE SET
             year=excluded.year, dimension=excluded.dimension, period=excluded.period, total_weight=excluded.total_weight,
             avg_spec=excluded.avg_spec, avg_unit_price=excluded.avg_unit_price, total_revenue=excluded.total_revenue,
             total_cost=excluded.total_cost, net_profit=excluded.net_profit, note=excluded.note, updated_at=excluded.updated_at, deleted_at=NULL
           WHERE historical_records.user_id = excluded.user_id`,
          [
            id, userId, Number(d.year), d.dimension || 'annual', d.period, d.totalWeight ?? null,
            d.avgSpec ?? null, d.avgUnitPrice ?? null, Number(d.totalRevenue) || 0, Number(d.totalCost) || 0,
            Number(d.netProfit) || 0, d.note || null, nowIso
          ]
        );
      } else if (entity === 'setting') {
        const key = String(d.key || '').trim();
        if (key && d.value !== undefined) {
          const valStr = typeof d.value === 'string' ? d.value : JSON.stringify(d.value);
          await dbRun(
            `INSERT INTO settings (user_id, key, value, updated_at)
             VALUES (?, ?, ?, ?)
             ON CONFLICT(user_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
            [userId, key, valStr, nowIso]
          );
        }
      }

      if (mutationId) {
        await dbRun('INSERT OR IGNORE INTO sync_mutations (user_id, mutation_id, applied_at) VALUES (?, ?, ?)', [userId, mutationId, nowIso]);
      }
      applied += 1;
    }

    await dbRun('COMMIT');
    res.json({ applied, skipped, serverTime: nowIso });
  } catch (err) {
    await dbRun('ROLLBACK').catch(() => {});
    res.status(500).json({ error: err.message });
  }
});

export default router;
