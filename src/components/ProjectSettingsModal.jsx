import { Lock, Settings2, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { PROJECT_ROLES, PROJECT_VISIBILITIES } from '../constants.js';
import Modal from './Modal.jsx';

export default function ProjectSettingsModal({ project, canManage, currentUser, teamMembers, onLoadMembers, onAddMember, onUpdateMember, onRemoveMember, onClose, onSubmit, onDelete }) {
  const [form, setForm] = useState({
    name: project.name,
    description: project.description || '',
    currentVersion: project.currentVersion || '',
    status: project.status,
    visibility: project.visibility || 'team',
  });
  const [tab, setTab] = useState('profile');
  const [members, setMembers] = useState([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [membersLoading, setMembersLoading] = useState(false);
  const [newMemberId, setNewMemberId] = useState('');
  const [newMemberRole, setNewMemberRole] = useState('viewer');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const field = (key) => (event) => setForm((old) => ({ ...old, [key]: event.target.value }));
  const availableMembers = teamMembers.filter((member) => !members.some((item) => item.user.id === member.id));
  const visibilityMeta = PROJECT_VISIBILITIES.find((item) => item.value === form.visibility) || PROJECT_VISIBILITIES[0];

  async function submit(event) {
    event.preventDefault();
    if (!canManage) return;
    setLoading(true); setError('');
    try { await onSubmit(form); onClose(); }
    catch (err) { setError(err.message); setLoading(false); }
  }

  async function remove() {
    if (!window.confirm(`确定删除项目“${project.name}”？项目下的全部更新记录和团队待办也会被永久删除。`)) return;
    setLoading(true); setError('');
    try { await onDelete(); onClose(); }
    catch (err) { setError(err.message); setLoading(false); }
  }

  async function showMembers() {
    setTab('members');
    setError('');
    if (membersLoaded) return;
    setMembersLoading(true);
    try { setMembers(await onLoadMembers(project.id)); setMembersLoaded(true); }
    catch (err) { setError(err.message); }
    finally { setMembersLoading(false); }
  }

  async function addMember(event) {
    event.preventDefault();
    if (!newMemberId) return;
    setLoading(true); setError('');
    try {
      const member = await onAddMember(Number(newMemberId), newMemberRole);
      setMembers((old) => [...old.filter((item) => item.userId !== member.userId), member]);
      setNewMemberId(''); setNewMemberRole('viewer');
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  async function changeMemberRole(member, role) {
    setLoading(true); setError('');
    try {
      const updated = await onUpdateMember(member.userId, role);
      setMembers((old) => old.map((item) => item.userId === updated.userId ? updated : item));
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  async function removeMember(member) {
    if (!window.confirm(`确定将“${member.user.name}”移出项目？移除后该成员将无法再访问此项目。`)) return;
    setLoading(true); setError('');
    try { await onRemoveMember(member.userId); setMembers((old) => old.filter((item) => item.userId !== member.userId)); }
    catch (err) { setError(err.message); }
    finally { setLoading(false); }
  }

  return <Modal title="项目设置" subtitle="修改项目资料、可见范围和成员权限。" onClose={onClose} wide>
    <nav className="modal-tabs" aria-label="项目设置分类">
      <button type="button" className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}><Settings2 size={16} />项目资料</button>
      {canManage ? <button type="button" className={tab === 'members' ? 'active' : ''} onClick={showMembers}><Users size={16} />成员权限</button> : null}
    </nav>
    {tab === 'profile'
      ? <form className="modal-form" onSubmit={submit}>
        <label>项目名称 *<input autoFocus value={form.name} onChange={field('name')} required disabled={!canManage} /></label>
        <label>项目描述<textarea value={form.description} onChange={field('description')} rows="3" placeholder="说明这个项目解决什么问题" disabled={!canManage} /></label>
        <div className="form-grid">
          <label>当前版本<input value={form.currentVersion} onChange={field('currentVersion')} placeholder="v1.0.0" disabled={!canManage} /></label>
          <label>项目状态<select value={form.status} onChange={field('status')} disabled={!canManage}><option value="active">运行中</option><option value="archived">已归档</option></select></label>
        </div>
        <label>可见范围<select value={form.visibility} onChange={field('visibility')} disabled={!canManage}>{PROJECT_VISIBILITIES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select><small>{visibilityMeta.description}</small></label>
        <div className="access-summary"><Lock size={16} /><p>{form.visibility === 'restricted' ? '只有成员列表中的用户可以查看和操作此项目。' : '所有启用的团队成员都能查看此项目，并默认拥有可编辑权限。'}</p></div>
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {canManage ? <section className="danger-zone"><div><strong>删除项目</strong><p>将同时删除项目下的全部更新记录和团队待办，且无法恢复。</p></div><button type="button" className="danger-button" onClick={remove} disabled={loading}><Trash2 size={16} />删除项目</button></section> : null}
        <div className="modal-actions"><button type="button" className="ghost-button" onClick={onClose}>取消</button><button className="primary-button" disabled={loading || !canManage}>{loading ? '保存中…' : '保存修改'}</button></div>
      </form>
      : <section className="member-panel">
        {error ? <p className="form-error" role="alert">{error}</p> : null}
        {membersLoading ? <p className="loading-state">正在读取成员…</p> : <ul className="member-list">
          {members.map((member) => {
            const isCreator = member.user.id === project.createdBy;
            const isSelf = member.user.id === currentUser.id;
            return <li key={member.userId} className="member-row">
              <span className="avatar small">{member.user.name.slice(0, 1)}</span>
              <div className="member-info"><strong>{member.user.name}{isSelf ? '（你）' : ''}</strong><small>{member.user.email}{member.user.status === 'disabled' ? ' · 已停用' : ''}</small></div>
              <label className="member-role"><span className="sr-only">调整 {member.user.name} 的项目角色</span><select value={member.role} disabled={loading || isCreator} onChange={(event) => changeMemberRole(member, event.target.value)}>{PROJECT_ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
              <button type="button" className="table-action" disabled={loading || isCreator} onClick={() => removeMember(member)} aria-label={`移除 ${member.user.name}`}><Trash2 size={16} />移除</button>
            </li>;
          })}
          {!members.length ? <li className="member-empty">还没有添加项目成员。</li> : null}
        </ul>}
        <form className="member-add" onSubmit={addMember}>
          <h3>添加成员</h3>
          <div className="form-grid">
            <label>团队成员<select value={newMemberId} onChange={(event) => setNewMemberId(event.target.value)} disabled={!availableMembers.length}><option value="">{availableMembers.length ? '选择成员' : '没有可添加的成员'}</option>{availableMembers.map((member) => <option key={member.id} value={member.id}>{member.name} · {member.email}</option>)}</select></label>
            <label>项目角色<select value={newMemberRole} onChange={(event) => setNewMemberRole(event.target.value)}>{PROJECT_ROLES.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
          </div>
          <button className="primary-button" disabled={loading || !newMemberId}>添加成员</button>
        </form>
        <p className="member-hint">项目创建人固定为项目管理员，不能降级或移除。团队可见项目对所有成员开放“可编辑”，单独加入的成员按列表中的角色限制。</p>
      </section>}
  </Modal>;
}
