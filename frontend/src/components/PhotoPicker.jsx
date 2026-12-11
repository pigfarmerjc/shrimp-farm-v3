import React, { useEffect, useState } from 'react';
import { Camera, Image as ImageIcon, X } from 'lucide-react';
import { resolveMediaUrl } from '../core/apiClient';
import { saveLocalPhotoBlob } from '../core/localDb';
import { capturePhotoDataUrl, compressImageToWebpBlob, isNativeApp } from '../core/nativeBridge';

export default function PhotoPicker({ scopeKey, value, onChange, label = '拍照凭证（自动转 WebP 省流量）' }) {
  const [preview, setPreview] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!value) {
      setPreview('');
      return;
    }
    resolveMediaUrl(scopeKey, value).then((u) => {
      if (alive) setPreview(u);
    });
    return () => { alive = false; };
  }, [scopeKey, value]);

  const processInput = async (src) => {
    setBusy(true);
    try {
      const blob = await compressImageToWebpBlob(src);
      const localId = `local://webp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const previewUrl = await saveLocalPhotoBlob(scopeKey, localId, blob);
      setPreview(previewUrl);
      onChange(localId);
    } finally {
      setBusy(false);
    }
  };

  const handleNative = async (source) => {
    try {
      const dataUrl = await capturePhotoDataUrl(source);
      if (dataUrl) await processInput(dataUrl);
    } catch {}
  };

  const handleWeb = (e) => {
    const file = e.target.files?.[0];
    if (file) processInput(file);
  };

  return (
    <div style={{ padding: 12, borderRadius: 12, border: '1px dashed var(--border-subtle)', background: 'var(--bg-muted)' }}>
      <div className="field-label" style={{ marginBottom: 8 }}>
        <span>{label}</span>
        {busy && <span className="muted">WebP 压缩中...</span>}
      </div>

      {preview ? (
        <div style={{ position: 'relative', width: 92, height: 92, borderRadius: 10, overflow: 'hidden', border: '1px solid var(--border-subtle)' }}>
          <img src={preview} alt="凭证" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          <button
            type="button"
            onClick={() => { onChange(''); setPreview(''); }}
            style={{ position: 'absolute', top: 4, right: 4, width: 22, height: 22, borderRadius: '50%', border: 'none', background: 'rgba(220,38,38,0.9)', color: '#fff', display: 'grid', placeItems: 'center', cursor: 'pointer' }}
          >
            <X size={13} />
          </button>
        </div>
      ) : isNativeApp() ? (
        <div className="grid-2">
          <button type="button" className="btn btn-sm" onClick={() => handleNative('CAMERA')} disabled={busy}>
            <Camera size={15} color="var(--brand)" /> 拍照
          </button>
          <button type="button" className="btn btn-sm" onClick={() => handleNative('PHOTOS')} disabled={busy}>
            <ImageIcon size={15} color="var(--success)" /> 相册
          </button>
        </div>
      ) : (
        <div className="grid-2">
          <label className="btn btn-sm" style={{ margin: 0 }}>
            <Camera size={15} color="var(--brand)" /> 拍照
            <input type="file" accept="image/*" capture="environment" onChange={handleWeb} style={{ display: 'none' }} disabled={busy} />
          </label>
          <label className="btn btn-sm" style={{ margin: 0 }}>
            <ImageIcon size={15} color="var(--success)" /> 相册
            <input type="file" accept="image/*" onChange={handleWeb} style={{ display: 'none' }} disabled={busy} />
          </label>
        </div>
      )}
    </div>
  );
}
