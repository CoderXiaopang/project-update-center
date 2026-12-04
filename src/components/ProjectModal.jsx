import { useState } from 'react';
import { PROJECT_VISIBILITIES } from '../constants.js';
import Modal from './Modal.jsx';

export default function ProjectModal({ onClose, onSubmit }) {
  const [form, setForm] = useState({ name: '', description: '', currentVersion: 'v0.1.0', visibility: 'team' });
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false);
  const field = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));
  async function submit(event) { event.preventDefault(); setLoading(true); setError(''); try { await onSubmit(form); onClose(); } catch (err) { setError(err.message); setLoading(false); } }
  const visibilityMeta = PROJECT_VISIBILITIES.find((item) => item.value === form.visibility) || PROJECT_VISIBILITIES[0];
  return <Modal title="创建新项目" subtitle="为新的产品或代码仓库建立独立更新档案。" onClose={onClose}><form className="modal-form" onSubmit={submit}><label>项目名称 *<input autoFocus value={form.name} onChange={field('name')} placeholder="例如：星河商城" required /></label><label>项目描述<textarea value={form.description} onChange={field('description')} placeholder="简单说明项目用途" rows="3" /></label><label>初始版本<input value={form.currentVersion} onChange={field('currentVersion')} placeholder="v0.1.0" /></label><label>可见范围<select value={form.visibility} onChange={field('visibility')}>{PROJECT_VISIBILITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><small>{visibilityMeta.description}</small></label>{error ? <p className="form-error">{error}</p> : null}<div className="modal-actions"><button type="button" className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={loading}>{loading ? '创建中…' : '创建项目'}</button></div></form></Modal>;
}
