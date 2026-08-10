import { BookOpen, Eye, EyeOff, LoaderCircle } from 'lucide-react';
import { useState } from 'react';

export default function Login({ onLogin }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError(''); setLoading(true);
    try { await onLogin({ email, password }); }
    catch (err) { setError(err.message); setLoading(false); }
  }

  return (
    <main className="login-page">
      <section className="login-panel">
        <div className="brand-mark large"><BookOpen size={28} /></div>
        <h1>欢迎回到项目更新中心</h1>
        <p className="login-copy">集中记录每一次迭代，让项目的变化有迹可循。</p>
        <form onSubmit={submit} className="stack-form">
          <div className="form-field"><label htmlFor="login-email">邮箱</label><input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></div>
          <div className="form-field"><label htmlFor="login-password">密码</label><span className="password-wrap"><input id="login-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /><button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? '隐藏密码' : '显示密码'}>{showPassword ? <EyeOff size={18} /> : <Eye size={18} />}</button></span></div>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <button className="primary-button full" disabled={loading}>{loading ? <LoaderCircle className="spin" size={18} /> : null}{loading ? '正在登录' : '登录'}</button>
        </form>
        <p className="login-hint">首次启动请使用 Docker 配置中的管理员账号</p>
      </section>
    </main>
  );
}
