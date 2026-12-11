import React from 'react';
import { BookOpenCheck, Plus, Sun, User, Waves } from 'lucide-react';

export default function BottomNav({ activeTab, onChangeTab, onQuickEntry }) {
  return (
    <nav className="bottom-nav" aria-label="主导航">
      <button type="button" className={`nav-btn ${activeTab === 'today' ? 'active' : ''}`} onClick={() => onChangeTab('today')}>
        <Sun size={20} />
        <span>今天</span>
      </button>

      <button type="button" className={`nav-btn ${activeTab === 'ponds' ? 'active' : ''}`} onClick={() => onChangeTab('ponds')}>
        <Waves size={20} />
        <span>塘口</span>
      </button>

      <div className="nav-fab-box">
        <button type="button" className="nav-fab" aria-label="速记" onClick={onQuickEntry}>
          <Plus size={25} strokeWidth={2.8} />
        </button>
        <span style={{ fontSize: 10, fontWeight: 800, color: 'var(--brand)', marginTop: 2 }}>速记</span>
      </div>

      <button type="button" className={`nav-btn ${activeTab === 'ledger' ? 'active' : ''}`} onClick={() => onChangeTab('ledger')}>
        <BookOpenCheck size={20} />
        <span>账本</span>
      </button>

      <button type="button" className={`nav-btn ${activeTab === 'mine' ? 'active' : ''}`} onClick={() => onChangeTab('mine')}>
        <User size={20} />
        <span>我的</span>
      </button>
    </nav>
  );
}
