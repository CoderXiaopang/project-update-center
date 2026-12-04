import { Activity, CalendarDays, CalendarRange, ChevronDown, FolderOpen, ListChecks, Lock, Pencil, PencilLine, Plus, Search, Settings, ShieldCheck, SlidersHorizontal, Trash2, UserRound } from 'lucide-react';
import { UPDATE_DATE_PRESETS, UPDATE_TYPES, canEditProject, canManageProject, formatDate, projectRoleOf, projectVisibilityOf, typeOf } from '../constants.js';
import TodoList from './TodoList.jsx';

function UpdateCard({ item, canManage, onEdit, onDelete }) {
  const meta = typeOf(item.type); const Icon = meta.icon;
  return <article className="update-card"><span className={`timeline-icon ${meta.tone}`}><Icon size={22} /></span><div className="update-content"><div className="update-meta"><span className={`type-label ${meta.tone}`}><Icon size={14} />{meta.label}</span><div className="update-meta-actions"><time>{formatDate(item.createdAt)}</time>{canManage ? <><button className="update-edit-button" type="button" onClick={() => onEdit(item)}><Pencil size={14} />编辑</button><button className="update-delete-button" type="button" onClick={() => onDelete(item)} aria-label={`删除更新：${item.title}`}><Trash2 size={15} /></button></> : null}</div></div><h3>{item.title}</h3>{item.content ? <p>{item.content}</p> : null}<div className="update-footer">{item.affectedScope ? <span>影响范围</span> : null}{item.affectedScope ? <small>{item.affectedScope}</small> : null}{item.version ? <small className="version-tag">{item.version}</small> : null}<small className="author"><UserRound size={13} />{item.author.name}</small>{item.createdVia === 'api' ? <small className="api-badge">API</small> : null}</div></div></article>;
}

function localDateValue() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60_000;
  return new Date(now.getTime() - offset).toISOString().slice(0, 10);
}

function DateFilter({ value, onChange }) {
  function choosePreset(event) {
    const preset = event.target.value;
    const today = localDateValue();
    onChange((current) => ({ ...current, preset, ...(preset === 'custom' && !current.from && !current.to ? { from: today, to: today } : {}) }));
  }
  function changeDate(key, nextValue) {
    onChange((current) => {
      const next = { ...current, [key]: nextValue };
      if (key === 'from' && next.to && nextValue > next.to) next.to = nextValue;
      if (key === 'to' && next.from && nextValue < next.from) next.from = nextValue;
      return next;
    });
  }
  return <div className="date-filter-wrap">
    <label className={`date-filter-control ${value.preset !== 'all' ? 'active' : ''}`}><CalendarRange size={18} /><span className="sr-only">按日期筛选更新记录</span><select value={value.preset} onChange={choosePreset}>{UPDATE_DATE_PRESETS.map((preset) => <option key={preset.value} value={preset.value}>{preset.label}</option>)}</select></label>
    {value.preset === 'custom' ? <div className="custom-date-range" role="group" aria-label="自定义更新日期范围"><label>开始日期<input type="date" value={value.from} max={value.to || undefined} onChange={(event) => changeDate('from', event.target.value)} /></label><span>至</span><label>结束日期<input type="date" value={value.to} min={value.from || undefined} onChange={(event) => changeDate('to', event.target.value)} /></label></div> : null}
  </div>;
}

export default function Dashboard({ project, updates, todos, user, section, setSection, filter, setFilter, dateFilter, setDateFilter, search, setSearch, onCreateUpdate, onCreateTodo, onProjectSettings, onEditUpdate, onDeleteUpdate, onEditTodo, onDeleteTodo, onTodoStatusChange, loading, todoLoading }) {
  if (!project) return <main className="empty-workspace"><FolderOpen size={44} /><h1>从第一个项目开始</h1><p>点击左侧“新建项目”，开始集中管理你的更新记录。</p></main>;
  const counts = updates.reduce((map, item) => ({ ...map, [item.type]: (map[item.type] || 0) + 1 }), {});
  const canEdit = canEditProject(project.myRole);
  const canManage = canManageProject(project.myRole);
  const roleMeta = projectRoleOf(project.myRole);
  const visibilityMeta = projectVisibilityOf(project.visibility);
  return <main className="workspace">
    <header className="workspace-header"><div><div className="title-row"><h1>{project.name}</h1><ChevronDown size={20} /></div><div className="project-state"><span className={`status-dot ${project.status}`} />{project.status === 'active' ? '运行中' : '已归档'}<span className="divider" />{section === 'updates' ? '项目更新记录' : '团队共享待办'}</div></div><div className="header-actions">{canManage ? <button className="ghost-button settings-button" onClick={onProjectSettings}><Settings size={18} />项目设置</button> : null}{canEdit ? <button className="primary-button record-button" onClick={section === 'updates' ? onCreateUpdate : onCreateTodo}>{section === 'updates' ? <PencilLine size={18} /> : <Plus size={18} />}{section === 'updates' ? '记录更新' : '新建待办'}</button> : <span className="readonly-chip"><Lock size={15} />只读权限</span>}</div></header>
    <nav className="project-tabs" aria-label="项目功能"><button className={section === 'updates' ? 'active' : ''} type="button" onClick={() => setSection('updates')}><Activity size={17} />更新记录<span>{project.updateCount}</span></button><button className={section === 'todos' ? 'active' : ''} type="button" onClick={() => setSection('todos')}><ListChecks size={17} />团队待办<span>{project.openTodoCount}</span></button></nav>
    {section === 'todos' ? <TodoList todos={todos} user={user} canEdit={canEdit} canManage={canManage} loading={todoLoading} onStatusChange={onTodoStatusChange} onEdit={onEditTodo} onDelete={onDeleteTodo} /> : <div className="workspace-body"><section className="timeline-panel"><div className="search-row"><label className="search-box"><Search size={19} /><span className="sr-only">搜索更新记录</span><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索更新记录" /></label><DateFilter value={dateFilter} onChange={setDateFilter} /></div><div className="filters" aria-label="更新类型筛选"><button className={filter === '' ? 'active' : ''} onClick={() => setFilter('')}>全部</button>{UPDATE_TYPES.map(({ value, label, icon: Icon, tone }) => <button key={value} className={`${filter === value ? 'active' : ''} ${tone}`} onClick={() => setFilter(value)}><Icon size={16} />{label}</button>)}</div><div className="timeline">{loading ? <div className="loading-state">正在读取更新记录…</div> : updates.length ? updates.map((item) => <UpdateCard item={item} key={item.id} canManage={canEdit && (project.myRole === 'manager' || item.author.id === user.id)} onEdit={onEditUpdate} onDelete={onDeleteUpdate} />) : <div className="empty-list"><Activity size={36} /><h2>暂时没有匹配的记录</h2><p>记录下一次功能迭代或调整，时间线会从这里开始。</p></div>}</div></section>
    <aside className="summary-panel"><section className="summary-card"><h2><FolderOpen size={17} />项目概览</h2><div className="project-symbol">{project.name.slice(0, 1)}</div><h3>{project.name}</h3><span className="summary-label">项目描述</span><p>{project.description || '暂无项目描述'}</p><span className="summary-label">可见范围</span><p><Lock size={14} />{visibilityMeta.label}</p><span className="summary-label">我的权限</span><p><ShieldCheck size={14} />{roleMeta ? roleMeta.label : '无权限'}</p><span className="summary-label">创建时间</span><p><CalendarDays size={14} />{project.createdAt.slice(0, 10)}</p></section><section className="summary-card version-card"><h2><Activity size={17} />当前版本</h2><strong>{project.currentVersion}</strong><span>最新版本</span></section><section className="summary-card"><h2><SlidersHorizontal size={17} />更新统计</h2><div className="total"><span>当前筛选</span><strong>{updates.length}<small> 条</small></strong></div><div className="stat-grid">{UPDATE_TYPES.map((item) => <div key={item.value}><b className={item.tone}>{counts[item.value] || 0}</b><small>{item.label}</small></div>)}</div></section></aside></div>
    }
  </main>;
}
