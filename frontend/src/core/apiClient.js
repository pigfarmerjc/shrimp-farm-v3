import { isNativeApp } from './nativeBridge';
import { getLocalPhotoUrl } from './localDb';
import { getServerUrl, tryBootstrapFallback } from './serverDiscovery';

const ACCESS_KEY = 'shrimp_v3_access_token';
const REFRESH_KEY = 'shrimp_v3_refresh_token';
const USER_KEY = 'shrimp_v3_user';
const SESSION_ID_KEY = 'shrimp_v3_session_id';

let consecutiveNetFailures = 0;
let refreshPromise = null;

export function getAuthSession() {
  try {
    const accessToken = localStorage.getItem(ACCESS_KEY);
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    const user = JSON.parse(localStorage.getItem(USER_KEY) || 'null');
    const sessionId = localStorage.getItem(SESSION_ID_KEY);
    if (!user || (!accessToken && !refreshToken)) return null;
    return { accessToken, refreshToken, user, sessionId };
  } catch {
    return null;
  }
}

function saveTokens({ accessToken, refreshToken, user, sessionId }) {
  if (accessToken) localStorage.setItem(ACCESS_KEY, accessToken);
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken);
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  if (sessionId) localStorage.setItem(SESSION_ID_KEY, sessionId);
}

export function clearAuthSession() {
  localStorage.removeItem(ACCESS_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(SESSION_ID_KEY);
}

export function getDeviceName() {
  if (isNativeApp()) return 'Android 手机端';
  return /Mobile|Android|iPhone/i.test(navigator.userAgent || '') ? '手机浏览器' : '电脑浏览器';
}

export async function refreshAccessToken() {
  if (refreshPromise) return refreshPromise;
  const refreshToken = localStorage.getItem(REFRESH_KEY);
  if (!refreshToken) throw new Error('会话已失效，请重新登录');

  refreshPromise = (async () => {
    const res = await fetch(`${getServerUrl()}/api/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
      signal: AbortSignal.timeout(6000)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.accessToken) {
      clearAuthSession();
      const err = new Error(data.error || '登录会话已失效，请重新登录');
      err.authExpired = true;
      throw err;
    }
    saveTokens(data);
    return data.accessToken;
  })();

  try {
    return await refreshPromise;
  } finally {
    refreshPromise = null;
  }
}

export async function apiFetch(path, options = {}, timeoutMs = 8000, allowRetry = true) {
  const token = localStorage.getItem(ACCESS_KEY);
  const isForm = options.body instanceof FormData;
  const headers = {
    ...(isForm ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  let res;
  try {
    res = await fetch(`${getServerUrl()}/api${path}`, {
      ...options,
      headers,
      signal: AbortSignal.timeout(timeoutMs)
    });
    consecutiveNetFailures = 0;
  } catch (err) {
    consecutiveNetFailures += 1;
    if (consecutiveNetFailures >= 3) {
      const switched = await tryBootstrapFallback();
      if (switched && allowRetry) {
        consecutiveNetFailures = 0;
        return apiFetch(path, options, timeoutMs, false);
      }
    }
    throw err;
  }

  if (res.status === 401 && allowRetry && localStorage.getItem(REFRESH_KEY)) {
    await refreshAccessToken();
    return apiFetch(path, options, timeoutMs, false);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `请求失败 (${res.status})`);
    err.status = res.status;
    if (res.status === 401 || res.status === 403) err.authExpired = true;
    throw err;
  }
  return data;
}

export async function uploadPhotoBinary(blob, category = 'general') {
  const form = new FormData();
  form.append('category', category);
  const ext = blob.type?.includes('webp') ? 'webp' : 'jpg';
  form.append('file', blob, `photo.${ext}`);
  const res = await apiFetch('/upload', { method: 'POST', body: form }, 12000);
  return res.url;
}

export async function resolveMediaUrl(scopeKey, rawUrl) {
  if (!rawUrl) return '';
  if (rawUrl.startsWith('data:image/') || rawUrl.startsWith('blob:')) return rawUrl;
  if (rawUrl.startsWith('local://')) return getLocalPhotoUrl(scopeKey, rawUrl);
  if (rawUrl.startsWith('/uploads/')) return `${getServerUrl()}${rawUrl}`;
  return rawUrl;
}

export const authApi = {
  testHealth: async (url) => {
    const base = String(url || getServerUrl()).replace(/\/+$/, '');
    const res = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(3500) });
    if (!res.ok) throw new Error('服务器响应异常');
    return res.json();
  },
  login: async (username, password) => {
    const data = await apiFetch('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, deviceName: getDeviceName(), platform: isNativeApp() ? 'android' : 'web' })
    }, 8000, false);
    saveTokens(data);
    return data;
  },
  register: async (username, password, displayName, regKey) => {
    const data = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, password, displayName, regKey, deviceName: getDeviceName(), platform: isNativeApp() ? 'android' : 'web' })
    }, 8000, false);
    saveTokens(data);
    return data;
  },
  logout: async () => {
    try { await apiFetch('/auth/logout', { method: 'POST', body: '{}' }, 3000, false); } catch {}
    clearAuthSession();
  },
  listSessions: () => apiFetch('/auth/sessions'),
  revokeSession: (id) => apiFetch(`/auth/sessions/${id}`, { method: 'DELETE' }),
  fetchWeather: (lat, lon) => apiFetch(`/weather?lat=${lat}&lon=${lon}`),
  searchLiterature: (q) => apiFetch(`/literature/search?q=${encodeURIComponent(q)}`).catch(() => [])
};

export const sewingApi = {
  getWorkers: () => apiFetch('/sewing/workers'),
  saveWorker: (w) => apiFetch('/sewing/workers', { method: 'POST', body: JSON.stringify(w) }),
  deleteWorker: (id) => apiFetch(`/sewing/workers/${id}`, { method: 'DELETE' }),
  getParts: () => apiFetch('/sewing/parts'),
  savePart: (p) => apiFetch('/sewing/parts', { method: 'POST', body: JSON.stringify(p) }),
  deletePart: (id) => apiFetch(`/sewing/parts/${id}`, { method: 'DELETE' }),
  getAddons: () => apiFetch('/sewing/addons'),
  saveAddon: (a) => apiFetch('/sewing/addons', { method: 'POST', body: JSON.stringify(a) }),
  deleteAddon: (id) => apiFetch(`/sewing/addons/${id}`, { method: 'DELETE' }),
  getBatches: () => apiFetch('/sewing/batches'),
  saveBatch: (b) => apiFetch('/sewing/batches', { method: 'POST', body: JSON.stringify(b) }),
  deleteBatch: (id) => apiFetch(`/sewing/batches/${id}`, { method: 'DELETE' }),
  getRecords: () => apiFetch('/sewing/records'),
  saveRecord: (r) => apiFetch('/sewing/records', { method: 'POST', body: JSON.stringify(r) }),
  deleteRecord: (id) => apiFetch(`/sewing/records/${id}`, { method: 'DELETE' }),
  settleRecords: (recordIds) => apiFetch('/sewing/settle', { method: 'POST', body: JSON.stringify({ recordIds }) })
};
