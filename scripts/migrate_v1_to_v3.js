import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
import { openDatabase, dbAll, dbGet, dbRun } from '../backend/src/db.js';

const require = createRequire(import.meta.url);
let sqlite3;
try {
  sqlite3 = require('../backend/node_modules/sqlite3');
} catch {
  sqlite3 = require('sqlite3');
}

const [, , srcArg, dstArg] = process.argv;
if (!srcArg || !dstArg) {
  console.error('用法: node scripts/migrate_v1_to_v3.js <旧database.sqlite路径> <新shrimp_v3.sqlite路径>');
  process.exit(1);
}

const srcPath = path.resolve(srcArg);
const dstPath = path.resolve(dstArg);

if (!fs.existsSync(srcPath)) {
  console.error('找不到旧数据库文件:', srcPath);
  process.exit(1);
}

function readAllOld(oldDb, sql) {
  return new Promise((resolve, reject) => {
    oldDb.all(sql, [], (err, rows) => (err ? reject(err) : resolve(rows || [])));
  });
}

async function getOldTables(oldDb) {
  const rows = await readAllOld(oldDb, "SELECT name FROM sqlite_master WHERE type='table'");
  return new Set(rows.map((r) => r.name));
}

async function main() {
  const oldDb = await new Promise((resolve, reject) => {
    const db = new sqlite3.Database(srcPath, sqlite3.OPEN_READONLY, (err) => (err ? reject(err) : resolve(db)));
  });

  const dstDir = path.dirname(dstPath);
  if (!fs.existsSync(dstDir)) fs.mkdirSync(dstDir, { recursive: true });
  const newDb = await openDatabase(dstPath);

  const tables = await getOldTables(oldDb);
  const nowIso = new Date().toISOString();
  const report = {};

  await dbRun('BEGIN TRANSACTION', [], newDb);

  try {
    // 1. Users
    const users = tables.has('users') ? await readAllOld(oldDb, 'SELECT * FROM users') : [];
    for (const u of users) {
      await dbRun(
        `INSERT OR IGNORE INTO users (id, username, password_hash, display_name, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [u.id, u.username, u.passwordHash || u.password_hash, u.displayName || u.display_name || u.username, u.createdAt || nowIso.slice(0, 10), nowIso],
        newDb
      );
    }
    report.users = users.length;
    const fallbackUserId = users[0]?.id || 'u-legacy-default';
    if (users.length === 0) {
      await dbRun(
        `INSERT OR IGNORE INTO users (id, username, password_hash, display_name, created_at, updated_at)
         VALUES (?, 'legacy_admin', '', '默认场区', ?, ?)`,
        [fallbackUserId, nowIso.slice(0, 10), nowIso],
        newDb
      );
    }
    const validUserIds = new Set((await dbAll('SELECT id FROM users', [], newDb)).map((x) => x.id));
    const pickUser = (uid) => (uid && validUserIds.has(uid) ? uid : fallbackUserId);

    // 2. Ponds
    const ponds = tables.has('ponds') ? await readAllOld(oldDb, 'SELECT * FROM ponds') : [];
    for (const p of ponds) {
      await dbRun(
        `INSERT OR REPLACE INTO ponds (
           id, user_id, name, area, depth, type, status, stocked_date, species, density,
           current_stage, parent_id, stage, stocking_spec, plant_coverage, plant_type, photo_url, updated_at, deleted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          p.id, pickUser(p.userId), p.name, Number(p.area) || 1, p.depth ?? null, p.type || '露天大塘',
          p.status || 'active', p.stockedDate || null, p.species || '罗氏沼虾', p.density ?? null,
          p.currentStage || null, p.parentId || null, p.stage || null, p.stockingSpec ?? null,
          p.plantCoverage ?? null, p.plantType || null, p.photoUrl || null, nowIso
        ],
        newDb
      );
    }
    report.ponds = ponds.length;

    // 3. Crop Cycles (plus auto-create active cycle if an active pond had none in v1)
    const cycles = tables.has('crop_cycles') ? await readAllOld(oldDb, 'SELECT * FROM crop_cycles') : [];
    const pondsWithCycle = new Set();
    for (const c of cycles) {
      pondsWithCycle.add(c.pondId);
      await dbRun(
        `INSERT OR REPLACE INTO crop_cycles (
           id, user_id, pond_id, cycle_name, species, year, stocked_date, initial_stock_count,
           initial_spec, source, status, closed_date, parent_cycle_id, summary_total_feed_kg,
           summary_total_cost_yuan, summary_total_revenue_yuan, summary_harvest_weight_jin, note, created_at, updated_at, deleted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          c.id, pickUser(c.userId), c.pondId, c.cycleName || null, c.species || '罗氏沼虾',
          c.year || new Date().getFullYear(), c.stockedDate || null, c.initialStockCount ?? null,
          c.initialSpec ?? null, c.source || null, c.status || 'active', c.closedDate || null,
          c.parentCycleId || null, c.summaryTotalFeedKg ?? null, c.summaryTotalCostYuan ?? null,
          c.summaryTotalRevenueYuan ?? null, c.summaryHarvestWeightJin ?? null, c.note || null,
          c.createdAt || nowIso.slice(0, 10), nowIso
        ],
        newDb
      );
    }
    let autoCreatedCycles = 0;
    for (const p of ponds) {
      if (p.status === 'active' && !pondsWithCycle.has(p.id)) {
        const yr = p.stockedDate ? Number(String(p.stockedDate).slice(0, 4)) : new Date().getFullYear();
        await dbRun(
          `INSERT OR IGNORE INTO crop_cycles (id, user_id, pond_id, cycle_name, species, year, stocked_date, initial_stock_count, status, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
          [`cycle-mig-${p.id}`, pickUser(p.userId), p.id, `${yr}年${p.name}`, p.species || '罗氏沼虾', yr, p.stockedDate || null, p.density ?? null, nowIso.slice(0, 10), nowIso],
          newDb
        );
        autoCreatedCycles += 1;
      }
    }
    report.crop_cycles = `${cycles.length} (自动补建活跃周期 ${autoCreatedCycles})`;

    // 4. Daily Feed
    const feeds = tables.has('daily_feed') ? await readAllOld(oldDb, 'SELECT * FROM daily_feed') : [];
    for (const f of feeds) {
      await dbRun(
        `INSERT OR REPLACE INTO daily_feed (
           id, user_id, pond_id, cycle_id, date, feed_brand, feed_type, amount, meals, tray_check,
           residue_level, residue_weight_kg, next_feed_adjust_pct, note, updated_at, deleted_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          f.id, pickUser(f.userId), f.pondId, f.cycleId || null, f.date, f.feedBrand || null, f.feedType || null,
          Number(f.amount) || 0, f.meals ?? 3, f.trayCheck || null, f.residueLevel || null,
          f.residueWeightKg ?? null, f.nextFeedAdjustPct ?? 0, f.note || null, nowIso
        ],
        newDb
      );
    }
    report.daily_feed = feeds.length;

    // 5. Costs
    const costs = tables.has('costs') ? await readAllOld(oldDb, 'SELECT * FROM costs') : [];
    for (const c of costs) {
      await dbRun(
        `INSERT OR REPLACE INTO costs (id, user_id, pond_id, cycle_id, type, amount, date, note, photo_url, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [c.id, pickUser(c.userId), c.pondId, c.cycleId || null, c.type, Number(c.amount) || 0, c.date, c.note || null, c.photoUrl || null, nowIso],
        newDb
      );
    }
    report.costs = costs.length;

    // 6. Revenues
    const revs = tables.has('revenues') ? await readAllOld(oldDb, 'SELECT * FROM revenues') : [];
    for (const r of revs) {
      await dbRun(
        `INSERT OR REPLACE INTO revenues (id, user_id, pond_id, cycle_id, type, amount, date, weight, spec, unit_price, buyer, note, photo_url, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          r.id, pickUser(r.userId), r.pondId, r.cycleId || null, r.type || '成虾销售', Number(r.amount) || 0,
          r.date, r.weight ?? null, r.spec ?? null, r.unitPrice ?? null, r.buyer || null, r.note || null, r.photoUrl || null, nowIso
        ],
        newDb
      );
    }
    report.revenues = revs.length;

    // 7. Medication Log
    const meds = tables.has('medication_log') ? await readAllOld(oldDb, 'SELECT * FROM medication_log') : [];
    for (const m of meds) {
      await dbRun(
        `INSERT OR REPLACE INTO medication_log (id, user_id, pond_id, cycle_id, date, category, product_name, brand, dosage, withdrawal_days, note, photo_url, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          m.id, pickUser(m.userId), m.pondId, m.cycleId || null, m.date, m.category, m.productName || null,
          m.brand || null, m.dosage || null, m.withdrawalDays ?? 0, m.note || null, m.photoUrl || null, nowIso
        ],
        newDb
      );
    }
    report.medication_log = meds.length;

    // 8. Water Quality -> legacy_water_quality (archive) + samplings (growth extraction)
    const wqs = tables.has('water_quality') ? await readAllOld(oldDb, 'SELECT * FROM water_quality') : [];
    let extractedSamples = 0;
    for (const w of wqs) {
      await dbRun(
        `INSERT OR REPLACE INTO legacy_water_quality (id, user_id, pond_id, date, raw_json, imported_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [w.id, pickUser(w.userId), w.pondId, w.date, JSON.stringify(w), nowIso],
        newDb
      );
      if (w.avgWeight != null || w.bodyLength != null || w.mortality != null || w.sampleSize != null) {
        await dbRun(
          `INSERT OR REPLACE INTO samplings (id, user_id, pond_id, cycle_id, date, avg_weight, body_length, mortality, sample_size, shell_hardness, note, photo_url, updated_at, deleted_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
          [
            w.id, pickUser(w.userId), w.pondId, w.cycleId || null, w.date, w.avgWeight ?? null,
            w.bodyLength ?? null, w.mortality ?? null, w.sampleSize ?? null, w.shellHardness || null,
            w.note || null, w.photoUrl || null, nowIso
          ],
          newDb
        );
        extractedSamples += 1;
      }
    }
    report.legacy_water_quality = `${wqs.length} (提取生长抽样 ${extractedSamples})`;

    // 9. Historical Records
    const hists = tables.has('historical_records') ? await readAllOld(oldDb, 'SELECT * FROM historical_records') : [];
    for (const h of hists) {
      await dbRun(
        `INSERT OR REPLACE INTO historical_records (id, user_id, year, dimension, period, total_weight, avg_spec, avg_unit_price, total_revenue, total_cost, net_profit, note, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
        [
          h.id, pickUser(h.userId), h.year, h.dimension || 'annual', h.period, h.totalWeight ?? null,
          h.avgSpec ?? null, h.avgUnitPrice ?? null, Number(h.totalRevenue) || 0, Number(h.totalCost) || 0,
          Number(h.netProfit) || 0, h.note || null, nowIso
        ],
        newDb
      );
    }
    report.historical_records = hists.length;

    // 10. Settings
    const sets = tables.has('settings') ? await readAllOld(oldDb, 'SELECT * FROM settings') : [];
    for (const s of sets) {
      await dbRun(
        `INSERT OR REPLACE INTO settings (user_id, key, value, updated_at) VALUES (?, ?, ?, ?)`,
        [pickUser(s.userId), s.key, s.value, nowIso],
        newDb
      );
    }
    report.settings = sets.length;

    // 11. Sewing tables (if present)
    if (tables.has('sewing_workers')) {
      const workers = await readAllOld(oldDb, 'SELECT * FROM sewing_workers');
      for (const w of workers) {
        await dbRun('INSERT OR REPLACE INTO sewing_workers (id, user_id, name, phone, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [w.id, pickUser(w.userId), w.name, w.phone || null, w.note || null, w.createdAt || nowIso.slice(0, 10), nowIso], newDb);
      }
      report.sewing_workers = workers.length;
    }
    if (tables.has('sewing_parts')) {
      const parts = await readAllOld(oldDb, 'SELECT * FROM sewing_parts');
      for (const p of parts) {
        await dbRun('INSERT OR REPLACE INTO sewing_parts (id, user_id, name, unit_price, note, sort_order, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [p.id, pickUser(p.userId), p.name, p.unitPrice || 0, p.note || null, p.sortOrder || 0, nowIso], newDb);
      }
      report.sewing_parts = parts.length;
    }
    if (tables.has('sewing_addons')) {
      const addons = await readAllOld(oldDb, 'SELECT * FROM sewing_addons');
      for (const a of addons) {
        await dbRun('INSERT OR REPLACE INTO sewing_addons (id, user_id, name, unit_price, note, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
          [a.id, pickUser(a.userId), a.name, a.unitPrice || 0, a.note || null, nowIso], newDb);
      }
      report.sewing_addons = addons.length;
    }
    if (tables.has('sewing_batches')) {
      const batches = await readAllOld(oldDb, 'SELECT * FROM sewing_batches');
      for (const b of batches) {
        await dbRun('INSERT OR REPLACE INTO sewing_batches (id, user_id, name, status, note, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [b.id, pickUser(b.userId), b.name, b.status || 'active', b.note || null, b.createdAt || nowIso, nowIso], newDb);
      }
      report.sewing_batches = batches.length;
    }
    if (tables.has('sewing_records')) {
      const recs = await readAllOld(oldDb, 'SELECT * FROM sewing_records');
      for (const r of recs) {
        await dbRun('INSERT OR REPLACE INTO sewing_records (id, user_id, worker_id, batch_id, date, photos, total_amount, note, settle_status, settle_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [r.id, pickUser(r.userId), r.workerId, r.batchId || null, r.date, r.photos || '[]', r.totalAmount || 0, r.note || null, r.settleStatus || 'pending', r.settleDate || null, r.createdAt || nowIso, nowIso], newDb);
      }
      report.sewing_records = recs.length;
    }
    if (tables.has('sewing_record_lines')) {
      const lines = await readAllOld(oldDb, 'SELECT * FROM sewing_record_lines');
      for (const l of lines) {
        await dbRun('INSERT OR REPLACE INTO sewing_record_lines (id, record_id, user_id, part_id, quantity, part_unit_price, addon_ids, addon_total_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [l.id, l.recordId, pickUser(l.userId), l.partId, l.quantity || 1, l.partUnitPrice || 0, l.addonIds || '[]', l.addonTotalPrice || 0, l.lineTotal || 0], newDb);
      }
      report.sewing_record_lines = lines.length;
    }

    await dbRun('COMMIT', [], newDb);
    console.log('=== v1 -> v3 无损迁移完成 ===');
    console.table(report);
  } catch (err) {
    await dbRun('ROLLBACK', [], newDb).catch(() => {});
    console.error('迁移失败:', err);
    process.exitCode = 1;
  } finally {
    oldDb.close();
    newDb.close();
  }
}

main();
