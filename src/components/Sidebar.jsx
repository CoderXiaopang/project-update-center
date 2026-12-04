import { BookOpen, Braces, ChevronDown, FileText, FolderKanban, Lock, LogOut, Menu, Plus, Settings, Users, X } from 'lucide-react';

function Initial({ name }) { return <span className="project-initial">{name.slice(0, 1).toUpperCase()}</span>; }

export default function Sidebar({ projects, selectedId, onSelect, onCreate, user, view, setView, open, setOpen, onLogout }) {
  const navigate = (next) => { setView(next); setOpen(false); };
  return (
    <>
      <button className="mobile-menu" onClick={() => setOpen(true)} aria-label="打开导航"><Menu /></button>
      {open ? <div className="sidebar-scrim" onClick={() => setOpen(false)} /> : null}
      <aside className={`sidebar ${open ? 'is-open' : ''}`}>
        <div className="brand"><span className="brand-mark"><BookOpen size={22} /></span><strong>项目更新中心</strong><button className="sidebar-close" onClick={() => setOpen(false)} aria-label="关闭导航"><X /></button></div>
        <nav className="primary-nav" aria-label="主导航">
          <button className={view === 'dashboard' ? 'active' : ''} onClick={() => navigate('dashboard')}><FolderKanban size={19} />全部项目</button>
          {user.role === 'admin' ? <button className={view === 'users' ? 'active' : ''} onClick={() => navigate('users')}><Users size={19} />用户管理</button> : null}
          <button className={view === 'apiKeys' ? 'active' : ''} onClick={() => navigate('apiKeys')}><Braces size={19} />API Key</button>
          <a href="/docs" target="_blank" rel="noreferrer"><FileText size={19} />接口文档</a>
        </nav>
        <div className="project-section">
          <div className="nav-heading"><span>我的项目</span><span>{projects.length}</span></div>
          <div className="project-list">
            {projects.map((project) => <button key={project.id} className={view === 'dashboard' && selectedId === project.id ? 'active' : ''} onClick={() => { onSelect(project.id); navigate('dashboard'); }}><Initial name={project.name} /><span>{project.name}</span>{project.visibility === 'restricted' ? <i className="project-lock" aria-label="仅指定成员可见" title="仅指定成员可见"><Lock size={13} /></i> : null}</button>)}
            {!projects.length ? <p className="sidebar-empty">还没有项目</p> : null}
          </div>
          <button className="new-project-button" onClick={onCreate}><Plus size={18} />新建项目</button>
        </div>
        <div className="user-menu">
          <span className="avatar">{user.name.slice(0, 1)}</span><div><strong>{user.name}</strong><small>{user.email}</small></div><button onClick={onLogout} aria-label="退出登录" title="退出登录"><LogOut size={18} /></button>
        </div>
      </aside>
    </>
  );
}
