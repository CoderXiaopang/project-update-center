import { useCallback, useEffect, useState } from 'react';
import { api, session } from './api.js';
import ApiKeysView from './components/ApiKeysView.jsx';
import Dashboard from './components/Dashboard.jsx';
import Login from './components/Login.jsx';
import ProjectModal from './components/ProjectModal.jsx';
import ProjectSettingsModal from './components/ProjectSettingsModal.jsx';
import Sidebar from './components/Sidebar.jsx';
import UpdateModal from './components/UpdateModal.jsx';
import UsersView from './components/UsersView.jsx';

export default function App() {
  const [user, setUser] = useState(null); const [projects, setProjects] = useState([]); const [selectedId, setSelectedId] = useState(null); const [updates, setUpdates] = useState([]); const [users, setUsers] = useState([]); const [keys, setKeys] = useState([]); const [view, setView] = useState('dashboard'); const [filter, setFilter] = useState(''); const [search, setSearch] = useState(''); const [loading, setLoading] = useState(true); const [modal, setModal] = useState(null); const [sidebarOpen, setSidebarOpen] = useState(false); const [notice, setNotice] = useState('');
  const selected = projects.find((item) => item.id === selectedId) || null;
  const notify = (message) => { setNotice(message); setTimeout(() => setNotice(''), 2800); };

  const loadProjects = useCallback(async () => { const data = await api('/projects'); setProjects(data.projects); setSelectedId((old) => data.projects.some((p) => p.id === old) ? old : data.projects[0]?.id ?? null); }, []);
  const loadUpdates = useCallback(async () => { if (!selectedId) { setUpdates([]); return; } setLoading(true); try { const query = new URLSearchParams(); if (filter) query.set('type', filter); if (search.trim()) query.set('search', search.trim()); const data = await api(`/projects/${selectedId}/updates?${query}`); setUpdates(data.updates); } finally { setLoading(false); } }, [selectedId, filter, search]);

  useEffect(() => { if (!session.get()) { setLoading(false); return; } Promise.all([api('/auth/me'), api('/projects')]).then(([me, list]) => { setUser(me.user); setProjects(list.projects); setSelectedId(list.projects[0]?.id ?? null); }).catch(() => session.clear()).finally(() => setLoading(false)); }, []);
  useEffect(() => { const timer = setTimeout(() => { if (user && view === 'dashboard') loadUpdates(); }, search ? 250 : 0); return () => clearTimeout(timer); }, [user, view, loadUpdates, search]);
  useEffect(() => { if (view === 'users' && user?.role === 'admin') api('/users').then((data) => setUsers(data.users)); if (view === 'apiKeys' && user) api('/api-keys').then((data) => setKeys(data.keys)); }, [view, user]);

  async function login(credentials) { const data = await api('/auth/login', { method: 'POST', body: JSON.stringify(credentials) }); session.set(data.token); setUser(data.user); await loadProjects(); }
  function logout() { session.clear(); setUser(null); setProjects([]); setUpdates([]); }
  async function createProject(form) { const data = await api('/projects', { method: 'POST', body: JSON.stringify(form) }); await loadProjects(); setSelectedId(data.project.id); setView('dashboard'); notify('项目创建成功'); }
  async function updateProject(form) { const data = await api(`/projects/${selectedId}`, { method: 'PATCH', body: JSON.stringify(form) }); setProjects((old) => old.map((item) => item.id === data.project.id ? { ...item, ...data.project } : item)); notify('项目资料已更新'); }
  async function deleteProject() { await api(`/projects/${selectedId}`, { method: 'DELETE' }); setModal(null); await loadProjects(); notify('项目已删除'); }
  async function saveUpdate(form, target) { if (target) await api(`/updates/${target.id}`, { method: 'PATCH', body: JSON.stringify(form) }); else await api(`/projects/${selectedId}/updates`, { method: 'POST', body: JSON.stringify(form) }); await Promise.all([loadProjects(), loadUpdates()]); notify(target ? '更新记录已修改' : '更新记录已保存'); }
  async function deleteUpdate(target) { if (!window.confirm(`确定删除更新“${target.title}”？此操作无法恢复。`)) return; await api(`/updates/${target.id}`, { method: 'DELETE' }); await Promise.all([loadProjects(), loadUpdates()]); notify('更新记录已删除'); }
  async function createUser(form) { const data = await api('/users', { method: 'POST', body: JSON.stringify(form) }); setUsers((old) => [data.user, ...old]); notify('用户创建成功'); }
  async function toggleUser(target) { const data = await api(`/users/${target.id}`, { method: 'PATCH', body: JSON.stringify({ status: target.status === 'active' ? 'disabled' : 'active' }) }); setUsers((old) => old.map((item) => item.id === target.id ? data.user : item)); notify(data.user.status === 'active' ? '用户已启用' : '用户已停用'); }
  async function createKey(name) { const data = await api('/api-keys', { method: 'POST', body: JSON.stringify({ name }) }); const list = await api('/api-keys'); setKeys(list.keys); return data.key; }
  async function deleteKey(id) { if (!window.confirm('确定撤销这个 API Key？使用它的脚本将立即失效。')) return; await api(`/api-keys/${id}`, { method: 'DELETE' }); setKeys((old) => old.filter((key) => key.id !== id)); notify('API Key 已撤销'); }

  if (loading && !user) return <div className="boot-screen">正在启动项目更新中心…</div>;
  if (!user) return <Login onLogin={login} />;
  return <div className="app-shell"><Sidebar projects={projects} selectedId={selectedId} onSelect={setSelectedId} onCreate={() => setModal({ type: 'project' })} user={user} view={view} setView={setView} open={sidebarOpen} setOpen={setSidebarOpen} onLogout={logout} />
    {view === 'dashboard' ? <Dashboard project={selected} updates={updates} user={user} filter={filter} setFilter={setFilter} search={search} setSearch={setSearch} onCreateUpdate={() => setModal({ type: 'update' })} onProjectSettings={() => setModal({ type: 'projectSettings' })} onEditUpdate={(update) => setModal({ type: 'update', update })} onDeleteUpdate={deleteUpdate} loading={loading} /> : null}
    {view === 'users' ? <UsersView users={users} onCreate={createUser} onToggle={toggleUser} /> : null}
    {view === 'apiKeys' ? <ApiKeysView keys={keys} onCreate={createKey} onDelete={deleteKey} /> : null}
    {modal?.type === 'project' ? <ProjectModal onClose={() => setModal(null)} onSubmit={createProject} /> : null}
    {modal?.type === 'projectSettings' && selected ? <ProjectSettingsModal project={selected} canDelete={user.role === 'admin'} onClose={() => setModal(null)} onSubmit={updateProject} onDelete={deleteProject} /> : null}
    {modal?.type === 'update' && selected ? <UpdateModal project={selected} update={modal.update} onClose={() => setModal(null)} onSubmit={(form) => saveUpdate(form, modal.update)} /> : null}
    {notice ? <div className="toast" role="status">{notice}</div> : null}
  </div>;
}
