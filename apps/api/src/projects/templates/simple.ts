import type { ProjectTemplate } from './template.js';

export const simple: ProjectTemplate = {
  types: [{ name: 'Task', icon: 'task', level: 'standard' }],
  statuses: [
    { name: 'To do', category: 'todo', color: 'st-todo' },
    { name: 'In progress', category: 'in_progress', color: 'st-progress' },
    { name: 'Done', category: 'done', color: 'st-done' },
  ],
  transitions: 'any',
};
