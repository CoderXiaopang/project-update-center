import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, Circle, Clock3, ListChecks, Pencil, Search, Trash2, UserRound } from 'lucide-react';
import { TODO_PRIORITIES, TODO_STATUSES, todoPriorityOf } from '../constants.js';

function dueMeta(value, done) {
  if (!value) return null;
  const date = new Date(`${value}T23:59:59`);
  const overdue = !done && date.getTime() < Date.now();
  return { label: new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric' }).format(date), overdue };
}

function StatusIcon({ status }) {
  if (status === 'done') return <CheckCircle2 size={21} />;
  if (status === 'in_progress') return <Clock3 size={21} />;
  return <Circle size={21} />;
}

function TodoItem({ item, user, busy, canEdit, canManage, onStatusChange, onEdit, onDelete }) {
  const priority = todoPriorityOf(item.priority);
  const due = dueMeta(item.dueDate, item.status === 'done');
  const canDelete = canEdit && (canManage || item.creator.id === user.id);
  return <article className={`todo-item status-${item.status}`}>
    <div className="todo-status-control">
      <StatusIcon status={item.status} />
      <label><span className="sr-only">更改“{item.title}”的状态</span><select value={item.status} disabled={busy || !canEdit} onChange={(event) => onStatusChange(item, event.target.value)}>{TODO_STATUSES.map((status) => <option key={status.value} value={status.value}>{status.label}</option>)}</select></label>
    </div>
    <div className="todo-content">
      <div className="todo-title-row"><h3>{item.title}</h3><span className={`todo-priority priority-${item.priority}`}>{priority.label}优先级</span></div>
      {item.description ? <p>{item.description}</p> : <p className="todo-no-description">暂无任务说明</p>}
      <div className="todo-meta">
        <span><UserRound size={14} />{item.assignee?.name || '未分配'}</span>
        {due ? <span className={due.overdue ? 'overdue' : ''}><CalendarDays size={14} />{due.overdue ? '已逾期 · ' : '截止 · '}{due.label}</span> : <span><CalendarDays size={14} />无截止日期</span>}
        <small>由 {item.creator.name} 创建</small>
      </div>
    </div>
    {canEdit ? <div className="todo-actions"><button type="button" onClick={() => onEdit(item)} aria-label={`编辑待办：${item.title}`}><Pencil size={17} /></button>{canDelete ? <button type="button" className="danger" onClick={() => onDelete(item)} aria-label={`删除待办：${item.title}`}><Trash2 size={17} /></button> : null}</div> : null}
  </article>;
}

export default function TodoList({ todos, user, canEdit, canManage, loading, onStatusChange, onEdit, onDelete }) {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const [busyId, setBusyId] = useState(null);
  const counts = useMemo(() => todos.reduce((result, todo) => ({ ...result, [todo.status]: (result[todo.status] || 0) + 1 }), {}), [todos]);
  const visibleTodos = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('zh-CN');
    return todos.filter((todo) => (!status || todo.status === status)
      && (!priority || todo.priority === priority)
      && (!term || `${todo.title} ${todo.description} ${todo.assignee?.name || ''}`.toLocaleLowerCase('zh-CN').includes(term)));
  }, [todos, search, status, priority]);

  async function changeStatus(item, nextStatus) {
    setBusyId(item.id);
    try { await onStatusChange(item, nextStatus); } finally { setBusyId(null); }
  }

  return <section className="todo-panel">
    <div className="todo-overview" aria-label="待办状态概览">{TODO_STATUSES.map((item) => <button key={item.value} type="button" className={status === item.value ? 'active' : ''} onClick={() => setStatus((current) => current === item.value ? '' : item.value)}><StatusIcon status={item.value} /><span>{item.label}</span><strong>{counts[item.value] || 0}</strong></button>)}</div>
    <div className="todo-toolbar">
      <label className="search-box"><Search size={19} /><span className="sr-only">搜索团队待办</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索标题、说明或负责人" /></label>
      <label className="todo-filter"><span className="sr-only">按优先级筛选</span><select value={priority} onChange={(event) => setPriority(event.target.value)}><option value="">全部优先级</option>{TODO_PRIORITIES.map((item) => <option key={item.value} value={item.value}>{item.label}优先级</option>)}</select></label>
    </div>
    <div className="todo-list">{loading ? <div className="loading-state">正在读取团队待办…</div> : visibleTodos.length ? visibleTodos.map((item) => <TodoItem key={item.id} item={item} user={user} busy={busyId === item.id} canEdit={canEdit} canManage={canManage} onStatusChange={changeStatus} onEdit={onEdit} onDelete={onDelete} />) : <div className="empty-list"><ListChecks size={38} /><h2>{todos.length ? '没有匹配的待办' : '团队任务从这里开始'}</h2><p>{todos.length ? '试试清除筛选条件或更换关键词。' : canEdit ? '新建一条待办，团队成员就能共同认领和推进。' : '当前还没有待办，只读成员不能新建任务。'}</p></div>}</div>
  </section>;
}
