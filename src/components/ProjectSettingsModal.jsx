import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import Modal from './Modal.jsx';

export default function ProjectSettingsModal({ project, canDelete, onClose, onSubmit, onDelete }) {
  const [form, setForm] = useState({
    name: project.name,
    description: project.description || '',
    currentVersion: project.currentVersion || '',
    status: project.status,
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const field = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault(); setLoading(true); setError('');
    try { await onSubmit(form); onClose(); }
    catch (err) { setError(err.message); setLoading(false); }
  }

  async function remove() {
    if (!window.confirm(`确定删除项目“${project.name}”？项目下的全部更新记录和团队待办也会被永久删除。`)) return;
    setLoading(true); setError('');
    try { await onDelete(); onClose(); }
    catch (err) { setError(err.message); setLoading(false); }
  }

  return <Modal title="项目设置" subtitle="修改项目资料、当前版本和运行状态。" onClose={onClose}>
    <form className="modal-form" onSubmit={submit}>
      <label>项目名称 *<input autoFocus value={form.name} onChange={field('name')} required /></label>
      <label>项目描述<textarea value={form.description} onChange={field('description')} rows="4" placeholder="说明这个项目解决什么问题" /></label>
      <div className="form-grid">
        <label>当前版本<input value={form.currentVersion} onChange={field('currentVersion')} placeholder="v1.0.0" /></label>
        <label>项目状态<select value={form.status} onChange={field('status')}><option value="active">运行中</option><option value="archived">已归档</option></select></label>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      {canDelete ? <section className="danger-zone"><div><strong>删除项目</strong><p>将同时删除项目下的全部更新记录和团队待办，且无法恢复。</p></div><button type="button" className="danger-button" onClick={remove} disabled={loading}><Trash2 size={16} />删除项目</button></section> : null}
      <div className="modal-actions"><button type="button" className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={loading}>{loading ? '保存中…' : '保存修改'}</button></div>
    </form>
  </Modal>;
}
