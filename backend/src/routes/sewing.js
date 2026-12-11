import express from 'express';
import { randomUUID } from 'crypto';
import { dbAll, dbRun } from '../db.js';
import { authenticateToken } from '../middleware/auth.js';

const router = express.Router();
const uid = (prefix, existing) => String(existing || '').trim() || `${prefix}-${randomUUID()}`;

// ── Workers (工人) ─────────────────────────────────────────────────────────────
router.get('/sewing/workers', authenticateToken, async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM sewing_workers WHERE user_id = ? ORDER BY created_at ASC', [req.user.id]);
    res.json(rows.map((r) => ({ id: r.id, name: r.name, phone: r.phone, note: r.note, createdAt: r.created_at })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/sewing/workers', authenticateToken, async (req, res) => {
  try {
    const { id, name, phone, note } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: '工人姓名不能为空。' });
    const wId = uid('sw-worker', id);
    const now = new Date().toISOString();
    await dbRun(
      `INSERT INTO sewing_workers (id, user_id, name, phone, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, phone=excluded.phone, note=excluded.note, updated_at=excluded.updated_at
       WHERE sewing_workers.user_id = excluded.user_id`,
      [wId, req.user.id, name.trim(), phone || null, note || null, now.slice(0, 10), now]
    );
    res.json({ message: '工人信息已保存', id: wId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/sewing/workers/:id', authenticateToken, async (req, res) => {
  try {
    const r = await dbRun('DELETE FROM sewing_workers WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ changes: r.changes });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Parts (做工部位) ──────────────────────────────────────────────────────────
router.get('/sewing/parts', authenticateToken, async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM sewing_parts WHERE user_id = ? ORDER BY sort_order ASC, rowid ASC', [req.user.id]);
    res.json(rows.map((r) => ({ id: r.id, name: r.name, unitPrice: r.unit_price, note: r.note, sortOrder: r.sort_order })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/sewing/parts', authenticateToken, async (req, res) => {
  try {
    const { id, name, unitPrice, note, sortOrder } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: '部位名称不能为空。' });
    const pId = uid('sw-part', id);
    const now = new Date().toISOString();
    await dbRun(
      `INSERT INTO sewing_parts (id, user_id, name, unit_price, note, sort_order, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, unit_price=excluded.unit_price, note=excluded.note, sort_order=excluded.sort_order, updated_at=excluded.updated_at
       WHERE sewing_parts.user_id = excluded.user_id`,
      [pId, req.user.id, name.trim(), Number(unitPrice) || 0, note || null, sortOrder || 0, now]
    );
    res.json({ message: '做工部位已保存', id: pId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/sewing/parts/:id', authenticateToken, async (req, res) => {
  try {
    const r = await dbRun('DELETE FROM sewing_parts WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ changes: r.changes });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Addons (附加项) ───────────────────────────────────────────────────────────
router.get('/sewing/addons', authenticateToken, async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM sewing_addons WHERE user_id = ? ORDER BY rowid ASC', [req.user.id]);
    res.json(rows.map((r) => ({ id: r.id, name: r.name, unitPrice: r.unit_price, note: r.note })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/sewing/addons', authenticateToken, async (req, res) => {
  try {
    const { id, name, unitPrice, note } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: '附加项名称不能为空。' });
    const aId = uid('sw-addon', id);
    const now = new Date().toISOString();
    await dbRun(
      `INSERT INTO sewing_addons (id, user_id, name, unit_price, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, unit_price=excluded.unit_price, note=excluded.note, updated_at=excluded.updated_at
       WHERE sewing_addons.user_id = excluded.user_id`,
      [aId, req.user.id, name.trim(), Number(unitPrice) || 0, note || null, now]
    );
    res.json({ message: '附加项已保存', id: aId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/sewing/addons/:id', authenticateToken, async (req, res) => {
  try {
    const r = await dbRun('DELETE FROM sewing_addons WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ changes: r.changes });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Batches (款式批次) ────────────────────────────────────────────────────────
router.get('/sewing/batches', authenticateToken, async (req, res) => {
  try {
    const rows = await dbAll('SELECT * FROM sewing_batches WHERE user_id = ? ORDER BY created_at DESC', [req.user.id]);
    res.json(rows.map((r) => ({ id: r.id, name: r.name, status: r.status, note: r.note, createdAt: r.created_at })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/sewing/batches', authenticateToken, async (req, res) => {
  try {
    const { id, name, status, note } = req.body;
    if (!name?.trim()) return res.status(400).json({ error: '款式批次名称不能为空。' });
    const bId = uid('sw-batch', id);
    const now = new Date().toISOString();
    await dbRun(
      `INSERT INTO sewing_batches (id, user_id, name, status, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET name=excluded.name, status=excluded.status, note=excluded.note, updated_at=excluded.updated_at
       WHERE sewing_batches.user_id = excluded.user_id`,
      [bId, req.user.id, name.trim(), status || 'active', note || null, now, now]
    );
    res.json({ message: '款式批次已保存', id: bId });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/sewing/batches/:id', authenticateToken, async (req, res) => {
  try {
    const r = await dbRun('DELETE FROM sewing_batches WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    res.json({ changes: r.changes });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// ── Records & Settlement (计件流水与结算) ───────────────────────────────────────
router.get('/sewing/records', authenticateToken, async (req, res) => {
  try {
    const recs = await dbAll('SELECT * FROM sewing_records WHERE user_id = ? ORDER BY date DESC, created_at DESC', [req.user.id]);
    if (recs.length === 0) return res.json([]);
    const ids = recs.map((r) => r.id);
    const lines = await dbAll(`SELECT * FROM sewing_record_lines WHERE record_id IN (${ids.map(() => '?').join(',')})`, ids);
    const byRec = lines.reduce((acc, l) => {
      (acc[l.record_id] = acc[l.record_id] || []).push({
        id: l.id, partId: l.part_id, quantity: l.quantity, partUnitPrice: l.part_unit_price,
        addonIds: l.addon_ids, addonTotalPrice: l.addon_total_price, lineTotal: l.line_total
      });
      return acc;
    }, {});
    res.json(recs.map((r) => ({
      id: r.id, workerId: r.worker_id, batchId: r.batch_id, date: r.date,
      photos: r.photos, totalAmount: r.total_amount, note: r.note,
      settleStatus: r.settle_status, settleDate: r.settle_date, lines: byRec[r.id] || []
    })));
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.post('/sewing/records', authenticateToken, async (req, res) => {
  const { id, workerId, batchId, date, photos, totalAmount, note, lines } = req.body;
  if (!workerId || !date || !Array.isArray(lines) || lines.length === 0) {
    return res.status(400).json({ error: '工人、日期与做工明细不能为空。' });
  }
  const rId = uid('sw-record', id);
  const now = new Date().toISOString();
  try {
    await dbRun('BEGIN TRANSACTION');
    await dbRun(
      `INSERT INTO sewing_records (id, user_id, worker_id, batch_id, date, photos, total_amount, note, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET worker_id=excluded.worker_id, batch_id=excluded.batch_id, date=excluded.date, photos=excluded.photos, total_amount=excluded.total_amount, note=excluded.note, updated_at=excluded.updated_at
       WHERE sewing_records.user_id = excluded.user_id`,
      [rId, req.user.id, workerId, batchId || null, date, typeof photos === 'string' ? photos : JSON.stringify(photos || []), Number(totalAmount) || 0, note || null, now, now]
    );
    await dbRun('DELETE FROM sewing_record_lines WHERE record_id = ?', [rId]);
    for (const l of lines) {
      await dbRun(
        `INSERT INTO sewing_record_lines (id, record_id, user_id, part_id, quantity, part_unit_price, addon_ids, addon_total_price, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [uid('sw-line', l.id), rId, req.user.id, l.partId, Number(l.quantity) || 1, Number(l.partUnitPrice) || 0, typeof l.addonIds === 'string' ? l.addonIds : JSON.stringify(l.addonIds || []), Number(l.addonTotalPrice) || 0, Number(l.lineTotal) || 0]
      );
    }
    await dbRun('COMMIT');
    res.json({ message: '记账已保存', id: rId });
  } catch (err) {
    await dbRun('ROLLBACK').catch(() => {});
    res.status(500).json({ error: err.message });
  }
});

router.post('/sewing/settle', authenticateToken, async (req, res) => {
  try {
    const ids = req.body?.recordIds;
    if (!Array.isArray(ids) || ids.length === 0) return res.status(400).json({ error: '请选择结算记录。' });
    const now = new Date().toISOString();
    const r = await dbRun(
      `UPDATE sewing_records SET settle_status='settled', settle_date=?, updated_at=? WHERE id IN (${ids.map(() => '?').join(',')}) AND user_id=?`,
      [now.slice(0, 10), now, ...ids, req.user.id]
    );
    res.json({ message: '结算成功', changes: r.changes });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

router.delete('/sewing/records/:id', authenticateToken, async (req, res) => {
  try {
    await dbRun('BEGIN TRANSACTION');
    await dbRun('DELETE FROM sewing_record_lines WHERE record_id = ?', [req.params.id]);
    const r = await dbRun('DELETE FROM sewing_records WHERE id = ? AND user_id = ?', [req.params.id, req.user.id]);
    await dbRun('COMMIT');
    res.json({ changes: r.changes });
  } catch (err) {
    await dbRun('ROLLBACK').catch(() => {});
    res.status(500).json({ error: err.message });
  }
});

export default router;
