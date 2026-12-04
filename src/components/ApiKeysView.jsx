import { Braces, Check, Clipboard, KeyRound, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import Modal from './Modal.jsx';

const EMPTY_FORM = { name: '', scope: 'all', projectIds: [] };

export default function ApiKeysView({ keys, projects, onCreate, onUpdate, onDelete }) {
  const [show, setShow] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [createdKey, setCreatedKey] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  function openCreate() { setEditing(null); setForm(EMPTY_FORM); setCreatedKey(''); setError(''); setShow(true); }
  function openEdit(key) { setEditing(key); setForm({ name: key.name, scope: key.scope || 'all', projectIds: (key.projects || []).map((project) => project.id) }); setCreatedKey(''); setError(''); setShow(true); }
  function close() { setShow(false); setCreatedKey(''); setError(''); }
  function toggleProject(id) { setForm((old) => ({ ...old, projectIds: old.projectIds.includes(id) ? old.projectIds.filter((item) => item !== id) : [...old.projectIds, id] })); }

  async function submit(event) {
    event.preventDefault();
    setError('');
    try {
      if (editing) { await onUpdate(editing.id, form); close(); }
      else { const key = await onCreate(form); setCreatedKey(key.value); }
    } catch (err) { setError(err.message); }
  }

  async function copy() { await navigator.clipboard.writeText(createdKey); setCopied(true); setTimeout(() => setCopied(false), 1800); }

  const scopeLabel = (key) => key.scope === 'assigned'
    ? `仅 ${key.projects.length} 个项目：${key.projects.map((project) => project.name).join('、') || '未选择'}`
    : '全部可见项目';

  return <main className="management-page">
    <header className="page-header"><div><h1>API Key</h1><p>供 CI、脚本或其他项目安全地调用项目更新中心接口。</p></div><button className="primary-button" onClick={openCreate}><Plus size={18} />创建 API Key</button></header>
    <div className="api-callout"><Braces size={22} /><div><strong>通过 Bearer Token 调用</strong><p>请求头使用 <code>Authorization: Bearer yd_xxx</code>。密钥权限与创建它的用户一致，可以再限定到指定项目。<a className="doc-link" href="/docs" target="_blank" rel="noreferrer">查看接口文档</a></p></div></div>
    <section className="key-list">
      {keys.map((key) => <article className="key-card" key={key.id}>
        <span className="key-icon"><KeyRound size={20} /></span>
        <div><strong>{key.name}</strong><code>{key.prefix}••••••••••••</code><small>创建于 {key.createdAt.slice(0, 10)}{key.lastUsedAt ? ` · 最近使用 ${key.lastUsedAt.slice(0, 10)}` : ' · 尚未使用'}</small><small className="key-scope">项目范围：{scopeLabel(key)}</small></div>
        <button className="table-action" onClick={() => openEdit(key)}>修改范围</button>
        <button className="danger-icon" onClick={() => onDelete(key.id)} aria-label={`撤销 ${key.name}`}><Trash2 size={18} /></button>
      </article>)}
      {!keys.length ? <div className="empty-list"><KeyRound size={38} /><h2>还没有 API Key</h2><p>创建后即可通过脚本提交项目更新。</p></div> : null}
    </section>
    {show ? <Modal title={createdKey ? 'API Key 创建成功' : editing ? '修改 API Key 范围' : '创建 API Key'} subtitle={createdKey ? '请立即复制，关闭后将无法再次查看完整密钥。' : '设置密钥名称和可以访问的项目范围。'} onClose={close}>
      {createdKey ? <div className="created-key"><code>{createdKey}</code><button className="primary-button full" onClick={copy}>{copied ? <Check size={18} /> : <Clipboard size={18} />}{copied ? '已复制' : '复制 API Key'}</button></div> : <form className="modal-form" onSubmit={submit}>
        <label>名称 *<input autoFocus value={form.name} onChange={(event) => setForm((old) => ({ ...old, name: event.target.value }))} placeholder="例如：GitHub Actions" required /></label>
        <label>项目范围<select value={form.scope} onChange={(event) => setForm((old) => ({ ...old, scope: event.target.value, projectIds: event.target.value === 'all' ? [] : old.projectIds }))}><option value="all">全部可见项目</option><option value="assigned">仅指定项目</option></select><small>{form.scope === 'all' ? '该 Key 可以访问创建人能看到的所有项目。' : '该 Key 只能访问下面勾选的项目。'}</small></label>
        {form.scope === 'assigned' ? <fieldset className="project-picker"><legend>允许访问的项目 *</legend>
          <div className="project-picker-list">{projects.map((project) => <label key={project.id} className="project-picker-item"><input type="checkbox" checked={form.projectIds.includes(project.id)} onChange={() => toggleProject(project.id)} /><span>{project.name}</span></label>)}</div>
          {!projects.length ? <p className="form-error">当前账号还没有可见项目，无法创建限定项目的 Key。</p> : null}
        </fieldset> : null}
        {error ? <p className="form-error">{error}</p> : null}
        <div className="modal-actions"><button type="button" className="ghost-button" onClick={close}>取消</button><button className="primary-button">{editing ? '保存范围' : '创建'}</button></div>
      </form>}
    </Modal> : null}
  </main>;
}
