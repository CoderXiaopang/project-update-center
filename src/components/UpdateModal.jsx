import { useState } from 'react';
import { UPDATE_TYPES } from '../constants.js';
import Modal from './Modal.jsx';

export default function UpdateModal({ project, update, onClose, onSubmit }) {
  const editing = Boolean(update);
  const [form, setForm] = useState({
    type: update?.type || 'feature',
    title: update?.title || '',
    content: update?.content || '',
    version: update?.version || project.currentVersion || '',
    affectedScope: update?.affectedScope || '',
  });
  const [error, setError] = useState(''); const [loading, setLoading] = useState(false);
  const field = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));
  async function submit(event) { event.preventDefault(); setLoading(true); setError(''); try { await onSubmit(form); onClose(); } catch (err) { setError(err.message); setLoading(false); } }
  return <Modal title={editing ? '编辑更新记录' : '记录本次更新'} subtitle={`${editing ? '修改' : '记录到'}「${project.name}」`} onClose={onClose} wide><form className="modal-form" onSubmit={submit}><fieldset><legend>更新类型 *</legend><div className="type-picker">{UPDATE_TYPES.slice(0, 8).map(({ value, label, icon: Icon, tone }) => <label key={value} className={`type-option ${form.type === value ? `selected ${tone}` : ''}`}><input type="radio" name="type" value={value} checked={form.type === value} onChange={field('type')} /><Icon size={18} />{label}</label>)}</div></fieldset><label>更新标题 *<input autoFocus value={form.title} onChange={field('title')} placeholder="一句话说明本次更新" required /></label><label>详细说明<textarea value={form.content} onChange={field('content')} placeholder="说明做了什么，以及为什么这样做" rows="5" /></label><div className="form-grid"><label>版本号<input value={form.version} onChange={field('version')} placeholder="v1.2.0" /></label><label>影响范围<input value={form.affectedScope} onChange={field('affectedScope')} placeholder="例如：订单中心" /></label></div>{error ? <p className="form-error" role="alert">{error}</p> : null}<div className="modal-actions"><button type="button" className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={loading}>{loading ? '保存中…' : editing ? '保存修改' : '保存更新'}</button></div></form></Modal>;
}
