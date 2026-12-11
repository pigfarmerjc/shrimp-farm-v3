import { apiFetch, uploadPhotoBinary } from './apiClient';
import {
  EMPTY_DATASET,
  enqueueOutbox,
  getLocalPhotoBlob,
  listOutbox,
  loadLocalDataset,
  removeLocalPhotoBlob,
  removeOutboxItems,
  saveLocalDataset
} from './localDb';

const ENTITY_TO_LIST_KEY = {
  pond: 'ponds',
  cropCycle: 'cropCycles',
  feed: 'feedLogs',
  cost: 'costs',
  revenue: 'revenues',
  medication: 'medicationLogs',
  sampling: 'samplings',
  historical: 'historicalRecords'
};

function mergeRows(existing = [], incoming = []) {
  const map = new Map(existing.map((r) => [r.id, r]));
  for (const row of incoming) {
    if (row.deletedAt) {
      map.delete(row.id);
    } else {
      map.set(row.id, { ...row, _pending: false });
    }
  }
  return Array.from(map.values());
}

function applyOptimisticMutation(dataset, mutation) {
  const next = { ...dataset };
  const { entity, op, data } = mutation;
  if (entity === 'setting') {
    next.settings = { ...(next.settings || {}), [data.key]: data.value };
    return next;
  }
  if (op === 'archive_cycle') {
    next.ponds = (next.ponds || []).map((p) => (p.id === data.pondId ? { ...p, status: 'empty', currentStage: '已清塘归档', _pending: true } : p));
    next.cropCycles = (next.cropCycles || []).map((c) => (c.id === data.cycleId ? { ...c, status: 'archived', closedDate: data.closedDate, _pending: true } : c));
    return next;
  }

  const key = ENTITY_TO_LIST_KEY[entity];
  if (!key) return next;
  const list = [...(next[key] || [])];
  if (op === 'delete') {
    next[key] = list.filter((item) => item.id !== data.id);
    if (entity === 'pond') {
      ['cropCycles', 'feedLogs', 'costs', 'revenues', 'medicationLogs', 'samplings'].forEach((sub) => {
        next[sub] = (next[sub] || []).filter((item) => item.pondId !== data.id);
      });
    }
  } else {
    const item = { ...data, _pending: true };
    const idx = list.findIndex((x) => x.id === item.id);
    if (idx >= 0) list[idx] = item;
    else list.unshift(item);
    next[key] = list;
  }
  return next;
}

export async function loadInitialLocal(scopeKey) {
  const dataset = await loadLocalDataset(scopeKey);
  const outbox = await listOutbox(scopeKey);
  return { dataset, pendingCount: outbox.length };
}

export async function mutateOptimistic(scopeKey, currentDataset, mutationsInput) {
  const list = Array.isArray(mutationsInput) ? mutationsInput : [mutationsInput];
  let nextDataset = currentDataset || { ...EMPTY_DATASET };

  for (const raw of list) {
    const mutation = {
      mutationId: `mut-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      createdAt: Date.now(),
      op: raw.op || 'upsert',
      entity: raw.entity,
      data: raw.data,
      photoCategory: raw.photoCategory || 'general'
    };
    nextDataset = applyOptimisticMutation(nextDataset, mutation);
    await enqueueOutbox(scopeKey, mutation);
  }

  await saveLocalDataset(scopeKey, nextDataset);
  const outbox = await listOutbox(scopeKey);
  return { dataset: nextDataset, pendingCount: outbox.length };
}

export async function syncWithServer(scopeKey) {
  const outbox = await listOutbox(scopeKey);
  const prepared = [];
  const uploadedPhotos = [];

  // 1. Upload pending local WebP blobs first
  for (const m of outbox) {
    const copy = { ...m, data: m.data ? { ...m.data } : {} };
    if (copy.data.photoUrl && String(copy.data.photoUrl).startsWith('local://')) {
      const blob = await getLocalPhotoBlob(scopeKey, copy.data.photoUrl);
      if (blob) {
        const remoteUrl = await uploadPhotoBinary(blob, copy.photoCategory || 'general');
        uploadedPhotos.push({ localId: copy.data.photoUrl, remoteUrl, entity: copy.entity, id: copy.data.id });
        copy.data.photoUrl = remoteUrl;
      }
    }
    prepared.push({ mutationId: copy.mutationId, entity: copy.entity, op: copy.op, data: copy.data });
  }

  // 2. Batch push outbox mutations idempotently
  let pushed = 0;
  if (prepared.length > 0) {
    const res = await apiFetch('/sync/batch', {
      method: 'POST',
      body: JSON.stringify({ mutations: prepared })
    });
    pushed = res.applied || 0;
    await removeOutboxItems(scopeKey, prepared.map((x) => x.mutationId));
    for (const p of uploadedPhotos) {
      await removeLocalPhotoBlob(scopeKey, p.localId);
    }
  }

  // 3. Pull incremental delta (or full if first sync)
  let dataset = await loadLocalDataset(scopeKey);
  const since = dataset.lastSyncAt || '';
  const pullUrl = since ? `/sync?since=${encodeURIComponent(since)}` : '/sync';
  const delta = await apiFetch(pullUrl);

  if (!delta.incremental) {
    dataset = {
      ponds: delta.ponds || [],
      cropCycles: delta.cropCycles || [],
      feedLogs: delta.feedLogs || [],
      costs: delta.costs || [],
      revenues: delta.revenues || [],
      medicationLogs: delta.medicationLogs || [],
      samplings: delta.samplings || [],
      historicalRecords: delta.historicalRecords || [],
      settings: delta.settings || {},
      lastSyncAt: delta.serverTime
    };
  } else {
    dataset = {
      ponds: mergeRows(dataset.ponds, delta.ponds),
      cropCycles: mergeRows(dataset.cropCycles, delta.cropCycles),
      feedLogs: mergeRows(dataset.feedLogs, delta.feedLogs),
      costs: mergeRows(dataset.costs, delta.costs),
      revenues: mergeRows(dataset.revenues, delta.revenues),
      medicationLogs: mergeRows(dataset.medicationLogs, delta.medicationLogs),
      samplings: mergeRows(dataset.samplings, delta.samplings),
      historicalRecords: mergeRows(dataset.historicalRecords, delta.historicalRecords),
      settings: { ...(dataset.settings || {}), ...(delta.settings || {}) },
      lastSyncAt: delta.serverTime
    };
  }

  await saveLocalDataset(scopeKey, dataset);
  const remaining = (await listOutbox(scopeKey)).length;
  return { dataset, pushed, pendingCount: remaining };
}
