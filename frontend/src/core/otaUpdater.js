import { isNativeApp } from './nativeBridge';
import { getServerUrl } from './serverDiscovery';

export const CURRENT_WEB_VERSION = '3.0.0';
export const CURRENT_NATIVE_VERSION = '3.0.0';

function compareSemver(a, b) {
  const pa = String(a || '0').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((pa[i] || 0) > (pb[i] || 0)) return 1;
    if ((pa[i] || 0) < (pb[i] || 0)) return -1;
  }
  return 0;
}

export async function markAppBundleReady() {
  if (!isNativeApp()) return;
  try {
    const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
    await CapacitorUpdater.notifyAppReady();
  } catch {}
}

export async function checkRemoteUpdate() {
  const base = getServerUrl();
  const res = await fetch(`${base}/api/app/version`, { signal: AbortSignal.timeout(4500) });
  if (!res.ok) throw new Error('版本检测请求失败');
  const manifest = await res.json();

  const needsNativeApk = compareSemver(manifest.minNativeVersion, CURRENT_NATIVE_VERSION) > 0 && Boolean(manifest.apkUrl);
  const hasWebOta = compareSemver(manifest.webVersion, CURRENT_WEB_VERSION) > 0 && Boolean(manifest.webBundleUrl);

  return {
    manifest,
    needsNativeApk,
    hasWebOta,
    fullApkUrl: manifest.apkUrl?.startsWith('http') ? manifest.apkUrl : `${base}${manifest.apkUrl || ''}`,
    fullBundleUrl: manifest.webBundleUrl?.startsWith('http') ? manifest.webBundleUrl : `${base}${manifest.webBundleUrl || ''}`
  };
}

export async function applyWebOtaUpdate(manifest, fullBundleUrl) {
  if (!isNativeApp()) {
    window.location.reload();
    return { applied: true, mode: 'web' };
  }
  const { CapacitorUpdater } = await import('@capgo/capacitor-updater');
  const bundle = await CapacitorUpdater.download({
    url: fullBundleUrl,
    version: manifest.webVersion
  });
  await CapacitorUpdater.set(bundle);
  return { applied: true, mode: 'native-ota', version: manifest.webVersion };
}
