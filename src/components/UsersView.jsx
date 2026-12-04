import { Plus, ShieldCheck, UserCheck, UserX } from 'lucide-react';
import { useState } from 'react';
import { USER_PROJECT_SCOPES, projectScopeOf } from '../constants.js';
import Modal from './Modal.jsx';

const EMPTY_FORM = { name: '', email: '', password: '', role: 'member', projectScope: 'assigned' };

export default function UsersView({ users, onCreate, onToggle, onScopeChange }) {
  const [show, setShow] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const field = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setError('');
    try { await onCreate(form); setShow(false); setForm(EMPTY_FORM); }
    catch (err) { setError(err.message); }
  }

  async function changeScope(user, projectScope) {
    setError('');
    setBusyId(user.id);
    try { await onScopeChange(user, projectScope); }
    catch (err) { setError(err.message); }
    finally { setBusyId(null); }
  }

  return <main className="management-page">
    <header className="page-header"><div><h1>用户管理</h1><p>创建团队成员，控制账号状态和可以看到的项目范围。</p></div><button className="primary-button" onClick={() => setShow(true)}><Plus size={18} />新建用户</button></header>
    {error ? <p className="form-error page-error" role="alert">{error}</p> : null}
    <section className="table-card">
      <table>
        <thead><tr><th>用户</th><th>角色</th><th>项目范围</th><th>状态</th><th>创建时间</th><th className="align-right">操作</th></tr></thead>
        <tbody>
          {users.map((user) => <tr key={user.id}>
            <td><div className="user-cell"><span className="avatar small">{user.name.slice(0, 1)}</span><div><strong>{user.name}</strong><small>{user.email}</small></div></div></td>
            <td><span className={`role-badge ${user.role}`}>{user.role === 'admin' ? <ShieldCheck size={14} /> : null}{user.role === 'admin' ? '管理员' : '成员'}</span></td>
            <td>{user.role === 'admin'
              ? <span className="scope-note">全部项目（管理员）</span>
              : <label className="scope-select"><span className="sr-only">设置 {user.name} 可以看到的项目范围</span><select value={user.projectScope || 'all'} disabled={busyId === user.id} onChange={(event) => changeScope(user, event.target.value)}>{USER_PROJECT_SCOPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>}</td>
            <td><span className={`status-badge ${user.status}`}>{user.status === 'active' ? '正常' : '已停用'}</span></td>
            <td>{user.createdAt.slice(0, 10)}</td>
            <td className="align-right"><button className="table-action" onClick={() => onToggle(user)}>{user.status === 'active' ? <UserX size={16} /> : <UserCheck size={16} />}{user.status === 'active' ? '停用' : '启用'}</button></td>
          </tr>)}
        </tbody>
      </table>
    </section>
    {show ? <Modal title="新建用户" subtitle="成员创建后可以登录网页并生成自己的 API Key。" onClose={() => setShow(false)}>
      <form className="modal-form" onSubmit={submit}>
        <label>姓名 *<input autoFocus value={form.name} onChange={field('name')} required /></label>
        <label>邮箱 *<input type="email" value={form.email} onChange={field('email')} required /></label>
        <label>初始密码 *<input type="password" minLength="8" value={form.password} onChange={field('password')} required /><small>至少 8 位</small></label>
        <label>角色<select value={form.role} onChange={field('role')}><option value="member">普通成员</option><option value="admin">管理员</option></select></label>
        <label>项目范围<select value={form.projectScope} onChange={field('projectScope')}>{USER_PROJECT_SCOPES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><small>{projectScopeOf(form.projectScope).description}；“仅指定项目”的成员需要在对应项目的“成员权限”里添加后才能看到该项目。</small></label>
        {error ? <p className="form-error">{error}</p> : null}
        <div className="modal-actions"><button type="button" className="ghost-button" onClick={() => setShow(false)}>取消</button><button className="primary-button">创建用户</button></div>
      </form>
    </Modal> : null}
  </main>;
}
