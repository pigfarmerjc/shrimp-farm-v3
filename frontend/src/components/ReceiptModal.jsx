import React, { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import { formatCnDate, parseNoteMeta } from '../utils/aquaculture';

export default function ReceiptModal({ revenue, pondName, onClose }) {
  const [imgUrl, setImgUrl] = useState('');

  useEffect(() => {
    if (!revenue) return;
    const { cleanNote, meta } = parseNoteMeta(revenue.note);
    const rows = Array.isArray(meta?.calcRows) && meta.calcRows.length > 0
      ? meta.calcRows
      : [{ name: revenue.type || '成虾销售', weight: revenue.weight || 0, spec: revenue.spec || '--', unitPrice: revenue.unitPrice || 0 }];

    const canvas = document.createElement('canvas');
    const width = 720;
    const height = 430 + rows.length * 64;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#0284C7';
    ctx.fillRect(0, 0, width, 118);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('🦐 智慧虾塘 · 成虾过磅结算单', 36, 56);
    ctx.font = '20px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(`池塘：${pondName || '--'}   日期：${formatCnDate(revenue.date)}`, 36, 94);

    ctx.fillStyle = '#0F172A';
    ctx.font = '22px sans-serif';
    ctx.fillText(`买家：${revenue.buyer || '现场买家'}     付款：${meta?.paymentMethod || '转账/现金'}`, 36, 164);

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(36, 188);
    ctx.lineTo(width - 36, 188);
    ctx.stroke();

    let y = 232;
    rows.forEach((r) => {
      const sub = ((Number(r.weight) || 0) * (Number(r.unitPrice) || 0)).toFixed(2);
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(`${r.name || '规格'}`, 36, y);
      ctx.fillStyle = '#475569';
      ctx.font = '20px sans-serif';
      ctx.fillText(`${r.weight} 斤  ×  ¥${r.unitPrice}/斤  (${r.spec || '--'}头/斤)`, 36, y + 28);
      ctx.fillStyle = '#0D9488';
      ctx.font = 'bold 24px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`¥${sub}`, width - 36, y + 14);
      ctx.textAlign = 'left';
      y += 64;
    });

    ctx.beginPath();
    ctx.moveTo(36, y);
    ctx.lineTo(width - 36, y);
    ctx.stroke();

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText(`总重量：${revenue.weight || 0} 斤   均头：${revenue.spec || '--'} 头/斤`, 36, y + 48);

    ctx.fillStyle = '#0D9488';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(`应收合计：¥${Number(revenue.amount || 0).toFixed(2)}`, 36, y + 98);

    if (cleanNote) {
      ctx.fillStyle = '#64748B';
      ctx.font = '18px sans-serif';
      ctx.fillText(`备注：${cleanNote.slice(0, 36)}`, 36, y + 136);
    }

    setImgUrl(canvas.toDataURL('image/png'));
  }, [revenue, pondName]);

  if (!revenue) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = imgUrl;
    a.download = `对账单-${pondName || '虾塘'}-${revenue.date}.png`;
    a.click();
  };

  const handleShare = async () => {
    try {
      const res = await fetch(imgUrl);
      const blob = await res.blob();
      const file = new File([blob], `对账单-${revenue.date}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: '成虾过磅结算单' });
      } else {
        handleDownload();
      }
    } catch {
      handleDownload();
    }
  };

  return (
    <div className="sheet-mask" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet">
        <div className="sheet-head">
          <strong>成虾结算对账单（可直接转发微信）</strong>
          <button type="button" className="btn btn-sm" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="sheet-body">
          {imgUrl && <img src={imgUrl} alt="结算对账单" style={{ width: '100%', borderRadius: 12, border: '1px solid var(--border-subtle)' }} />}
          <div className="grid-2">
            <button type="button" className="btn" onClick={handleDownload}><Download size={15} /> 保存图片</button>
            <button type="button" className="btn btn-brand" onClick={handleShare}><Share2 size={15} /> 转发对账</button>
          </div>
        </div>
      </div>
    </div>
  );
}
