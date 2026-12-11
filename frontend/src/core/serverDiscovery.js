import { isNativeApp } from './nativeBridge';

const SERVER_KEY = 'shrimp_v3_server_url';
const BOOTSTRAP_KEY = 'shrimp_v3_bootstrap_url';

export function normalizeUrl(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

export function getDefaultServerUrl() {
  if (typeof window === 'undefined') return 'https://43.108.59.112/v3';
  const envUrl = import.meta.env?.VITE_API_BASE_URL;
  if (envUrl) return normalizeUrl(envUrl);
  if (isNativeApp()) return 'https://43.108.59.112/v3';
  const { protocol, hostname, port, origin, pathname } = window.location;
  if (port === '3000' || port === '5173') return `${protocol}//${hostname}:5000`;
  if (pathname === '/v3' || pathname.startsWith('/v3/')) return `${origin}/v3`;
  return origin;
}

export function getServerUrl() {
  const custom = localStorage.getItem(SERVER_KEY);
  return custom ? normalizeUrl(custom) : getDefaultServerUrl();
}

export function setServerUrl(url) {
  const clean = normalizeUrl(url);
  if (!clean) localStorage.removeItem(SERVER_KEY);
  else localStorage.setItem(SERVER_KEY, clean);
}

export function getBootstrapUrl() {
  return localStorage.getItem(BOOTSTRAP_KEY) || '';
}

export function setBootstrapUrl(url) {
  const clean = String(url || '').trim();
  if (!clean) localStorage.removeItem(BOOTSTRAP_KEY);
  else localStorage.setItem(BOOTSTRAP_KEY, clean);
}

export function exportServerProfileToken() {
  const payload = {
    primary: getServerUrl(),
    bootstrap: getBootstrapUrl()
  };
  return `shrimp-server://${btoa(unescape(encodeURIComponent(JSON.stringify(payload))))}`;
}

export function importServerProfileToken(raw) {
  const txt = String(raw || '').trim();
  if (txt.startsWith('shrimp-server://')) {
    const jsonStr = decodeURIComponent(escape(atob(txt.slice('shrimp-server://'.length))));
    const parsed = JSON.parse(jsonStr);
    if (parsed.primary) setServerUrl(parsed.primary);
    if (parsed.bootstrap !== undefined) setBootstrapUrl(parsed.bootstrap);
    return parsed;
  }
  if (/^https?:\/\//i.test(txt)) {
    setServerUrl(txt);
    return { primary: normalizeUrl(txt) };
  }
  throw new Error('无效的服务器配置串，请输入 http(s):// 地址或 shrimp-server:// 配置码。');
}

export async function tryBootstrapFallback() {
  const url = getBootstrapUrl();
  if (!url) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return null;
    const data = await r.json();
    const candidate = normalizeUrl(data.primary || data.fallback || '');
    if (candidate && candidate !== getServerUrl()) {
      setServerUrl(candidate);
      return candidate;
    }
  } catch {}
  return null;
}
