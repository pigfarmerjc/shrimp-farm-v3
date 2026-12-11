import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Cloud, Lock, Server, User, Wifi } from 'lucide-react';
import { authApi } from '../core/apiClient';
import { getServerUrl, importServerProfileToken, setServerUrl } from '../core/serverDiscovery';

export default function LoginScreen({ onSuccess, notify }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [regKey, setRegKey] = useState('');
  const [showServer, setShowServer] = useState(false);
  const [serverInput, setServerInput] = useState(() => getServerUrl());
  const [loading, setLoading] = useState(false);

  const testServer = async () => {
    try {
      importServerProfileToken(serverInput);
      setServerInput(getServerUrl());
      await authApi.testHealth(getServerUrl());
      notify('云服务器连通正常！', 'success');
    } catch (err) {
      notify(`连接失败：${err.message}`, 'danger');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!username.trim() || !password) return notify('请输入账号和密码。', 'warn');
    try {
      if (serverInput.trim().startsWith('shrimp-server://')) {
        importServerProfileToken(serverInput);
        setServerInput(getServerUrl());
      } else {
        setServerUrl(serverInput);
      }
      setLoading(true);
      if (mode === 'login') {
        await authApi.login(username.trim(), password);
      } else {
        await authApi.register(username.trim(), password, displayName.trim() || username.trim(), regKey.trim());
      }
      onSuccess();
    } catch (err) {
      notify(err.message || '登录失败', 'danger');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ minHeight: '100dvh', maxWidth: 440, margin: '0 auto', padding: '28px 18px', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 16 }}>
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 44 }}>🦐</div>
        <h1 style={{ margin: '6px 0 4px', fontSize: 24, fontWeight: 900 }}>智慧虾塘 v3</h1>
        <p className="muted">今日打卡极速记账 · 本地秒开云端增量同步</p>
      </div>

      <form className="card" onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 13, padding: 18 }}>
        <div className="grid-2" style={{ background: 'var(--bg-muted)', padding: 4, borderRadius: 12 }}>
          <button type="button" className={`btn btn-sm ${mode === 'login' ? 'btn-brand' : ''}`} style={{ border: 'none' }} onClick={() => setMode('login')}>
            账号登录
          </button>
          <button type="button" className={`btn btn-sm ${mode === 'register' ? 'btn-brand' : ''}`} style={{ border: 'none' }} onClick={() => setMode('register')}>
            注册新场区
          </button>
        </div>

        <div className="field">
          <label className="field-label">养殖场账号</label>
          <div style={{ position: 'relative' }}>
            <User size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--text-muted)' }} />
            <input className="input" style={{ paddingLeft: 36 }} value={username} onChange={(e) => setUsername(e.target.value)} placeholder="老用户直接用原账号登录" />
          </div>
        </div>

        <div className="field">
          <label className="field-label">登录密码</label>
          <div style={{ position: 'relative' }}>
            <Lock size={16} style={{ position: 'absolute', left: 12, top: 14, color: 'var(--text-muted)' }} />
            <input className="input" style={{ paddingLeft: 36 }} type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="请输入密码" />
          </div>
        </div>

        {mode === 'register' && (
          <>
            <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="场区名称（如：姜氏虾塘）" />
            <input className="input" value={regKey} onChange={(e) => setRegKey(e.target.value)} placeholder="内部注册密钥" />
          </>
        )}

        <button type="submit" className="btn btn-brand" disabled={loading}>
          <Cloud size={17} /> {loading ? '正在登录并同步...' : (mode === 'login' ? '登录进入' : '注册并进入')}
        </button>

        <div style={{ borderTop: '1px dashed var(--border-subtle)', paddingTop: 10 }}>
          <button
            type="button"
            onClick={() => setShowServer((v) => !v)}
            style={{ width: '100%', background: 'none', border: 'none', color: 'var(--text-muted)', fontSize: 12, display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', padding: '4px 0' }}
          >
            <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}><Server size={13} /> 云服务器地址 / 切换配置码</span>
            {showServer ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
          </button>
          {showServer && (
            <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 8 }}>
              <input className="input" style={{ fontSize: 13 }} value={serverInput} onChange={(e) => setServerInput(e.target.value)} placeholder="http://43.108.59.112:5000 或 shrimp-server://..." />
              <button type="button" className="btn btn-sm" onClick={testServer}>
                <Wifi size={14} /> 保存并测试连通性
              </button>
            </div>
          )}
        </div>
      </form>
    </div>
  );
}
