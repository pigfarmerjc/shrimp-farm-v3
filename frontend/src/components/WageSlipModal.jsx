import React, { useEffect, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';

const fmt = (n) => Number(n || 0).toFixed(2);

export default function WageSlipModal({ slip, onClose }) {
  const [imgUrl, setImgUrl] = useState('');

  useEffect(() => {
    if (!slip) return;
    const rows = slip.items || [];
    const canvas = document.createElement('canvas');
    const width = 720;
    const maxRows = Math.min(rows.length, 16);
    const height = 390 + maxRows * 46 + (rows.length > 16 ? 34 : 0);
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#E11D48';
    ctx.fillRect(0, 0, width, 114);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 28px sans-serif';
    ctx.fillText('✂️ 缝纫计件 · 工资结算对账单', 36, 54);
    ctx.font = '19px sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.fillText(`工人：${slip.workerName}   生成日期：${new Date().toISOString().slice(0, 10)}`, 36, 90);

    ctx.fillStyle = '#0F172A';
    ctx.font = '20px sans-serif';
    ctx.fillText(`统计笔数：${rows.length} 笔   总件数：${slip.totalPieces} 件`, 36, 158);

    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(36, 180);
    ctx.lineTo(width - 36, 180);
    ctx.stroke();

    let y = 220;
    rows.slice(0, 16).forEach((r) => {
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(`${r.date} · ${r.summary}`.slice(0, 30), 36, y);
      ctx.fillStyle = r.settled ? '#0D9488' : '#E11D48';
      ctx.font = 'bold 20px sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(`${r.settled ? '已结' : '待结'} ¥${fmt(r.amount)}`, width - 36, y);
      ctx.textAlign = 'left';
      y += 46;
    });

    if (rows.length > 16) {
      ctx.fillStyle = '#64748B';
      ctx.font = '17px sans-serif';
      ctx.fillText(`... 其余 ${rows.length - 16} 笔明细省略`, 36, y);
      y += 34;
    }

    ctx.beginPath();
    ctx.moveTo(36, y);
    ctx.lineTo(width - 36, y);
    ctx.stroke();

    ctx.fillStyle = '#E11D48';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText(`待结工资：¥${fmt(slip.pendingAmount)}`, 36, y + 52);

    ctx.fillStyle = '#475569';
    ctx.font = '20px sans-serif';
    ctx.fillText(`已结工资：¥${fmt(slip.settledAmount)}    累计总额：¥${fmt(slip.totalAmount)}`, 36, y + 92);

    setImgUrl(canvas.toDataURL('image/png'));
  }, [slip]);

  if (!slip) return null;

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = imgUrl;
    a.download = `缝纫工资单-${slip.workerName}-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
  };

  const handleShare = async () => {
    try {
      const res = await fetch(imgUrl);
      const blob = await res.blob();
      const file = new File([blob], `工资单-${slip.workerName}.png`, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: `${slip.workerName} 缝纫工资单` });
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
          <strong>工资结算对账单（发微信核账）</strong>
          <button type="button" className="btn btn-sm" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="sheet-body">
          {imgUrl && <img src={imgUrl} alt="工资对账单" style={{ width: '100%', borderRadius: 12, border: '1px solid var(--border-subtle)' }} />}
          <div className="grid-2">
            <button type="button" className="btn" onClick={handleDownload}><Download size={15} /> 保存图片</button>
            <button type="button" className="btn" style={{ background: '#E11D48', color: '#fff', border: 'none' }} onClick={handleShare}><Share2 size={15} /> 转发给工人</button>
          </div>
        </div>
      </div>
    </div>
  );
}
