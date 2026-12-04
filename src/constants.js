import { Bug, FileCode2, Gauge, Palette, PlusCircle, Settings2, Sparkles, TriangleAlert, Wrench } from 'lucide-react';

export const UPDATE_TYPES = [
  { value: 'feature', label: '功能新增', icon: PlusCircle, tone: 'green' },
  { value: 'bugfix', label: 'Bug 修复', icon: Bug, tone: 'red' },
  { value: 'improvement', label: '功能优化', icon: Gauge, tone: 'orange' },
  { value: 'ui', label: 'UI 调整', icon: Palette, tone: 'purple' },
  { value: 'performance', label: '性能优化', icon: Sparkles, tone: 'cyan' },
  { value: 'docs', label: '文档更新', icon: FileCode2, tone: 'blue' },
  { value: 'config', label: '配置变更', icon: Settings2, tone: 'slate' },
  { value: 'breaking', label: '破坏性变更', icon: TriangleAlert, tone: 'rose' },
  { value: 'other', label: '其他', icon: Wrench, tone: 'slate' },
];

export const typeOf = (value) => UPDATE_TYPES.find((item) => item.value === value) || UPDATE_TYPES.at(-1);

export const PROJECT_ROLES = [
  { value: 'viewer', label: '只读', description: '可以查看项目内容，不能修改' },
  { value: 'editor', label: '可编辑', description: '可以提交更新记录、创建和推进待办' },
  { value: 'manager', label: '项目管理员', description: '可以修改项目资料和成员权限' },
];

export const projectRoleOf = (value) => PROJECT_ROLES.find((item) => item.value === value) || null;
export const canEditProject = (role) => role === 'editor' || role === 'manager';
export const canManageProject = (role) => role === 'manager';

export const PROJECT_VISIBILITIES = [
  { value: 'team', label: '团队可见', description: '所有成员都能查看，默认拥有可编辑权限' },
  { value: 'restricted', label: '仅指定成员', description: '只有成员列表中的用户可以查看' },
];

export const projectVisibilityOf = (value) => PROJECT_VISIBILITIES.find((item) => item.value === value) || PROJECT_VISIBILITIES[0];

export const USER_PROJECT_SCOPES = [
  { value: 'assigned', label: '仅指定项目', description: '只能看到项目成员列表里加入的项目' },
  { value: 'all', label: '全部项目', description: '可以看到所有团队可见的项目' },
];

export const projectScopeOf = (value) => USER_PROJECT_SCOPES.find((item) => item.value === value) || USER_PROJECT_SCOPES[0];

export const UPDATE_DATE_PRESETS = [
  { value: 'all', label: '全部日期' },
  { value: 'today', label: '今天' },
  { value: 'last7', label: '近 7 天' },
  { value: 'last30', label: '近 30 天' },
  { value: 'month', label: '本月' },
  { value: 'custom', label: '自定义日期' },
];

function localDay(value) {
  if (!value) return null;
  const [year, month, day] = value.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function updateDateBounds(filter, now = new Date()) {
  if (filter.preset === 'all') return {};
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  let start;
  if (filter.preset === 'today') start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (filter.preset === 'last7') start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
  if (filter.preset === 'last30') start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
  if (filter.preset === 'month') start = new Date(now.getFullYear(), now.getMonth(), 1);
  if (filter.preset === 'custom') {
    start = localDay(filter.from);
    const customEnd = localDay(filter.to);
    if (customEnd) customEnd.setDate(customEnd.getDate() + 1);
    return {
      ...(start ? { createdFrom: start.toISOString() } : {}),
      ...(customEnd ? { createdBefore: customEnd.toISOString() } : {}),
    };
  }
  return { createdFrom: start.toISOString(), createdBefore: end.toISOString() };
}

export const TODO_STATUSES = [
  { value: 'todo', label: '待处理' },
  { value: 'in_progress', label: '进行中' },
  { value: 'done', label: '已完成' },
];

export const TODO_PRIORITIES = [
  { value: 'low', label: '低' },
  { value: 'medium', label: '普通' },
  { value: 'high', label: '高' },
  { value: 'urgent', label: '紧急' },
];

export const todoStatusOf = (value) => TODO_STATUSES.find((item) => item.value === value) || TODO_STATUSES[0];
export const todoPriorityOf = (value) => TODO_PRIORITIES.find((item) => item.value === value) || TODO_PRIORITIES[1];

export function formatDate(value) {
  const date = new Date(`${value.replace(' ', 'T')}Z`);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
  if (date.toDateString() === today.toDateString()) return `今天 ${time}`;
  if (date.toDateString() === yesterday.toDateString()) return `昨天 ${time}`;
  return new Intl.DateTimeFormat('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
}
