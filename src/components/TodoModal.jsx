import { useState } from 'react';
import { TODO_PRIORITIES, TODO_STATUSES } from '../constants.js';
import Modal from './Modal.jsx';

export default function TodoModal({ project, todo, members, onClose, onSubmit }) {
  const editing = Boolean(todo);
  const [form, setForm] = useState({
    title: todo?.title || '',
    description: todo?.description || '',
    status: todo?.status || 'todo',
    priority: todo?.priority || 'medium',
    dueDate: todo?.dueDate || '',
    assigneeId: todo?.assignee?.id ? String(todo.assignee.id) : '',
  });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const field = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      await onSubmit({ ...form, assigneeId: form.assigneeId ? Number(form.assigneeId) : null, dueDate: form.dueDate || null });
      onClose();
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  }

  return <Modal title={editing ? '编辑团队待办' : '新建团队待办'} subtitle={`所有成员都能在「${project.name}」中查看和推进`} onClose={onClose} wide>
    <form className="modal-form" onSubmit={submit}>
      <label>待办标题 *<input autoFocus value={form.title} onChange={field('title')} placeholder="例如：整理本周版本发布说明" maxLength="120" required /></label>
      <label>任务说明<textarea value={form.description} onChange={field('description')} placeholder="补充目标、验收标准或需要注意的事项" rows="4" maxLength="1000" /></label>
      <div className="form-grid">
        <label>任务状态<select value={form.status} onChange={field('status')}>{TODO_STATUSES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label>优先级<select value={form.priority} onChange={field('priority')}>{TODO_PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      </div>
      <div className="form-grid">
        <label>负责人<select value={form.assigneeId} onChange={field('assigneeId')}><option value="">暂不分配</option>{members.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.email}</option>)}</select></label>
        <label>截止日期<input type="date" value={form.dueDate} onChange={field('dueDate')} /></label>
      </div>
      {error ? <p className="form-error" role="alert">{error}</p> : null}
      <div className="modal-actions"><button type="button" className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={loading}>{loading ? '保存中…' : editing ? '保存修改' : '创建待办'}</button></div>
    </form>
  </Modal>;
}
