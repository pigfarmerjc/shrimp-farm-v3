import { Capacitor } from '@capacitor/core';

export function isNativeApp() {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function triggerHaptic(type = 'LIGHT') {
  if (!isNativeApp()) return;
  try {
    const { Haptics, ImpactStyle } = await import('@capacitor/haptics');
    await Haptics.impact({ style: type === 'MEDIUM' ? ImpactStyle.Medium : ImpactStyle.Light });
  } catch {}
}

export async function setupNativeShell(onBackPress) {
  if (!isNativeApp()) return () => {};
  const cleanups = [];
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
    await StatusBar.setBackgroundColor({ color: '#F4F7FA' }).catch(() => {});
  } catch {}

  try {
    const { App } = await import('@capacitor/app');
    const handle = await App.addListener('backButton', () => {
      if (onBackPress) onBackPress();
    });
    cleanups.push(() => handle.remove());
  } catch {}

  return () => cleanups.forEach((fn) => fn());
}

export async function syncStatusBarTheme(theme) {
  if (!isNativeApp()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    if (theme === 'night') {
      await StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
      await StatusBar.setBackgroundColor({ color: '#0B1220' }).catch(() => {});
    } else {
      await StatusBar.setStyle({ style: Style.Light }).catch(() => {});
      await StatusBar.setBackgroundColor({ color: '#F4F7FA' }).catch(() => {});
    }
  } catch {}
}

export async function capturePhotoDataUrl(source = 'CAMERA') {
  if (!isNativeApp()) return null;
  const { Camera, CameraResultType, CameraSource } = await import('@capacitor/camera');
  const pic = await Camera.getPhoto({
    quality: 80,
    width: 1000,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: source === 'PHOTOS' ? CameraSource.Photos : CameraSource.Camera
  });
  return pic?.dataUrl || null;
}

export function compressImageToWebpBlob(dataUrlOrFile) {
  return new Promise((resolve, reject) => {
    const loadImg = (src) => {
      const img = new Image();
      img.onload = () => {
        const MAX = 900;
        let { width, height } = img;
        if (width > height && width > MAX) {
          height = Math.round((height * MAX) / width);
          width = MAX;
        } else if (height >= width && height > MAX) {
          width = Math.round((width * MAX) / height);
          height = MAX;
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob) return resolve(blob);
            canvas.toBlob((jpgBlob) => resolve(jpgBlob), 'image/jpeg', 0.72);
          },
          'image/webp',
          0.72
        );
      };
      img.onerror = () => reject(new Error('图片解码失败'));
      img.src = src;
    };

    if (typeof dataUrlOrFile === 'string') {
      loadImg(dataUrlOrFile);
    } else {
      const reader = new FileReader();
      reader.onload = () => loadImg(reader.result);
      reader.onerror = () => reject(new Error('文件读取失败'));
      reader.readAsDataURL(dataUrlOrFile);
    }
  });
}

export async function watchNetwork(onChange) {
  if (isNativeApp()) {
    try {
      const { Network } = await import('@capacitor/network');
      const st = await Network.getStatus();
      onChange(Boolean(st.connected));
      const h = await Network.addListener('networkStatusChange', (next) => onChange(Boolean(next.connected)));
      return () => h.remove();
    } catch {}
  }
  const up = () => onChange(true);
  const down = () => onChange(false);
  onChange(typeof navigator !== 'undefined' ? navigator.onLine : true);
  window.addEventListener('online', up);
  window.addEventListener('offline', down);
  return () => {
    window.removeEventListener('online', up);
    window.removeEventListener('offline', down);
  };
}
