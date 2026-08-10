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
